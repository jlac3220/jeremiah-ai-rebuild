// Offline tests for the password-free owner passkey (#81 7391842487).
// A software authenticator (node:crypto P-256 / RSA) plays the owner's
// device. No network, no Redis, no provider.
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign as signData} from 'node:crypto';
import {handleOwnerPasskey,memoryPasskeyStore,verifyOwnerPasskeySession,passkeyConfig,decodeCbor,PASSKEY_LIMITS} from '../server/ownerPasskey.mjs';
import {withPilotService} from '../server/pilotSecurity.mjs';
import {handleLiveVoice} from '../server/liveVoiceHandler.mjs';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';

const HOST='jeremiah-ai-rebuild-git-claude-test-owner.vercel.app',ORIGIN='https://'+HOST,BRANCH='claude/modest-knuth-e0frkw';
const NOW=Date.parse('2026-12-03T21:00:00Z');
const baseEnv=(extra={})=>({VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:BRANCH,VERCEL_BRANCH_URL:HOST,VERCEL_URL:'jeremiah-ai-rebuild-abc123.vercel.app',
 JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:BRANCH,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'60',
 JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL:new Date(NOW+3600_000).toISOString(),...extra});

// ---- tiny CBOR encoder for the authenticator ----
function head(major,n){if(n<24)return Buffer.from([major<<5|n]);if(n<256)return Buffer.from([major<<5|24,n]);const b=Buffer.alloc(3);b[0]=major<<5|25;b.writeUInt16BE(n,1);return b;}
function cbor(v){
 if(Buffer.isBuffer(v))return Buffer.concat([head(2,v.length),v]);
 if(typeof v==='string'){const b=Buffer.from(v);return Buffer.concat([head(3,b.length),b]);}
 if(Number.isInteger(v))return v>=0?head(0,v):head(1,-1-v);
 if(v instanceof Map)return Buffer.concat([head(5,v.size),...[...v].flatMap(([k,x])=>[cbor(k),cbor(x)])]);
 throw new Error('cbor type');
}
const b64u=b=>Buffer.from(b).toString('base64url');
const sha=b=>createHash('sha256').update(b).digest();

function authenticator({rpId=HOST,kind='ec'}={}){
 const {privateKey,publicKey}=kind==='rsa'?generateKeyPairSync('rsa',{modulusLength:2048}):generateKeyPairSync('ec',{namedCurve:'P-256'});
 const jwk=publicKey.export({format:'jwk'});
 const cose=kind==='rsa'?new Map([[1,3],[3,-257],[-1,Buffer.from(jwk.n,'base64url')],[-2,Buffer.from(jwk.e,'base64url')]])
  :new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]);
 const credId=Buffer.from('owner-device-credential-'+kind);
 let count=0;
 const flags=({up=true,uv=true,at=false})=>(up?1:0)|(uv?4:0)|(at?0x40:0);
 const authData=(o={},rp=rpId)=>{const c=Buffer.alloc(4);c.writeUInt32BE(o.count??count);return Buffer.concat([sha(rp),Buffer.from([flags(o)]),c,...(o.at?[Buffer.alloc(16),Buffer.from([0,credId.length]),credId,cbor(cose)]:[])]);};
 const clientData=(type,challenge,origin=ORIGIN)=>Buffer.from(JSON.stringify({type,challenge,origin,crossOrigin:false}));
 return {
  credId,
  create(opts,o={}){
   const cd=clientData('webauthn.create',o.challenge??opts.challenge,o.origin);
   const att=cbor(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData({at:true,uv:o.uv??true},o.rp)]]));
   return {type:'public-key',id:b64u(credId),rawId:b64u(credId),response:{clientDataJSON:b64u(cd),attestationObject:b64u(att)}};
  },
  get(opts,o={}){
   if(o.count===undefined)count+=1;
   const cd=clientData('webauthn.get',o.challenge??opts.challenge,o.origin);
   const ad=authData({uv:o.uv??true,count:o.count},o.rp);
   let sig=kind==='rsa'?signData('sha256',Buffer.concat([ad,sha(cd)]),privateKey):signData('sha256',Buffer.concat([ad,sha(cd)]),{key:privateKey,dsaEncoding:'der'});
   if(o.tamper)sig=Buffer.from(sig.map((x,i)=>i===10?x^1:x));
   return {type:'public-key',id:o.id??b64u(credId),rawId:b64u(credId),response:{clientDataJSON:b64u(cd),authenticatorData:b64u(ad),signature:b64u(sig)}};
  },
 };
}

// ---- HTTP harness ----
function call({env,store,method='POST',action,body,cookie,origin=ORIGIN,host=HOST,now=NOW}){
 const headers={host,...(origin?{origin}:{}),...(cookie?{cookie}:{})};if(method==='GET')delete headers.origin;
 const req={method,url:'/api/jeremiah/live-voice?action=passkey-'+action,headers,body:body===undefined?undefined:body};
 const out={status:0,headers:{},body:null};
 const res={setHeader:(k,v)=>{out.headers[k.toLowerCase()]=v;},getHeader:k=>out.headers[k.toLowerCase()],writeHead(s,h){out.status=s;Object.assign(out.headers,h||{});},end(b){out.body=b?JSON.parse(b):null;},set statusCode(s){out.status=s;},get statusCode(){return out.status;}};
 return handleOwnerPasskey(req,res,{env,store,now:()=>now}).then(()=>out);
}
const cookieOf=r=>String(r.headers['set-cookie']||'').split(';')[0];
let n=0;const test=async(name,fn)=>{await fn();n++;console.log('ok',n,name);};

await test('sendJson harness works and gate-off is 404 everywhere (production, other branch, pilot released, other host, no opt-in)',async()=>{
 const store=memoryPasskeyStore();
 for(const env of [baseEnv({VERCEL_ENV:'production'}),baseEnv({VERCEL_GIT_COMMIT_REF:'main'}),baseEnv({PILOT_RELEASE_APPROVED:'true'}),baseEnv({JEREMIAH_LIVE_VOICE_PREVIEW:''}),baseEnv({VERCEL:''})])
  assert.equal((await call({env,store,method:'GET',action:'status'})).status,404);
 assert.equal((await call({env:baseEnv(),store,method:'GET',action:'status',host:'pilot.jeremiah.app'})).status,404);
 assert.equal((await call({env:baseEnv(),store,method:'GET',action:'status',host:'jeremiah-ai-rebuild-abc123.vercel.app'})).status,404,'per-deployment URL is not the passkey relying party');
 assert.equal(store.map.size,0);
});

await test('enrollment window: closed when unset, past, or more than 48 h ahead',async()=>{
 for(const until of ['',new Date(NOW-1).toISOString(),new Date(NOW+PASSKEY_LIMITS.maxEnrollAheadMs+60_000).toISOString(),'garbage']){
  const store=memoryPasskeyStore(),env=baseEnv({JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL:until});
  const s=await call({env,store,method:'GET',action:'status'});
  assert.deepEqual(s.body,{available:true,enrolled:false,enrollOpen:false,verified:false});
  assert.equal((await call({env,store,action:'register-options'})).status,403);
 }
});

const store=memoryPasskeyStore(),env=baseEnv(),dev=authenticator();
let ownerCookie;
await test('owner enrolls once with user verification and gets an owner cookie; no secret is ever returned',async()=>{
 const o=await call({env,store,action:'register-options'});
 assert.equal(o.status,200);assert.equal(o.body.publicKey.rp.id,HOST);assert.equal(o.body.publicKey.authenticatorSelection.userVerification,'required');
 const r=await call({env,store,action:'register',body:{credential:dev.create(o.body.publicKey)}});
 assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.verified,true);
 ownerCookie=cookieOf(r);
 assert.match(r.headers['set-cookie'],/HttpOnly; Secure; SameSite=Strict; Path=\/api\/jeremiah; Max-Age=28800/);
 const secret=[...store.map].find(([k])=>k.endsWith(':signing-secret'))[1];
 assert.ok(secret.length>=32);assert.ok(!JSON.stringify(r).includes(secret));
 assert.equal((await call({env,store,method:'GET',action:'status',cookie:ownerCookie})).body.verified,true);
});

await test('enrollment is one-shot: a second device is refused even inside the window',async()=>{
 assert.deepEqual((await call({env,store,action:'register-options'})).body,{ok:false,reason:'enroll-closed'});
 const st=await call({env,store,method:'GET',action:'status'});assert.equal(st.body.enrolled,true);assert.equal(st.body.enrollOpen,false);
});

await test('login with the enrolled passkey yields a valid owner session',async()=>{
 const o=await call({env,store,action:'login-options'});assert.equal(o.status,200);
 assert.equal(o.body.publicKey.allowCredentials[0].id,b64u(dev.credId));
 const r=await call({env,store,action:'login',body:{credential:dev.get(o.body.publicKey)}});
 assert.equal(r.status,200,JSON.stringify(r.body));
 const v=await verifyOwnerPasskeySession({headers:{host:HOST,cookie:cookieOf(r)}},{env,store,now:NOW});
 assert.equal(v.owner,true);
});

await test('rejects: replayed challenge, wrong origin, wrong RP, no user verification, tampered signature, other credential, cloned counter',async()=>{
 const reason=async(mut)=>{const o=await call({env,store,action:'login-options'});const r=await call({env,store,action:'login',body:{credential:mut(o.body.publicKey)}});assert.notEqual(r.status,200);return r.body.reason;};
 const o=await call({env,store,action:'login-options'});
 assert.equal((await call({env,store,action:'login',body:{credential:dev.get(o.body.publicKey)}})).status,200);
 assert.equal((await call({env,store,action:'login',body:{credential:dev.get(o.body.publicKey)}})).body.reason,'challenge','single-use challenge');
 assert.equal(await reason(p=>dev.get(p,{origin:'https://evil.example'})),'origin');
 assert.equal(await reason(p=>dev.get(p,{rp:'evil.vercel.app'})),'rp-id');
 assert.equal(await reason(p=>dev.get(p,{uv:false})),'user-verification');
 assert.equal(await reason(p=>dev.get(p,{tamper:true})),'signature');
 assert.equal(await reason(p=>dev.get(p,{id:b64u(Buffer.from('another-credential-0000'))})),'unknown-credential');
 assert.equal(await reason(p=>dev.get(p,{count:1})),'sign-count');
 const other=authenticator();
 assert.equal(await reason(p=>other.get(p)),'signature','a different device with the same credential id cannot sign');
 assert.equal(await reason(p=>dev.get(p,{challenge:b64u(Buffer.alloc(32,7))})),'challenge','unknown challenge');
});

await test('cross-site POSTs are refused before any ceremony',async()=>{
 assert.equal((await call({env,store,action:'login-options',origin:'https://evil.example'})).status,403);
 assert.equal((await call({env,store,action:'login-options',origin:null})).status,403);
});

await test('cookie: forged, expired, wrong host and revoked-credential cookies are rejected',async()=>{
 const ok=req=>verifyOwnerPasskeySession(req,{env,store,now:NOW}).then(v=>v.owner);
 const [name,val]=ownerCookie.split('=');const [value,sig]=val.split('.');
 assert.equal(await ok({headers:{host:HOST,cookie:ownerCookie}}),true);
 assert.equal(await ok({headers:{host:HOST,cookie:name+'='+value+'.'+sig.slice(0,-2)+'AA'}}),false);
 const forged=Buffer.from(JSON.stringify({v:1,c:'x',exp:NOW+1e9})).toString('base64url');
 assert.equal(await ok({headers:{host:HOST,cookie:name+'='+forged+'.'+sig}}),false);
 assert.equal(await verifyOwnerPasskeySession({headers:{host:HOST,cookie:ownerCookie}},{env,store,now:NOW+PASSKEY_LIMITS.sessionTtlSec*1000+1}).then(v=>v.owner),false,'expired');
 assert.equal(await ok({headers:{host:'other.vercel.app',cookie:ownerCookie}}),false);
 assert.equal(await verifyOwnerPasskeySession({headers:{host:HOST,cookie:ownerCookie}},{env:baseEnv({VERCEL_ENV:'production'}),store,now:NOW}).then(v=>v.owner),false,'never in production');
 const credKey=[...store.map.keys()].find(k=>k.endsWith(':credential'));const saved=store.map.get(credKey);
 store.map.delete(credKey);assert.equal(await ok({headers:{host:HOST,cookie:ownerCookie}}),false,'revoking the passkey revokes sessions');
 store.map.set(credKey,saved);
});

await test('a different branch gets a different secret and credential namespace',async()=>{
 const env2=baseEnv({VERCEL_GIT_COMMIT_REF:'claude/other',JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:'claude/other'});
 assert.equal(await verifyOwnerPasskeySession({headers:{host:HOST,cookie:ownerCookie}},{env:env2,store,now:NOW}).then(v=>v.owner),false);
 assert.equal((await call({env:env2,store,method:'GET',action:'status'})).body.enrolled,false);
});

await test('RSA (RS256) authenticators are supported',async()=>{
 const s=memoryPasskeyStore(),d=authenticator({kind:'rsa'});
 const o=await call({env,store:s,action:'register-options'});
 assert.equal((await call({env,store:s,action:'register',body:{credential:d.create(o.body.publicKey)}})).status,200);
 const l=await call({env,store:s,action:'login-options'});
 assert.equal((await call({env,store:s,action:'login',body:{credential:d.get(l.body.publicKey)}})).status,200);
});

await test('registration without user verification or from another origin is refused and enrolls nothing',async()=>{
 const s=memoryPasskeyStore(),d=authenticator();
 for(const o of [{uv:false},{origin:'https://evil.example'},{rp:'evil.vercel.app'}]){
  const opt=await call({env,store:s,action:'register-options'});
  assert.notEqual((await call({env,store:s,action:'register',body:{credential:d.create(opt.body.publicKey,o)}})).status,200);
 }
 assert.equal([...s.map.keys()].some(k=>k.endsWith(':credential')),false);
});

await test('CBOR decoder rejects truncated and over-deep input',async()=>{
 assert.throws(()=>decodeCbor(Buffer.from([0x5a,0,0,0,10,1])));
 assert.throws(()=>decodeCbor(Buffer.alloc(40,0x81)));
});

await test('config: passkey host must be the branch URL',async()=>{
 assert.equal(passkeyConfig(baseEnv({VERCEL_BRANCH_URL:''}),{headers:{host:HOST}},NOW).enabled,false);
 assert.equal(passkeyConfig(baseEnv(),{headers:{host:HOST}},NOW).enabled,true);
});

await test('withPilotService: verifiedOwner bypasses only the pilot mode; origin checks and limits still apply',async()=>{
 const saved={...process.env};
 Object.assign(process.env,{VERCEL:'1',UPSTASH_REDIS_REST_URL:'',KV_REST_API_URL:''});delete process.env.PILOT_SESSION_SECRET;delete process.env.PILOT_ACCESS_MODE;
 try{
  const run=async(opts,headers={host:HOST})=>{const out={};let ran=false;const res={setHeader(){},writeHead(s){out.status=s;},end(b){out.body=b?JSON.parse(b):null;},set statusCode(s){out.status=s;}};await withPilotService({headers},res,'live-voice',()=>{ran=true;},{exposeReason:true,...opts});return {...out,ran};};
  const closed=await run({});assert.equal(closed.status,503);assert.equal(closed.ran,false);assert.equal(closed.body.reason,'signing_missing');
  const secret='s'.repeat(43);
  const cross=await run({verifiedOwner:{secret}},{host:HOST,'sec-fetch-site':'cross-site'});assert.equal(cross.status,403);assert.equal(cross.ran,false);
  const noRedis=await run({verifiedOwner:{secret}});assert.equal(noRedis.status,503,'limits need Redis: fails closed');assert.equal(noRedis.ran,false);assert.equal(noRedis.body.reason,'redis_config');
  const short=await run({verifiedOwner:{secret:'short'}});assert.equal(short.body.reason,'signing_missing','a short secret is not a passkey owner');
 }finally{for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});

await test('live-voice route: no passkey -> pilot closed; valid passkey -> past the owner gate (then Redis limits fail closed offline)',async()=>{
 const saved={...process.env};
 for(const k of ['PILOT_SESSION_SECRET','PILOT_ACCESS_MODE','PILOT_OWNER_PASSWORD','UPSTASH_REDIS_REST_URL','KV_REST_API_URL'])delete process.env[k];
 Object.assign(process.env,baseEnv(),{JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL:''});
 try{
  const run=async cookie=>{const out={};const res={setHeader(){},writeHead(s){out.status=s;},end(b){out.body=b?JSON.parse(b):null;},set statusCode(s){out.status=s;},on(){}};
   await handleLiveVoice({method:'GET',url:'/api/jeremiah/live-voice?action=status',headers:{host:HOST,...(cookie?{cookie}:{})}},res,{store});return out;};
  const anon=await run(null);assert.equal(anon.status,503);assert.equal(anon.body.reason,'signing_missing');
  const spoofed=await run('jeremiah_owner_pk=e30.AAAA');assert.equal(spoofed.body.reason,'signing_missing');
  const owner=await run(ownerCookie);assert.equal(owner.status,503);assert.equal(owner.body.reason,'redis_config','owner reaches the usage limits; without Redis nothing runs');
  process.env.VERCEL_ENV='production';assert.equal((await run(ownerCookie)).status,404);
 }finally{for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});

console.log(`owner passkey: ${n} checks passed`);

// Paid approval stays closed; evidence is recorded but not an approval.
{
 const {VOICE_PAID_APPROVAL,VERIFIED_PRICE_EVIDENCE,ttsClipBoundUsd,paidApprovalBlockers}=await import('../prototypes/jeremiah-live/voice/paidApproval.mjs');
 assert.equal(VOICE_PAID_APPROVAL.approved,false);
 assert.deepEqual(paidApprovalBlockers(VOICE_PAID_APPROVAL),['paid-not-approved']);
 assert.equal(VERIFIED_PRICE_EVIDENCE.tts.maxAuthoredClipUsd,null,'no invented TTS bound');
 assert.equal(ttsClipBoundUsd({}),null);
 assert.equal(ttsClipBoundUsd({maxInputTokens:2000,maxOutputTokens:2000}),0.0252);
 console.log('ok paid approval unchanged (approved:false); TTS bound only from documented limits');
}
