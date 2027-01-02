import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
import {readJsonBody,sendJson} from './httpUtils.mjs';
const context=new AsyncLocalStorage();
const COOKIE='jeremiah_pilot_session';
export const pilotEnforced=()=>process.env.VERCEL==='1'||process.env.PILOT_ACCESS_ENFORCED==='true';
const equal=(a,b)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
export function ownerAuthorized(req){
 const secret=process.env.PILOT_OWNER_PASSWORD,user=process.env.PILOT_OWNER_USERNAME||'owner';
 if(!secret||secret.length<32)return false;
 const auth=req.headers?.authorization||'';if(typeof auth!=='string'||!auth.startsWith('Basic '))return false;
 const decoded=Buffer.from(auth.slice(6),'base64').toString(),i=decoded.indexOf(':');
 return i>0&&equal(decoded.slice(0,i),user)&&equal(decoded.slice(i+1),secret);
}
export function requireOwner(req,res){if(ownerAuthorized(req))return true;res.setHeader('WWW-Authenticate','Basic realm="Jeremiah private pilot report", charset="UTF-8"');sendJson(res,401,{error:'Owner authentication required.'});return false;}
const signingReady=()=>Boolean(process.env.PILOT_SESSION_SECRET?.length>=32);
// Link-only access is scoped to the dedicated pilot hostname and requires an explicit release switch.
const linkMode=(req)=>process.env.PILOT_ACCESS_MODE==='link'&&process.env.PILOT_RELEASE_APPROVED==='true'&&String(req.headers?.host||'').split(':')[0].toLowerCase()==='pilot.jeremiah.app';
const mode=(req)=>linkMode(req)?'link':process.env.PILOT_ACCESS_MODE==='verify'?'verify':process.env.PILOT_ACCESS_MODE==='invite'&&process.env.PILOT_RELEASE_APPROVED==='true'?'invite':'closed';
const authorized=(req,m,s)=>m!=='closed'&&(m==='link'?s?.scope==='link':ownerAuthorized(req)||(m==='verify'?s?.scope==='verify':s?.scope==='invite'));
function signature(value){return createHmac('sha256',process.env.PILOT_SESSION_SECRET).update(value).digest('base64url');}
export function session(req){
 if(!signingReady())return null;
 const raw=(req.headers?.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
 const [value,sig]=raw.split('.');if(!value||!sig||!equal(sig,signature(value)))return null;
 try{const s=JSON.parse(Buffer.from(value,'base64url'));return s.exp>Date.now()&&/^[a-f0-9-]{36}$/.test(s.id)&&['verify','invite','link'].includes(s.scope)?s:null;}catch{return null;}
}
export function issueSession(res,scope){
 if(!signingReady())throw new Error('Session signing unavailable');
 const maxAge=scope==='verify'?7*24*3600:scope==='link'?24*3600:3600;
 const value=Buffer.from(JSON.stringify({id:randomUUID(),scope,...(scope==='invite'?{capability:'og1-evaluation'}:{}),exp:Date.now()+maxAge*1000})).toString('base64url');
 res.setHeader('Set-Cookie',`${COOKIE}=${value}.${signature(value)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`);
}
export async function redisEval(script,keys,args){
 const url=process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;
 // Each failure carries a fixed, secret-free code for gate diagnostics.
 const fail=code=>Object.assign(new Error('Usage storage unavailable'),{code});
 if(!url||!token)throw fail('redis_config');if(!url.startsWith('https://'))throw fail('redis_url_not_https');
 let response;try{response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(['EVAL',script,String(keys.length),...keys,...args.map(String)]),signal:AbortSignal.timeout(4000)});}
 catch(error){throw fail(error?.name==='TimeoutError'||error?.name==='AbortError'?'redis_timeout':'redis_network');}
 if(!response.ok)throw fail('redis_http_'+(Number.isInteger(response.status)?response.status:'error'));
 let data;try{data=await response.json();}catch{throw fail('redis_response');}if(data?.error)throw fail('redis_error');return data.result;
}
// Check all counters before incrementing any. One atomic operation across cold
// starts, processes and functions. Counts only; no prompts, answers or raw IPs.
export const LIMIT_SCRIPT=`local n=#KEYS
for i=1,n do if tonumber(redis.call('GET',KEYS[i]) or '0')+tonumber(ARGV[(i-1)*3+3])>tonumber(ARGV[(i-1)*3+1]) then return i end end
for i=1,n do local v=redis.call('INCRBY',KEYS[i],ARGV[(i-1)*3+3]);if v==tonumber(ARGV[(i-1)*3+3]) then redis.call('EXPIRE',KEYS[i],ARGV[(i-1)*3+2]) end end
return 0`;
const positive=(name,fallback,max)=>{const value=process.env[name];if(value===undefined||value==='')return fallback;const n=Number(value);if(!Number.isSafeInteger(n)||n<=0)throw Object.assign(new Error('Usage limits are not configured correctly'),{code:'limits_config'});return Math.min(n,max);};
function identity(req,secret=process.env.PILOT_SESSION_SECRET){
 const address=process.env.VERCEL==='1'?req.headers?.['x-vercel-forwarded-for']:req.socket?.remoteAddress;
 return createHmac('sha256',secret).update(new Date().toISOString().slice(0,10)+':'+(address||'unknown')).digest('hex');
}
async function reserveLimits(service,req,s,paid=false,cost=0,secret){
 const now=Date.now(),day=new Date(now).toISOString().slice(0,10),month=day.slice(0,7),prefix='{jeremiah-pilot-v1}:';
 const keys=paid?[prefix+'paid:day:'+day,prefix+'paid:month:'+month]:[prefix+service+':ip:'+identity(req,secret||process.env.PILOT_SESSION_SECRET)+':'+Math.floor(now/600000),prefix+service+':session:'+s.id+':'+Math.floor(now/3600000)];
 const args=paid?[positive('PILOT_MAX_DAILY_PROVIDER_CALLS',100,500),172800,1,positive('PILOT_MAX_MONTHLY_PROVIDER_CALLS',1000,5000),2_764_800,1]:[service==='access'?5:service==='extract'?200:service==='transcribe'||service==='sermon'?60:30,660,1,service==='extract'?600:service==='narration'?80:service==='transcribe'||service==='sermon'?60:service==='feedback'?10:30,3660,1];
 if(!paid){keys.push(prefix+service+':requests:day:'+day,prefix+service+':requests:month:'+month);args.push(positive('PILOT_MAX_DAILY_SERVICE_REQUESTS',1000,5000),172800,1,positive('PILOT_MAX_MONTHLY_SERVICE_REQUESTS',10000,50000),2_764_800,1);}
 if(paid){keys.push(prefix+'spend:day:'+day,prefix+'spend:month:'+month);args.push(positive('PILOT_DAILY_BUDGET_CENTS',300,1000)*10000,172800,cost,positive('PILOT_MONTHLY_BUDGET_CENTS',1000,1000)*10000,2_764_800,cost);}
 const rejected=await redisEval(LIMIT_SCRIPT,keys,args);if(rejected)throw Object.assign(new Error('Usage limit reached. Please try again later.'),{status:429,code:'gate_limit'});
}
export function providerReservation(body){
 let request,prices;try{request=JSON.parse(body);prices=JSON.parse(process.env.PILOT_MODEL_PRICING_JSON||'{}')[request.model];}catch{}
 // Explicitly verified prices only: never silently guess the cost of a model
 // alias. Reserve a conservative upper bound; failed calls are not refunded.
 if(request?.response_format==='mp3'){
  if(!(Number.isFinite(prices?.maxAuthoredClipUsd)&&prices.maxAuthoredClipUsd>0&&prices.maxAuthoredClipUsd<=1))throw Object.assign(new Error('Verified speech pricing is required.'),{code:'pricing_not_configured',status:503});
  return Math.ceil(prices.maxAuthoredClipUsd*1e6);
 }
 if(!(Number.isFinite(prices?.inputUsdPerMillion)&&Number.isFinite(prices?.outputUsdPerMillion)&&prices.inputUsdPerMillion>0&&prices.outputUsdPerMillion>0&&request?.max_output_tokens>0))throw Object.assign(new Error('Verified model pricing is required.'),{code:'pricing_not_configured',status:503});
 const upperInputTokens=Buffer.byteLength(body,'utf8')+2048;
 return Math.ceil(upperInputTokens*prices.inputUsdPerMillion+request.max_output_tokens*prices.outputUsdPerMillion);
}
// True only inside withPilotService on an enforced deployment, i.e. when paid
// calls are actually charged against the pilot budget.
export const providerContextActive=()=>Boolean(context.getStore());
export function remainingProviderTime(){return Math.max(0,Math.min(20_000,(context.getStore()?.deadline||Date.now()+20_000)-Date.now()));}
// costMicros: a caller that prices its own request (audio transcription is
// billed per minute, not per JSON token) passes a verified upper bound.
export async function reserveProviderCall({body,costMicros}={}){const current=context.getStore();if(typeof current?.reserve==='function'){await current.reserve({body,costMicros});return;}if(current)await reserveLimits(current.service,current.req,current.s,true,Number.isSafeInteger(costMicros)&&costMicros>0?costMicros:providerReservation(body),current.secret);}
// Fixed, secret-free code naming why the shared gate is closed. Values and
// lengths of secrets are never reported, only presence/threshold.
export function gateClosedReason(req){
 const secret=process.env.PILOT_SESSION_SECRET;
 if(!secret)return 'signing_missing';if(secret.length<32)return 'signing_short';
 if(mode(req)!=='closed')return '';
 const m=process.env.PILOT_ACCESS_MODE;
 return !m?'mode_unset':m==='invite'||m==='link'?'mode_not_released':'mode_invalid';
}
// opts.onReason(code) receives a fixed gate code for server logs; with
// opts.exposeReason the code is also added to the refusal body. Only the
// transcribe route (404 on the pilot host) uses these; every other pilot
// service's responses are unchanged.
// opts.trustedOwner: a server-side predicate (env only, never request data)
// that stands in for the owner session. Only the transcribe route passes it,
// for the password-free isolated preview test; the closed/signing and Redis
// limit gates still apply unchanged.
// opts.verifiedOwner: {secret, reserve?} passed ONLY by the live-voice and ask
// routes (reserve: charge the Live budget instead of the pilot's) after each
// verified the owner's passkey session server-side (ownerPasskey.mjs) on the
// opted-in preview. It stands in for the pilot mode/session (the preview has
// no pilot password or PILOT_SESSION_SECRET) and supplies the server-generated
// secret for usage hashing. Same-origin checks, the Redis service limits and
// the paid-budget context apply unchanged. An invited person (members.mjs), checked
// by the same two routes, comes the same way with their own id, so each person has
// their own hourly count.
export async function withPilotService(req,res,service,work,{onReason,exposeReason=false,trustedOwner,verifiedOwner}={}){
 let code='';const note=c=>{code=c;try{onReason?.(c);}catch{}};
 const refuse=(status,body)=>sendJson(res,status,exposeReason&&code?{...body,reason:code}:body);
 const {og1Only,pilotHostname}=await import('./pilotCapabilities.mjs');
 const passkeyOwner=typeof verifiedOwner?.secret==='string'&&verifiedOwner.secret.length>=32;
 // The lesson-only lock is for pilot learners. It does not apply to the owner's
 // passkey, except on the pilot's own address, where it always does.
 if(og1Only(req)&&(!passkeyOwner||pilotHostname(req))&&['ask','visuals'].includes(service)){sendJson(res,403,{error:'This evaluation provides OG.1 and its survey only.'});return;}
 if(!pilotEnforced())return work();
 if(req.headers?.['sec-fetch-site']==='cross-site'){sendJson(res,403,{error:'Same-origin access required.'});return;}
 const origin=req.headers?.origin;if(origin){try{if(new URL(origin).host!==req.headers.host){sendJson(res,403,{error:'Same-origin access required.'});return;}}catch{sendJson(res,403,{error:'Same-origin access required.'});return;}}
 if(passkeyOwner){
  const current={id:/^[0-9a-f-]{36}$/.test(verifiedOwner.id||'')?verifiedOwner.id:'00000000-0000-0000-0000-0000000000ae',scope:'verify'};let reserved=false;
  try{await reserveLimits(service,req,current,false,0,verifiedOwner.secret);reserved=true;return await context.run({service,req,s:current,secret:verifiedOwner.secret,reserve:verifiedOwner.reserve,deadline:Date.now()+45_000},work);}
  catch(error){note(!reserved&&/^[a-z0-9_]{1,40}$/.test(error?.code||'')?error.code:reserved?'service_exception':'gate_error');res.setHeader('Retry-After',error.status===429?'600':'60');refuse(error.status===429?429:503,{error:error.status===429?error.message:'Pilot services are temporarily unavailable. Please retry shortly.'});return;}
 }
 const m=mode(req),s=session(req);
 if(!signingReady()||m==='closed'){note(gateClosedReason(req)||'closed');refuse(503,{error:'The pilot is closed while services are verified.'});return;}
 const preview=!authorized(req,m,s)&&m==='verify'&&Boolean(trustedOwner?.(req));
 const allowed=authorized(req,m,s)||preview;
 if(!allowed){note(s?'session_scope':'no_session');refuse(401,{error:'An active private pilot invitation is required.'});return;}
 const current=preview?{id:'00000000-0000-0000-0000-00000000beef',scope:'verify'}:s||{id:'00000000-0000-0000-0000-000000000000',scope:'verify'};
 let reserved=false;
 try{await reserveLimits(service,req,current);reserved=true;return await context.run({service,req,s:current,deadline:Date.now()+45_000},work);}
 catch(error){note(!reserved&&/^[a-z0-9_]{1,40}$/.test(error?.code||'')?error.code:reserved?'service_exception':'gate_error');res.setHeader('Retry-After',error.status===429?'600':'60');refuse(error.status===429?429:503,{error:error.status===429?error.message:'Pilot services are temporarily unavailable. Please retry shortly.'});}
}
export async function handlePilotAccess(req,res){
 if(req.method==='GET'){
  const m=mode(req);
  // The pilot-only link issues a signed, anonymous, short-lived browser session.
  // No admin credentials or invite code are exposed to participants.
  let s=session(req);
  if(pilotEnforced()&&m==='link'&&signingReady()&&s?.scope!=='link'){
    issueSession(res,'link');
    s=session({headers:{cookie:res.getHeader('Set-Cookie')}});
  }
  sendJson(res,200,{mode:pilotEnforced()?m:'local',authenticated:!pilotEnforced()||(signingReady()&&Boolean(authorized(req,m,s))),version:process.env.VERCEL_GIT_COMMIT_SHA?.slice(0,8)||'development'});
  return;
 }
 if(req.method!=='POST'){sendJson(res,405,{error:'Method not allowed'});return;}
 const origin=req.headers?.origin;if(req.headers?.['sec-fetch-site']==='cross-site'||(origin&&origin!=='https://'+req.headers?.host&&origin!=='http://'+req.headers?.host)){sendJson(res,403,{error:'Same-origin access required.'});return;}
 if(!signingReady()||mode(req)==='closed'){sendJson(res,503,{error:'The pilot is not open. Please wait for your invitation.'});return;}
 try{
  const body=await readJsonBody(req,2000);await reserveLimits('access',req,{id:'access:'+identity(req)});
  if(mode(req)==='link'){issueSession(res,'link');}
  else if(mode(req)==='verify'){if(!ownerAuthorized(req)){sendJson(res,401,{error:'Private verification access required.'});return;}issueSession(res,'verify');}
  else{const code=process.env.PILOT_INVITE_CODE;if(!code||code.length<24||body.adultConsent!==true||typeof body.code!=='string'||!equal(body.code,code)){sendJson(res,401,{error:'Check your invitation and adult consent.'});return;}issueSession(res,'invite');}
  sendJson(res,200,{accepted:true});
 }catch(error){sendJson(res,error.status===429?429:503,{error:'Access is temporarily unavailable. Please retry later.'});}
}

export async function usageSnapshot(){
 const day=new Date().toISOString().slice(0,10),prefix='{jeremiah-pilot-v1}:',month=day.slice(0,7);
 const values=await redisEval("return {redis.call('GET',KEYS[1]) or '0',redis.call('GET',KEYS[2]) or '0',redis.call('GET',KEYS[3]) or '0',redis.call('GET',KEYS[4]) or '0'}",[prefix+'paid:day:'+day,prefix+'paid:month:'+month,prefix+'spend:day:'+day,prefix+'spend:month:'+month],[]);
 if(!Array.isArray(values)||values.length!==4||values.some(value=>!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))))throw new Error('Usage accounting unavailable');
 return {dayCalls:Number(values[0]),monthCalls:Number(values[1]),dayReservedUsd:Number(values[2])/1e6,monthReservedUsd:Number(values[3])/1e6,monthlyBudgetUsd:positive('PILOT_MONTHLY_BUDGET_CENTS',1000,1000)/100};
}
