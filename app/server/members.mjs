// People the owner has invited (owner, Dec 28 2026: "Sign-in for other people. Nobody
// else can use Live until this is done").
//
//  1. The owner makes an invitation for one person: a name and their Live minutes for a
//     month. The link holds a random code. Only its hash is kept here, it works for one
//     person, and it runs out after two weeks.
//  2. They sign in with a family account (src/account). The accounts service itself says
//     whose sign-in it is; nothing the page says about who they are is believed.
//  3. The invitation, not the email address, is what lets them in. This server gives them
//     its own cookie, and looks them up again on every request, so taking someone off
//     works at once.
// They get Live and typed questions, inside their own minutes and the same overall Live
// budget. Everything of the owner's still needs his passkey.
//
// Actions (on /api/jeremiah/live-voice):
//   members-in {token, code?, adult?} -> {member:{name,minutes}}    members-out {}
//   members-list, members-invite {name,minutes}, members-change {id, minutes?, name?}, members-remove {id}: the owner
import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {LIMIT_SCRIPT,redisEval} from './pilotSecurity.mjs';
import {readJsonBody,sendJson} from './httpUtils.mjs';
import {redisPasskeyStore,verifyOwnerPasskeySession} from './ownerPasskey.mjs';
import {createLiveMinutes} from './liveMinutes.mjs';
import {voicePreviewGate} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {ACCOUNTS_KEY,ACCOUNTS_ORIGIN} from '../src/account/project.js';

// The owner's own account (owner, Dec 28 2026: "this should be the admin profile"). It is
// this one account, not an email address, so nobody can sign up into it. Kept as a hash
// because this code is public. Signed in here he has what his passkey gives him, except
// taking the passkey itself off.
export const ADMIN_ACCOUNTS=Object.freeze(['c78d7b7a579ac1aefbabd7bb32036fedf8d8db4949b3058daeb59ffc77d7b080']);
export const adminTag=id=>createHash('sha256').update('jeremiah-admin:'+id).digest('hex');

export const MEMBER_LIMITS=Object.freeze({people:50,mostMinutes:600,usualMinutes:60,inviteDays:14,sessionDays:7,triesPerHour:200,feedbackSeconds:600});
const P='{jeremiah-members-v1}:',PEOPLE=P+'people',INVITES=P+'invites',SECRET=P+'signing-secret',COOKIE='jeremiah_member';
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,40);
const mac=(secret,v)=>createHmac('sha256',secret).update('member:'+v).digest('base64url');
const same=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&timingSafeEqual(x,y);};
const parse=s=>{try{return JSON.parse(s);}catch{return null;}};

// KEYS: people, invites. ARGV: invite, person, now, most people. One step, so one link can
// never let in two people. 1 in, 0 no such invitation (or it ran out), -1 full.
const JOIN=`if redis.call('HGET',KEYS[1],ARGV[2]) then return 1 end
local raw=redis.call('HGET',KEYS[2],ARGV[1])
if not raw then return 0 end
local i=cjson.decode(raw)
if tonumber(ARGV[3])>tonumber(i.ends) then redis.call('HDEL',KEYS[2],ARGV[1]) return 0 end
if redis.call('HLEN',KEYS[1])>=tonumber(ARGV[4]) then return -1 end
redis.call('HSET',KEYS[1],ARGV[2],cjson.encode({name=i.name,minutes=i.minutes,joined=tonumber(ARGV[3])}))
redis.call('HDEL',KEYS[2],ARGV[1])
return 1`;
// KEYS: people or invites. ARGV: id, minutes ('' keeps them), name ('' keeps it).
const CHANGE=`local raw=redis.call('HGET',KEYS[1],ARGV[1])
if not raw then return 0 end
local p=cjson.decode(raw)
if ARGV[2]~='' then p.minutes=tonumber(ARGV[2]) end
if ARGV[3]~='' then p.name=ARGV[3] end
redis.call('HSET',KEYS[1],ARGV[1],cjson.encode(p))
return 1`;
export function memberStore(evalFn=redisEval){
 const all=async key=>{const r=await evalFn("return redis.call('HGETALL',KEYS[1])",[key],[]),out=[];
  for(let i=0;i+1<(r?.length||0);i+=2){const v=parse(r[i+1]);if(v)out.push({id:r[i],...v});}return out;};
 return {
  secret:async()=>{const s=await evalFn("redis.call('SET',KEYS[1],ARGV[1],'NX') return redis.call('GET',KEYS[1])",[SECRET],[randomBytes(32).toString('base64url')]);
   if(typeof s!=='string'||s.length<32)throw new Error('No signing secret');return s;},
  find:async id=>parse(await evalFn("return redis.call('HGET',KEYS[1],ARGV[1]) or ''",[PEOPLE],[id])),
  people:()=>all(PEOPLE),invites:()=>all(INVITES),
  invite:(id,v)=>evalFn("return redis.call('HSET',KEYS[1],ARGV[1],ARGV[2])",[INVITES],[id,JSON.stringify(v)]),
  join:async(invite,person,now)=>Number(await evalFn(JOIN,[PEOPLE,INVITES],[invite,person,now,MEMBER_LIMITS.people])),
  // Someone who has joined, or an invitation still waiting.
  change:async(id,{minutes=null,name=''}={})=>Number(await evalFn(CHANGE,[UUID.test(id)?PEOPLE:INVITES],[id,minutes===null?'':minutes,name]))===1,
  remove:async id=>{for(const k of [PEOPLE,INVITES])await evalFn("return redis.call('HDEL',KEYS[1],ARGV[1])",[k],[id]);},
  tries:async now=>!Number(await evalFn(LIMIT_SCRIPT,[P+'tries:'+Math.floor(now/3600000)],[MEMBER_LIMITS.triesPerHour,3700,1])),
 };
}

// Who a sign-in belongs to, from the accounts service. Null when it is not a real one.
export async function accountOf(token,fetcher=fetch){
 if(typeof token!=='string'||token.length<20||token.length>5000||!/^[\w.-]+$/.test(token))return null;
 const r=await fetcher(ACCOUNTS_ORIGIN+'/auth/v1/user',{headers:{apikey:ACCOUNTS_KEY,Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)});
 if(r.status>=500||r.status===429)throw new Error('Accounts unavailable');
 if(!r.ok)return null;
 const u=await r.json().catch(()=>null);
 return UUID.test(u?.id||'')&&u.is_anonymous!==true?u.id:null;
}

const cookieOf=req=>String(req?.headers?.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
const setCookie=(value,age)=>`${COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/api/jeremiah; Max-Age=${age}`;
// The invited person making this request, or null. Never throws: a store that is down lets
// nobody in. The secret stays on the server (it hashes addresses for the usage limits).
export async function verifyMember(req,{env=process.env,store=memberStore(),now=Date.now(),admins=ADMIN_ACCOUNTS}={}){
 const [value,sig]=cookieOf(req).split('.');
 if(!value||!sig||!voicePreviewGate(env,req).enabled)return null;
 try{
  const secret=await store.secret();if(!same(sig,mac(secret,value)))return null;
  const s=parse(Buffer.from(value,'base64url'));if(!UUID.test(s?.id||'')||!(s.exp>now))return null;
  if(admins.includes(adminTag(s.id)))return {id:s.id,name:'',minutes:0,secret,admin:true};
  const p=await store.find(s.id);
  return p?{id:s.id,name:p.name,minutes:p.minutes,secret}:null;
 }catch{return null;}
}

const cleanName=v=>typeof v==='string'?v.replace(/[\p{C}<>]/gu,'').replace(/\s+/g,' ').trim().slice(0,40):'';
const cleanMinutes=v=>Number.isInteger(v)&&v>=0&&v<=MEMBER_LIMITS.mostMinutes?v:null;
const sameSite=req=>{
 if(req.headers?.['sec-fetch-site']==='cross-site')return false;
 const o=req.headers?.origin;if(!o)return true;
 try{return new URL(o).host===req.headers.host;}catch{return false;}
};
export async function handleMembers(req,res,{env=process.env,store=memberStore(),minutes=createLiveMinutes({evalFn:redisEval}),account=accountOf,admins=ADMIN_ACCOUNTS,now=()=>Date.now(),
 isOwner=async()=>(await verifyOwnerPasskeySession(req,{env,store:redisPasskeyStore(redisEval)})).owner===true}={}){
 const action=new URL(req.url||'/','http://x').searchParams.get('action')||'';
 const no=(status,reason)=>sendJson(res,status,{ok:false,reason});
 if(!voicePreviewGate(env,req).enabled){sendJson(res,404,{error:'Not found.'});return;}
 if(req.method!=='POST'){no(405,'post-only');return;}
 if(!sameSite(req)){no(403,'same-origin');return;}
 try{
  if(action==='members-out'){res.setHeader('Set-Cookie',setCookie('',0));sendJson(res,200,{ok:true});return;}
  const body=await readJsonBody(req,8000)||{};
  if(action==='members-in'){
   if(!await store.tries(now())){no(429,'busy');return;}
   const id=await account(body.token);if(!id){no(401,'sign-in');return;}
   const admin=admins.includes(adminTag(id));let p=admin?{name:'',minutes:0}:await store.find(id);
   if(!p){
    if(typeof body.code!=='string'||!/^[\w-]{20,60}$/.test(body.code)){no(403,'not-invited');return;}
    if(body.adult!==true){no(400,'adult');return;}
    const r=await store.join(hash(body.code),id,now());
    if(r!==1){no(r===-1?409:403,r===-1?'full':'invitation');return;}
    p=await store.find(id);
   }
   const value=Buffer.from(JSON.stringify({id,exp:now()+MEMBER_LIMITS.sessionDays*86400000})).toString('base64url');
   res.setHeader('Set-Cookie',setCookie(value+'.'+mac(await store.secret(),value),MEMBER_LIMITS.sessionDays*86400));
   sendJson(res,200,{ok:true,member:{name:p.name,minutes:p.minutes,...(admin?{admin}:{})}});return;
  }
  if(!['members-list','members-invite','members-change','members-remove'].includes(action)){no(404,'action');return;}
  if(!await isOwner()){no(403,'owner-only');return;}
  if(action==='members-invite'){
   const name=cleanName(body.name),m=cleanMinutes(body.minutes);
   if(!name||m===null){no(400,'details');return;}
   if((await store.people()).length+(await store.invites()).filter(i=>i.ends>now()).length>=MEMBER_LIMITS.people){no(409,'full');return;}
   const code=randomBytes(18).toString('base64url'),ends=now()+MEMBER_LIMITS.inviteDays*86400000;
   await store.invite(hash(code),{name,minutes:m,made:now(),ends});
   sendJson(res,200,{ok:true,code,ends});return; // the only time the code is ever shown
  }
  if(action==='members-change'||action==='members-remove'){
   const id=String(body.id||'');if(!UUID.test(id)&&!/^[0-9a-f]{40}$/.test(id)){no(400,'details');return;}
   if(action==='members-remove'){await store.remove(id);sendJson(res,200,{ok:true});return;}
   const m=body.minutes===undefined?null:cleanMinutes(body.minutes),name=cleanName(body.name);
   if((m===null&&!name)||(body.minutes!==undefined&&m===null)||(body.name!==undefined&&!name)){no(400,'details');return;}
   if(!await store.change(id,{minutes:m,name})){no(404,'gone');return;}
   sendJson(res,200,{ok:true,...(m===null?{}:{minutes:m}),...(name?{name}:{})});return;
  }
  const people=await Promise.all((await store.people()).map(async p=>({...p,used:Math.ceil((await minutes.used('user:'+p.id)).seconds/60)})));
  sendJson(res,200,{ok:true,people:people.sort((a,b)=>a.joined-b.joined),waiting:(await store.invites()).filter(i=>i.ends>now()).sort((a,b)=>b.made-a.made)});
 }catch(e){no([400,413].includes(e?.status)?e.status:503,'unavailable');}
}
