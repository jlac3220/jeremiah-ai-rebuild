// Password-free owner identity for the private voice preview (#81 7391842487,
// owner UX correction 7391641551): a WebAuthn passkey (Face ID, Touch ID or
// device PIN). No password is created, typed or stored.
//
// Why not Vercel's login alone: deployment protection decides who can REACH
// the preview, but Vercel passes no documented, server-verifiable user
// identity to functions, so the owner asked that it not be assumed
// sufficient. The passkey adds an owner-specific proof that this server
// verifies itself.
//
// Trust chain (owner-specific bootstrap, #81 7392026113 / 7392317926):
//  1. A device can only STAGE a passkey: (a) on the opted-in preview
//     deployment of the configured branch (voicePreviewGate: never
//     production, never the pilot host, never with the pilot released),
//     (b) on that branch's stable VERCEL_BRANCH_URL host (the passkey's
//     relying party), (c) while JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL is in the
//     future (at most 48 h ahead), (d) while no passkey is active, (e) at most
//     PASSKEY_LIMITS.maxPendingPerDay times. A staged passkey grants NOTHING:
//     no cookie, no session, no Talk. The device is shown its public-key
//     fingerprint (a hash of the PUBLIC key: not a secret, not a password).
//  2. The ENROLLMENT GRANT is owner-specific and one-time: the owner, on the
//     same device, copies that fingerprint into the Vercel Preview variable
//     JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT and redeploys. Writing a
//     project variable requires the owner's Vercel project access, which a
//     visitor who merely reaches the preview does not have. Only the staged
//     credential whose public key matches is promoted, atomically, once,
//     and only while the window is still open. A first-come visitor can
//     stage keys but cannot make the owner's approved fingerprint match
//     their key (128-bit SHA-256 prefix).
//  3. Revocation writes a permanent tombstone for that fingerprint and
//     deletes the credential in one Redis script, so the same approval can
//     never re-activate it and a racing login cannot write it back
//     (the sign-counter update is a compare-and-set that fails when the
//     credential is gone or changed).
//     (Reaching the preview at all still requires the owner's Vercel login.)
//  4. Every Talk session needs a fresh passkey assertion with user
//     verification. It yields a short-lived HttpOnly cookie scoped to
//     /api/jeremiah, HMAC-signed with a secret GENERATED SERVER-SIDE in Redis
//     for this branch (never returned, logged or placed in GitHub).
//  5. The cookie names the enrolled credential; revoking the credential
//     revokes every cookie.
// Challenges are single-use (GETDEL) and expire after 5 minutes. The
// signature counter is checked to detect cloned authenticators.
import {verifyMember} from './members.mjs';
import {createHash,createHmac,createPublicKey,randomBytes,timingSafeEqual,verify as verifySig} from 'node:crypto';
import {voicePreviewGate,liveEverywhere} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {readJsonBody,sendJson} from './httpUtils.mjs';

export const PASSKEY_LIMITS=Object.freeze({challengeTtlSec:300,sessionTtlSec:8*3600,maxEnrollAheadMs:48*3600*1000,maxBodyBytes:16000,pendingTtlSec:24*3600,maxPendingPerDay:5});
const COOKIE='jeremiah_owner_pk';
const b64u=buf=>Buffer.from(buf).toString('base64url');
const fromB64u=s=>{if(typeof s!=='string'||!/^[A-Za-z0-9_-]*$/.test(s))throw fail('encoding');return Buffer.from(s,'base64url');};
const sha256=b=>createHash('sha256').update(b).digest();
const fail=reason=>Object.assign(new Error(reason),{reason});
const same=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&timingSafeEqual(x,y);};

// ---------- minimal CBOR (RFC 8949) decoder: what WebAuthn uses ----------
export function decodeCbor(buf,start=0){
 let o=start;
 const need=n=>{if(o+n>buf.length)throw fail('cbor');};
 const len=info=>{
  if(info<24)return info;
  if(info===24){need(1);return buf[o++];}
  if(info===25){need(2);const v=buf.readUInt16BE(o);o+=2;return v;}
  if(info===26){need(4);const v=buf.readUInt32BE(o);o+=4;return v;}
  throw fail('cbor');
 };
 let depth=0;
 const item=()=>{
  need(1);const b=buf[o++],major=b>>5,info=b&31;
  if(++depth>16)throw fail('cbor');
  let v;
  if(major===0)v=len(info);
  else if(major===1)v=-1-len(info);
  else if(major===2){const n=len(info);need(n);v=buf.subarray(o,o+n);o+=n;}
  else if(major===3){const n=len(info);need(n);v=buf.subarray(o,o+n).toString('utf8');o+=n;}
  else if(major===4){const n=len(info);if(n>64)throw fail('cbor');v=[];for(let i=0;i<n;i++)v.push(item());}
  else if(major===5){const n=len(info);if(n>64)throw fail('cbor');v=new Map();for(let i=0;i<n;i++){const k=item();v.set(k,item());}}
  else if(major===7&&info===20)v=false;else if(major===7&&info===21)v=true;else if(major===7&&info===22)v=null;
  else throw fail('cbor');
  depth--;return v;
 };
 const value=item();return {value,end:o};
}

// COSE public key -> {jwk, alg}. ES256 (P-256) and RS256 only.
export function coseToJwk(map){
 if(!(map instanceof Map))throw fail('cose');
 const kty=map.get(1),alg=map.get(3);
 if(kty===2&&alg===-7&&map.get(-1)===1){const x=map.get(-2),y=map.get(-3);if(!Buffer.isBuffer(x)||!Buffer.isBuffer(y)||x.length!==32||y.length!==32)throw fail('cose');return {alg:-7,jwk:{kty:'EC',crv:'P-256',x:b64u(x),y:b64u(y)}};}
 if(kty===3&&alg===-257){const n=map.get(-1),e=map.get(-2);if(!Buffer.isBuffer(n)||!Buffer.isBuffer(e)||n.length<256)throw fail('cose');return {alg:-257,jwk:{kty:'RSA',n:b64u(n),e:b64u(e)}};}
 throw fail('cose-alg');
}

export function parseAuthData(buf){
 if(!Buffer.isBuffer(buf)||buf.length<37)throw fail('authdata');
 const flags=buf[32],out={rpIdHash:buf.subarray(0,32),up:Boolean(flags&1),uv:Boolean(flags&4),at:Boolean(flags&0x40),signCount:buf.readUInt32BE(33)};
 if(out.at){
  if(buf.length<55)throw fail('authdata');
  const idLen=buf.readUInt16BE(53);if(idLen<16||idLen>1023||buf.length<55+idLen+1)throw fail('authdata');
  out.credId=buf.subarray(55,55+idLen);
  const {value}=decodeCbor(buf,55+idLen);out.key=coseToJwk(value);
 }
 return out;
}

// Public-key fingerprint: 128-bit SHA-256 prefix of the canonical public JWK,
// shown as 8 groups of 4 hex digits. It identifies a key; it unlocks nothing.
export function keyFingerprint(jwk){
 const canon=jwk?.kty==='EC'?{crv:jwk.crv,kty:'EC',x:jwk.x,y:jwk.y}:jwk?.kty==='RSA'?{e:jwk.e,kty:'RSA',n:jwk.n}:null;
 if(!canon)throw fail('cose');
 return sha256(JSON.stringify(canon)).toString('hex').slice(0,32);
}
export const formatFingerprint=fp=>fp.match(/.{4}/g).join('-');
export function normalizeFingerprint(v){const h=String(v||'').toLowerCase().replace(/[\s-]/g,'');return /^[0-9a-f]{32}$/.test(h)?h:'';}

// ---------- configuration (server env only; request data never opens it) ----------
// Extra owner addresses for Live everywhere: plain host names only.
export function ownerPasskeyHosts(env={}){return String(env.JEREMIAH_OWNER_PASSKEY_HOSTS||'').split(',').map(h=>h.trim().toLowerCase()).filter(h=>/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h));}
export function passkeyConfig(env,req,now=Date.now()){
 const gate=voicePreviewGate(env,req);
 const branchUrl=String(env.VERCEL_BRANCH_URL||'').trim().toLowerCase();
 const host=String(req?.headers?.host||'').trim().toLowerCase().split(':')[0];
 let rpId=branchUrl,enabled=gate.enabled&&/^[a-z0-9.-]+\.vercel\.app$/.test(branchUrl)&&host===branchUrl;
 // Live everywhere (#181): a passkey is bound to one web address, so each
 // extra owner address listed in JEREMIAH_OWNER_PASSKEY_HOSTS gets its own
 // enrollment and its own Redis keys. The Host must match an entry exactly.
 if(!enabled&&gate.enabled&&liveEverywhere(env)&&ownerPasskeyHosts(env).includes(host)){rpId=host;enabled=true;}
 const branchName=env.VERCEL_GIT_COMMIT_REF||'';
 const scope=rpId===branchUrl?branchName:branchName+'@'+rpId;
 const until=Date.parse(env.JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL||'');
 const enrollWindow=Number.isFinite(until)&&until>now&&until-now<=PASSKEY_LIMITS.maxEnrollAheadMs;
 return {enabled,rpId,origin:'https://'+rpId,enrollWindow,approvedFp:normalizeFingerprint(env.JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT),branch:branchName,scope};
}
const keysFor=branch=>{const p='{jeremiah-pilot-v1}:owner-passkey:v1:'+sha256(branch==='codex/jeremiah-iphone-trial'?branch+':reenrollment-1':String(branch)).toString('hex').slice(0,16)+':';return {cred:p+'credential',secret:p+'signing-secret',chal:c=>p+'challenge:'+c,pending:fp=>p+'pending:'+fp,pendingCount:p+'pending-count',revoked:fp=>p+'revoked:'+fp};};

// ---------- storage: Redis via the pilot's EVAL, or an injected test store ----------
export function redisPasskeyStore(evalFn){
 return {
  get:k=>evalFn("return redis.call('GET',KEYS[1])",[k],[]).then(v=>v??null),
  set:(k,v)=>evalFn("return redis.call('SET',KEYS[1],ARGV[1])",[k],[v]),
  setNX:(k,v,ttl)=>evalFn(ttl?"return redis.call('SET',KEYS[1],ARGV[1],'NX','EX',ARGV[2]) and 1 or 0":"return redis.call('SET',KEYS[1],ARGV[1],'NX') and 1 or 0",[k],ttl?[v,ttl]:[v]).then(r=>Number(r)===1),
  getDel:k=>evalFn("local v=redis.call('GET',KEYS[1]);if v then redis.call('DEL',KEYS[1]) end;return v",[k],[]).then(v=>v??null),
  // 1 staged, 2 already staged, 0 over the per-day limit.
  stagePending:(pendingKey,countKey,value,ttl,max)=>evalFn(STAGE_LUA,[pendingKey,countKey],[value,ttl,max]).then(Number),
  // 1 promoted, 0 refused (revoked, already active, or nothing staged).
  activate:(credKey,pendingKey,revokedKey)=>evalFn(ACTIVATE_LUA,[credKey,pendingKey,revokedKey],[]).then(Number),
  // 1 updated/unchanged, 0 credential gone or replaced, -1 counter not increasing.
  bumpCount:(credKey,id,count)=>evalFn(BUMP_LUA,[credKey],[id,count]).then(Number),
  // 1 revoked, 0 nothing (or a different credential) active.
  revoke:(credKey,revokedKey,id,at)=>evalFn(REVOKE_LUA,[credKey,revokedKey],[id,at]).then(Number),
 };
}
// Each script runs atomically in Redis; all keys share the {jeremiah-pilot-v1} slot.
const STAGE_LUA="local n=redis.call('INCR',KEYS[2]);if n==1 then redis.call('EXPIRE',KEYS[2],ARGV[2]) end;if n>tonumber(ARGV[3]) then return 0 end;if redis.call('SET',KEYS[1],ARGV[1],'NX','EX',ARGV[2]) then return 1 end;return 2";
const ACTIVATE_LUA="if redis.call('EXISTS',KEYS[3])==1 or redis.call('EXISTS',KEYS[1])==1 then return 0 end;local p=redis.call('GET',KEYS[2]);if not p then return 0 end;redis.call('SET',KEYS[1],p);redis.call('DEL',KEYS[2]);return 1";
const BUMP_LUA="local raw=redis.call('GET',KEYS[1]);if not raw then return 0 end;local c=cjson.decode(raw);if c.id~=ARGV[1] then return 0 end;local n=tonumber(ARGV[2]);local o=tonumber(c.signCount) or 0;if (n>0 or o>0) and n<=o then return -1 end;if n~=o then c.signCount=n;redis.call('SET',KEYS[1],cjson.encode(c)) end;return 1";
const REVOKE_LUA="local raw=redis.call('GET',KEYS[1]);if not raw then return 0 end;local c=cjson.decode(raw);if c.id~=ARGV[1] then return 0 end;redis.call('SET',KEYS[2],ARGV[2]);redis.call('DEL',KEYS[1]);return 1";
// Offline twin of the Redis store: same semantics, each operation completes
// without an intervening await, i.e. atomically like the Lua scripts.
export function memoryPasskeyStore(){
 const m=new Map();
 return {map:m,get:async k=>m.get(k)??null,set:async(k,v)=>{m.set(k,v);return 'OK';},setNX:async(k,v)=>{if(m.has(k))return false;m.set(k,v);return true;},getDel:async k=>{const v=m.get(k)??null;m.delete(k);return v;},
  stagePending:async(pk,ck,v,ttl,max)=>{const n=Number(m.get(ck)||0)+1;m.set(ck,String(n));if(n>max)return 0;if(m.has(pk))return 2;m.set(pk,v);return 1;},
  activate:async(ck,pk,rk)=>{if(m.has(rk)||m.has(ck)||!m.has(pk))return 0;m.set(ck,m.get(pk));m.delete(pk);return 1;},
  bumpCount:async(ck,id,n)=>{const raw=m.get(ck);if(!raw)return 0;const c=JSON.parse(raw);if(c.id!==id)return 0;const o=Number(c.signCount)||0;if((n>0||o>0)&&n<=o)return -1;if(n!==o)m.set(ck,JSON.stringify({...c,signCount:n}));return 1;},
  revoke:async(ck,rk,id,at)=>{const raw=m.get(ck);if(!raw)return 0;if(JSON.parse(raw).id!==id)return 0;m.set(rk,at);m.delete(ck);return 1;}};
}

// Server-generated, branch-scoped signing secret. Never leaves the server.
export async function ownerSigningSecret(store,branch){
 const k=keysFor(branch).secret;
 await store.setNX(k,b64u(randomBytes(32)));
 const s=await store.get(k);
 if(typeof s!=='string'||s.length<32)throw fail('secret-unavailable');
 return s;
}

async function readCredential(store,branch){const raw=await store.get(keysFor(branch).cred);if(!raw)return null;try{return JSON.parse(raw);}catch{return null;}}

function checkClientData(b64,{type,challenge,origin}){
 let c;try{c=JSON.parse(fromB64u(b64).toString('utf8'));}catch{throw fail('client-data');}
 if(c?.type!==type)throw fail('client-data-type');
 if(typeof c.challenge!=='string'||!same(c.challenge,challenge))throw fail('challenge');
 if(c.origin!==origin)throw fail('origin');
 if(c.crossOrigin===true)throw fail('cross-origin');
 return fromB64u(b64);
}
async function consumeChallenge(store,branch,b64,purpose){
 let c;try{c=JSON.parse(fromB64u(b64).toString('utf8')).challenge;}catch{throw fail('client-data');}
 if(typeof c!=='string'||c.length<40||c.length>64)throw fail('challenge');
 const v=await store.getDel(keysFor(branch).chal(c));
 if(v!==purpose)throw fail('challenge');
 return c;
}

// ---------- ceremonies ----------
export async function registrationOptions({store,cfg}){
 const challenge=b64u(randomBytes(32));
 await store.setNX(keysFor(cfg.scope).chal(challenge),'register',PASSKEY_LIMITS.challengeTtlSec);
 return {challenge,rp:{id:cfg.rpId,name:'Jeremiah owner preview'},user:{id:b64u(Buffer.from(cfg.branch==='codex/jeremiah-iphone-trial'?'jeremiah-owner-iphone-2':'jeremiah-owner')),name:cfg.branch==='codex/jeremiah-iphone-trial'?'iphone-owner':'owner',displayName:cfg.branch==='codex/jeremiah-iphone-trial'?'Jeremiah iPhone owner':'Jeremiah owner'},
  pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:cfg.branch==='codex/jeremiah-iphone-trial'?{authenticatorAttachment:'platform',residentKey:'required',requireResidentKey:true,userVerification:'required'}:{residentKey:'preferred',userVerification:'required'},attestation:'none',timeout:120000};
}
export async function verifyRegistration({store,cfg,credential,now=Date.now()}){
 const r=credential?.response;
 if(credential?.type!=='public-key'||typeof r?.clientDataJSON!=='string'||typeof r?.attestationObject!=='string')throw fail('malformed');
 const challenge=await consumeChallenge(store,cfg.scope,r.clientDataJSON,'register');
 checkClientData(r.clientDataJSON,{type:'webauthn.create',challenge,origin:cfg.origin});
 const {value:att}=decodeCbor(fromB64u(r.attestationObject));
 if(!(att instanceof Map)||!Buffer.isBuffer(att.get('authData')))throw fail('attestation');
 const ad=parseAuthData(att.get('authData'));
 if(!same(ad.rpIdHash.toString('hex'),sha256(cfg.rpId).toString('hex')))throw fail('rp-id');
 if(!ad.up||!ad.uv)throw fail('user-verification');
 if(!ad.at||!ad.credId)throw fail('attestation');
 // Attestation statements are not needed: trust comes from the owner's
 // fingerprint approval, not from the device maker. The key is tested first.
 createPublicKey({key:ad.key.jwk,format:'jwk'});
 const fp=keyFingerprint(ad.key.jwk);
 const record={id:b64u(ad.credId),alg:ad.key.alg,jwk:ad.key.jwk,fp,signCount:ad.signCount,createdAt:new Date(now).toISOString()};
 const k=keysFor(cfg.scope);
 if(await readCredential(store,cfg.scope))throw fail('already-enrolled');
 // STAGED only: nothing is granted until the owner approves this fingerprint.
 const staged=await store.stagePending(k.pending(fp),k.pendingCount,JSON.stringify(record),PASSKEY_LIMITS.pendingTtlSec,PASSKEY_LIMITS.maxPendingPerDay);
 if(staged===0)throw fail('too-many-pending');
 return {...record,pending:true};
}
// Promote the staged credential the owner approved (env fingerprint), once.
export async function activateApproved({store,cfg}){
 if(!cfg.approvedFp||!cfg.enrollWindow)return false;
 const k=keysFor(cfg.scope);
 return (await store.activate(k.cred,k.pending(cfg.approvedFp),k.revoked(cfg.approvedFp)))===1;
}
// Revoke the active passkey: tombstone its fingerprint and delete it, atomically.
export async function revokeOwnerPasskey({store,branch,now=Date.now()}){
 const cred=await readCredential(store,branch);if(!cred)return false;
 const k=keysFor(branch),fp=cred.fp||keyFingerprint(cred.jwk);
 return (await store.revoke(k.cred,k.revoked(fp),cred.id,new Date(now).toISOString()))===1;
}
export async function loginOptions({store,cfg}){
 let cred=await readCredential(store,cfg.scope);
 if(!cred&&await activateApproved({store,cfg}))cred=await readCredential(store,cfg.scope);
 if(!cred)throw fail('not-enrolled');
 const challenge=b64u(randomBytes(32));
 await store.setNX(keysFor(cfg.scope).chal(challenge),'login',PASSKEY_LIMITS.challengeTtlSec);
 const onIPhonePreview=cfg.branch==='codex/jeremiah-iphone-trial';
 const credential={type:'public-key',id:cred.id};
 return {challenge,rpId:cfg.rpId,allowCredentials:[credential],userVerification:'required',timeout:120000,...(onIPhonePreview?{hints:['client-device']}:{})};
}
export async function verifyLogin({store,cfg,credential}){
 const r=credential?.response;
 if(credential?.type!=='public-key'||typeof credential.id!=='string'||typeof r?.clientDataJSON!=='string'||typeof r?.authenticatorData!=='string'||typeof r?.signature!=='string')throw fail('malformed');
 const challenge=await consumeChallenge(store,cfg.scope,r.clientDataJSON,'login');
 const clientData=checkClientData(r.clientDataJSON,{type:'webauthn.get',challenge,origin:cfg.origin});
 const cred=await readCredential(store,cfg.scope);
 if(!cred)throw fail('not-enrolled');
 if(!same(credential.id,cred.id))throw fail('unknown-credential');
 const authData=fromB64u(r.authenticatorData);
 const ad=parseAuthData(authData);
 if(!same(ad.rpIdHash.toString('hex'),sha256(cfg.rpId).toString('hex')))throw fail('rp-id');
 if(!ad.up||!ad.uv)throw fail('user-verification');
 const data=Buffer.concat([authData,sha256(clientData)]);
 const key=createPublicKey({key:cred.jwk,format:'jwk'});
 const ok=cred.alg===-7?verifySig('sha256',data,{key,dsaEncoding:'der'},fromB64u(r.signature)):verifySig('sha256',data,key,fromB64u(r.signature));
 if(!ok)throw fail('signature');
 if((ad.signCount>0||cred.signCount>0)&&ad.signCount<=cred.signCount)throw fail('sign-count');
 // Compare-and-set: fails if the credential was revoked or replaced meanwhile,
 // so a racing login can never write a revoked credential back.
 const bumped=await store.bumpCount(keysFor(cfg.scope).cred,cred.id,ad.signCount);
 if(bumped===0)throw fail('not-enrolled');
 if(bumped!==1)throw fail('sign-count');
 return cred;
}

// ---------- owner session cookie ----------
const credTag=id=>sha256('cred:'+id).toString('hex').slice(0,24);
const mac=(secret,value)=>createHmac('sha256',secret).update('jeremiah-owner-passkey-v1.'+value).digest('base64url');
export function sessionCookie(secret,credId,now=Date.now()){
 const value=b64u(Buffer.from(JSON.stringify({v:1,c:credTag(credId),exp:now+PASSKEY_LIMITS.sessionTtlSec*1000})));
 return `${COOKIE}=${value}.${mac(secret,value)}; HttpOnly; Secure; SameSite=Strict; Path=/api/jeremiah; Max-Age=${PASSKEY_LIMITS.sessionTtlSec}`;
}
const clearCookie=`${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api/jeremiah; Max-Age=0`;
function readCookie(req){return String(req?.headers?.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';}

// True only for a valid, unexpired cookie for the CURRENTLY enrolled passkey,
// on the configured preview host. Returns the signing secret for reuse.
// The owner: his passkey, or signed in to his own account (members.mjs).
export async function verifyOwnerPasskeySession(req,{env=process.env,store,now=Date.now(),member=verifyMember}={}){
 const pk=await passkeySession(req,{env,store,now});if(pk.owner)return pk;
 const m=await member(req,{env,now});return m?.admin===true?{owner:true,secret:m.secret}:pk;
}
async function passkeySession(req,{env=process.env,store,now=Date.now()}={}){
 const cfg=passkeyConfig(env,req,now);
 if(!cfg.enabled)return {owner:false};
 const raw=readCookie(req);if(!raw)return {owner:false};
 const [value,sig]=raw.split('.');if(!value||!sig)return {owner:false};
 try{
  const secret=await ownerSigningSecret(store,cfg.scope);
  if(!same(sig,mac(secret,value)))return {owner:false};
  const s=JSON.parse(fromB64u(value).toString('utf8'));
  if(s?.v!==1||!(Number.isFinite(s.exp)&&s.exp>now))return {owner:false};
  const cred=await readCredential(store,cfg.scope);
  if(!cred||!same(s.c,credTag(cred.id)))return {owner:false};
  return {owner:true,secret};
 }catch{return {owner:false};}
}

// ---------- HTTP: /api/jeremiah/live-voice?action=passkey-... ----------
const log=fields=>console.info(JSON.stringify({event:'owner_passkey',...fields}));
// Only something shaped like a model name is ever shown, so a key pasted into
// the wrong box stays hidden.
const modelName=v=>/^(gpt|o\d|chatgpt)[a-z0-9.-]{0,48}$/i.test(v||'')?v:v?'not a model name':'not set';
export async function handleOwnerPasskey(req,res,{env=process.env,store,now=()=>Date.now()}={}){
 const cfg=passkeyConfig(env,req,now());
 if(!cfg.enabled){sendJson(res,404,{error:'Not found.'});return;}
 res.setHeader('Cache-Control','no-store');
 const action=(new URL(req.url||'/','http://x').searchParams.get('action')||'').replace(/^passkey-/,'');
 try{
  if(req.method==='GET'&&action==='status'){
   const cred=await readCredential(store,cfg.scope);
   const v=await verifyOwnerPasskeySession(req,{env,store,now:now()});
   sendJson(res,200,{available:true,enrolled:Boolean(cred),enrollOpen:!cred&&cfg.enrollWindow,approvalSet:!cred&&cfg.enrollWindow&&Boolean(cfg.approvedFp),verified:v.owner,
    // The names of the models he runs on, for the signed-in owner only (Dec 23
    // 2026: Vercel hides the setting). Names, never keys or other values.
    ...(v.owner?{models:{teaching:modelName(env.JEREMIAH_LIVE_TALK_BRAIN_MODEL||env.JEREMIAH_OPENAI_MODEL_FAST),setBy:env.JEREMIAH_LIVE_TALK_BRAIN_MODEL?'JEREMIAH_LIVE_TALK_BRAIN_MODEL':'JEREMIAH_OPENAI_MODEL_FAST'}}:{})});return;
  }
  if(req.method!=='POST'){sendJson(res,405,{error:'Method not allowed'});return;}
  if(req.headers?.['sec-fetch-site']==='cross-site'||req.headers?.origin!==cfg.origin){sendJson(res,403,{ok:false,reason:'same-origin'});return;}
  if(action==='logout'){res.setHeader('Set-Cookie',clearCookie);sendJson(res,200,{ok:true});return;}
  if(action==='revoke'){
   if(!(await passkeySession(req,{env,store,now:now()})).owner){sendJson(res,401,{ok:false,reason:'owner-required'});return;}
   const revoked=await revokeOwnerPasskey({store,branch:cfg.scope,now:now()});
   res.setHeader('Set-Cookie',clearCookie);log({action,status:200});sendJson(res,200,{ok:true,revoked});return;
  }
  if(action==='register-options'){
   if(!cfg.enrollWindow||await readCredential(store,cfg.scope)){sendJson(res,403,{ok:false,reason:'enroll-closed'});return;}
   sendJson(res,200,{ok:true,publicKey:await registrationOptions({store,cfg})});return;
  }
  if(action==='login-options'){sendJson(res,200,{ok:true,publicKey:await loginOptions({store,cfg})});return;}
  let body;try{body=await readJsonBody(req,PASSKEY_LIMITS.maxBodyBytes);}catch{throw fail('malformed');}
  if(action==='register'){
   if(!cfg.enrollWindow){sendJson(res,403,{ok:false,reason:'enroll-closed'});return;}
   const cred=await verifyRegistration({store,cfg,credential:body?.credential,now:now()});
   // No cookie: a staged passkey is not the owner until the fingerprint is approved.
   log({action,status:202});sendJson(res,202,{ok:true,pending:true,enrolled:false,verified:false,fingerprint:formatFingerprint(cred.fp)});return;
  }
  if(action==='login'){
   const cred=await verifyLogin({store,cfg,credential:body?.credential});
   res.setHeader('Set-Cookie',sessionCookie(await ownerSigningSecret(store,cfg.scope),cred.id,now()));
   log({action,status:200});sendJson(res,200,{ok:true,verified:true});return;
  }
  sendJson(res,400,{ok:false,reason:'action'});
 }catch(e){
  const reason=/^[a-z-]{1,30}$/.test(e?.reason||'')?e.reason:/^redis_[a-z0-9_]{1,30}$/.test(e?.code||'')?e.code:'failed';
  const status=reason==='not-enrolled'?404:reason==='already-enrolled'||reason==='too-many-pending'?409:/^redis_/.test(reason)||reason==='failed'||reason==='secret-unavailable'?503:401;
  log({action,status,reason});sendJson(res,status,{ok:false,reason});
 }
}
