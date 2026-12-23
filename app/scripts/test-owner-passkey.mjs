// Offline tests for the password-free owner passkey (#81 7391842487).
// A software authenticator (node:crypto P-256 / RSA) plays the owner's
// device. No network, no Redis, no provider.
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign as signData} from 'node:crypto';
import {handleOwnerPasskey,memoryPasskeyStore,verifyOwnerPasskeySession,passkeyConfig,decodeCbor,PASSKEY_LIMITS,verifyLogin,revokeOwnerPasskey,redisPasskeyStore} from '../server/ownerPasskey.mjs';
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

function authenticator({rpId=HOST,kind='ec',name='owner'}={}){
 const {privateKey,publicKey}=kind==='rsa'?generateKeyPairSync('rsa',{modulusLength:2048}):generateKeyPairSync('ec',{namedCurve:'P-256'});
 const jwk=publicKey.export({format:'jwk'});
 const cose=kind==='rsa'?new Map([[1,3],[3,-257],[-1,Buffer.from(jwk.n,'base64url')],[-2,Buffer.from(jwk.e,'base64url')]])
  :new Map([[1,2],[3,-7],[-1,1],[-2,Buffer.from(jwk.x,'base64url')],[-3,Buffer.from(jwk.y,'base64url')]]);
 const credId=Buffer.from(name+'-device-credential-'+kind);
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
  assert.deepEqual(s.body,{available:true,enrolled:false,enrollOpen:false,approvalSet:false,verified:false});
  assert.equal((await call({env,store,action:'register-options'})).status,403);
 }
});

const store=memoryPasskeyStore(),env=baseEnv(),dev=authenticator();
let ownerCookie,ownerFp;
const stage=async(st,e,d)=>{const o=await call({env:e,store:st,action:'register-options'});assert.equal(o.status,200,JSON.stringify(o.body));return call({env:e,store:st,action:'register',body:{credential:d.create(o.body.publicKey)}});};
const loginAs=async(st,e,d,now=NOW)=>{
 const options=await call({env:e,store:st,action:'login-options',now});
 if(options.status!==200)return options;
 return call({env:e,store:st,action:'login',body:{credential:d.get(options.body.publicKey)},now});
};
const credKeys=st=>[...st.map.keys()].filter(k=>k.endsWith(':credential'));

await test('iPhone trial enrollment requests a device passkey',async()=>{
 const branch='codex/jeremiah-iphone-trial';
 const env=baseEnv({VERCEL_GIT_COMMIT_REF:branch,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:branch});
 const response=await call({env,store:memoryPasskeyStore(),action:'register-options'});
 assert.equal(response.status,200);
 assert.deepEqual(response.body.publicKey.authenticatorSelection,{
  authenticatorAttachment:'platform',residentKey:'required',requireResidentKey:true,userVerification:'required',
 });
});

await test('first-visitor bootstrap is closed: a staged passkey (owner or attacker) grants no cookie, no session, no activation',async()=>{
 const o=await call({env,store,action:'register-options'});
 assert.equal(o.body.publicKey.rp.id,HOST);assert.equal(o.body.publicKey.authenticatorSelection.userVerification,'required');
 const attacker=authenticator({name:'attacker'});
 const ra=await stage(store,env,attacker);
 assert.equal(ra.status,202);assert.equal(ra.body.pending,true);assert.equal(ra.headers['set-cookie'],undefined,'no cookie for a staged key');
 const r=await stage(store,env,dev);
 assert.equal(r.status,202,JSON.stringify(r.body));assert.equal(r.body.verified,false);assert.equal(r.headers['set-cookie'],undefined);
 assert.match(r.body.fingerprint,/^[0-9a-f]{4}(-[0-9a-f]{4}){7}$/);assert.notEqual(r.body.fingerprint,ra.body.fingerprint);
 ownerFp=r.body.fingerprint;
 assert.equal(credKeys(store).length,0,'nothing active');
 assert.equal((await loginAs(store,env,attacker)).body.reason,'not-enrolled','no approval: attacker cannot activate');
 assert.equal((await loginAs(store,env,dev)).body.reason,'not-enrolled','no approval: even the owner device is not active');
 assert.equal((await call({env,store,method:'GET',action:'status'})).body.enrolled,false);
});

await test('only the owner-approved fingerprint is promoted; the attacker staged first and still cannot log in',async()=>{
 const attacker=authenticator({name:'attacker'});
 const envA=baseEnv({JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:ownerFp});
 assert.equal((await call({env:envA,store,method:'GET',action:'status'})).body.approvalSet,true);
 assert.equal((await loginAs(store,envA,attacker)).body.reason,'unknown-credential','approval activates the owner key only');
 const r=await loginAs(store,envA,dev);assert.equal(r.status,200,JSON.stringify(r.body));
 ownerCookie=cookieOf(r);Object.assign(env,{JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:ownerFp});
 assert.match(r.headers['set-cookie'],/HttpOnly; Secure; SameSite=Strict; Path=\/api\/jeremiah; Max-Age=28800/);
 const secret=[...store.map].find(([k])=>k.endsWith(':signing-secret'))[1];
 assert.ok(secret.length>=32);assert.ok(!JSON.stringify(r).includes(secret));
 assert.equal((await call({env,store,method:'GET',action:'status',cookie:ownerCookie})).body.verified,true);
 assert.equal([...store.map.keys()].filter(k=>k.includes(':pending:')).length,1,'owner pending consumed; attacker pending left to expire');
});

await test('approval needs the window still open, a well-formed fingerprint, and a staged key',async()=>{
 const s=memoryPasskeyStore(),d=authenticator({name:'w'});
 const r=await stage(s,env,d);const fp=r.body.fingerprint;
 for(const extra of [{JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:fp,JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL:''},{JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:'1234'},{JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:fp.replace(/^./,c=>c==='0'?'1':'0')}])
  assert.equal((await loginAs(s,baseEnv(extra),d)).body.reason,'not-enrolled',JSON.stringify(extra));
 assert.equal(credKeys(s).length,0);
 const s2=memoryPasskeyStore();
 assert.equal((await loginAs(s2,baseEnv({JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:fp}),d)).body.reason,'not-enrolled','approval before staging activates nothing');
 assert.equal((await loginAs(s,baseEnv({JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:fp.toUpperCase().replace(/-/g,' ')}),d)).status,200,'case/separators normalized');
});

await test('staging is limited per day (enrollment flooding fails closed, never open)',async()=>{
 const s=memoryPasskeyStore();
 for(let i=0;i<PASSKEY_LIMITS.maxPendingPerDay;i++)assert.equal((await stage(s,env,authenticator({name:'f'+i}))).status,202);
 const r=await stage(s,env,authenticator({name:'over'}));assert.equal(r.status,409);assert.equal(r.body.reason,'too-many-pending');
});

await test('enrollment is one-shot: once active, every further staging is refused even inside the window',async()=>{
 assert.deepEqual((await call({env,store,action:'register-options'})).body,{ok:false,reason:'enroll-closed'});
 const st=await call({env,store,method:'GET',action:'status'});assert.equal(st.body.enrolled,true);assert.equal(st.body.enrollOpen,false);assert.equal(st.body.approvalSet,false);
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
 const r=await stage(s,env,d);assert.equal(r.status,202);
 assert.equal((await loginAs(s,baseEnv({JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:r.body.fingerprint}),d)).status,200);
});

await test('revocation: tombstone + delete; the same approval cannot re-activate; owner-only HTTP revoke',async()=>{
 const s=memoryPasskeyStore(),d=authenticator({name:'rv'});
 const fp=(await stage(s,env,d)).body.fingerprint,e=baseEnv({JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:fp});
 const l=await loginAs(s,e,d);assert.equal(l.status,200);const ck=cookieOf(l);
 assert.equal((await call({env:e,store:s,action:'revoke'})).status,401,'anonymous revoke refused');
 const rv=await call({env:e,store:s,action:'revoke',cookie:ck});assert.equal(rv.status,200);assert.equal(rv.body.revoked,true);
 assert.equal(credKeys(s).length,0);
 assert.equal(await verifyOwnerPasskeySession({headers:{host:HOST,cookie:ck}},{env:e,store:s,now:NOW}).then(v=>v.owner),false);
 // Same device re-stages the same key under the same approval: tombstone refuses it.
 assert.equal((await stage(s,e,d)).status,202);
 assert.equal((await loginAs(s,e,d)).body.reason,'not-enrolled','revoked fingerprint never re-activates');
});

await test('race: a login in flight when the passkey is revoked cannot write it back (atomic compare-and-set)',async()=>{
 const s=memoryPasskeyStore(),d=authenticator({name:'race'});
 const fp=(await stage(s,env,d)).body.fingerprint,e=baseEnv({JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT:fp});
 assert.equal((await loginAs(s,e,d)).status,200);
 const o=await call({env:e,store:s,action:'login-options'});const credential=d.get(o.body.publicKey);
 // Revoke between the login's read and its counter write.
 const raced={...s,bumpCount:async(...a)=>{await revokeOwnerPasskey({store:s,branch:BRANCH,now:NOW});return s.bumpCount(...a);}};
 const cfg=passkeyConfig(e,{headers:{host:HOST}},NOW);
 await assert.rejects(verifyLogin({store:raced,cfg,credential}),e=>e.reason==='not-enrolled');
 assert.equal(credKeys(s).length,0,'revocation stands');
 // A concurrent replacement (different id) also defeats a stale counter write.
 assert.equal(await s.bumpCount('k-missing','x',5),0);
});

await test('Redis store sends each multi-step operation as ONE atomic EVAL script',async()=>{
 const calls=[];const st=redisPasskeyStore(async(script,keys,args)=>{calls.push({script,keys,args});return 1;});
 await st.stagePending('p','c','v',10,5);await st.activate('c','p','r');await st.bumpCount('c','id',3);await st.revoke('c','r','id','t');
 assert.equal(calls.length,4);
 assert.match(calls[1].script,/EXISTS',KEYS\[3\]/);assert.match(calls[2].script,/c\.id~=ARGV\[1\]/);assert.match(calls[2].script,/n<=o then return -1/);assert.match(calls[3].script,/SET',KEYS\[2\].*DEL',KEYS\[1\]/);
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
  // The route checks the real clock, so use a freshly issued owner session.
  const login=await loginAs(store,env,dev,Date.now());
  assert.equal(login.status,200,JSON.stringify(login.body));
  const freshOwnerCookie=cookieOf(login);
  const owner=await run(freshOwnerCookie);assert.equal(owner.status,503);assert.equal(owner.body.reason,'redis_config','owner reaches the usage limits; without Redis nothing runs');
  process.env.VERCEL_ENV='production';assert.equal((await run(freshOwnerCookie)).status,404);
 }finally{for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});

// Owner, Dec 23 2026: one passkey sign-in covers talking and typing.
await test('typed Ask: the owner passkey opens it on the Live budget; everyone else still meets the pilot gate',async()=>{
 const {handleAskJeremiah}=await import('../server/askJeremiahHandler.mjs');const TYPED_HOLD_MICROS=60_000; // an unlisted model holds the most
 const saved={...process.env},realFetch=globalThis.fetch;
 for(const k of ['PILOT_SESSION_SECRET','PILOT_ACCESS_MODE','PILOT_OWNER_PASSWORD','PILOT_MODEL_PRICING_JSON','KV_REST_API_URL'])delete process.env[k];
 Object.assign(process.env,baseEnv(),{UPSTASH_REDIS_REST_URL:'https://redis.test',UPSTASH_REDIS_REST_TOKEN:'t',OPENAI_API_KEY:'k',JEREMIAH_OPENAI_MODEL_FAST:'fast-model',PILOT_DEPLOYMENT_SCOPE:'og1'});
 try{
  let provider=0;const held=[];
  globalThis.fetch=async url=>{if(String(url).startsWith('https://redis.test'))return new Response('{"result":0}');provider++;return new Response('{"error":{}}',{status:400});};
  const run=async(cookie,{host=HOST,budget=async x=>{held.push(x.costMicros);}}={})=>{const out={};const res={setHeader(){},writeHead(s){out.status=s;},end(b){out.body=b?JSON.parse(b):null;},set statusCode(s){out.status=s;}};
   await handleAskJeremiah({method:'POST',url:'/api/jeremiah/ask',headers:{host,...(cookie?{cookie}:{})},body:{question:'Why is baptism necessary for salvation?'}},res,{store,budget});return out;};
  const cookie=cookieOf(await loginAs(store,env,dev,Date.now()));
  for(const c of [null,'jeremiah_owner_pk=e30.AAAA']){const r=await run(c);assert.ok([401,403,503].includes(r.status));}
  assert.equal(provider+held.length,0,'nobody else spends anything');
  await run(cookie);assert.equal(provider,1,'the owner reaches the teacher');assert.deepEqual(held,[TYPED_HOLD_MICROS],'held on the Live budget, not the pilot one');
  const spent=await run(cookie,{budget:async()=>{throw Object.assign(new Error(),{code:'budget',which:'day'});}});assert.equal(spent.status,429);assert.equal(provider,1);
  assert.equal((await run(cookie,{host:'pilot.jeremiah.app'})).status,403,'the pilot address stays lesson-only');assert.equal(provider,1);
 }finally{globalThis.fetch=realFetch;for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});

await test('only the signed-in owner sees the model name, and never a key',async()=>{
 const cookie=cookieOf(await loginAs(store,env,dev,NOW));
 const look=async(extra,c)=>(await call({env:{...env,...extra},store,method:'GET',action:'status',cookie:c})).body;
 assert.equal((await look({JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'},null)).models,undefined);
 assert.deepEqual((await look({JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'},cookie)).models,{teaching:'gpt-6-luna',setBy:'JEREMIAH_OPENAI_MODEL_FAST'});
 const wrong=await look({JEREMIAH_LIVE_TALK_BRAIN_MODEL:'sk-proj-secret'},cookie);assert.equal(wrong.models.teaching,'not a model name');assert.ok(!JSON.stringify(wrong).includes('secret'));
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
