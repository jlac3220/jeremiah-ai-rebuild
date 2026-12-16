// POST /api/practice/transcribe — isolated prototype (owner approval, #69
// 7290678852; live owner test approved in #70 7291141964, hardened per #69
// 7291142897). Turns ONE spoken Practice answer into raw text.
// Every gate below fails CLOSED: if anything is missing, no paid call is made.
//  - Off unless PRACTICE_TRANSCRIBE_ENABLED=true. Never served on the live
//    pilot host. Only on an access-enforced deployment, and only for the OWNER:
//    owner Basic credentials or an owner-issued `verify` session. Invite and
//    link (participant) sessions are refused.
//  - Body: the raw recording, audio/mp4 only, at most 1 MB. Its duration is
//    read SERVER-SIDE from the MP4 container and must be <= 30 s (+1 s
//    encoder slack); X-Recording-Ms is only a pre-check. A recording whose
//    duration cannot be established is refused.
//  - No verse, reference or expected text is accepted or sent, so the
//    transcript can never be steered toward the KJV wording. Grading runs on
//    the raw transcript, client-side.
//  - Audio is held in memory for this request only, never written to disk,
//    Blob storage or logs. Logs hold bytes, ms, model and status only.
//  - Cost: whisper-1 only (other models need new approval). EVERY provider
//    attempt, retries included, reserves 31 s at the VERIFIED per-minute price
//    (PILOT_MODEL_PRICING_JSON[model].transcriptionUsdPerMinute) against
//    (a) a CUMULATIVE test ledger that never resets: $2 and 300 attempts, and
//    (b) the pilot's paid daily/monthly budget.
//    Separate request caps: 300/day and 60/session. Env can lower, never raise.
import {withPilotService,reserveProviderCall,providerContextActive,redisEval,LIMIT_SCRIPT,session,pilotEnforced,ownerAuthorized} from './pilotSecurity.mjs';
import {pilotHostname} from './pilotCapabilities.mjs';
import {openAIRequest} from './openaiService.mjs';
import {sendJson} from './httpUtils.mjs';
import {mp4DurationMs} from './audioDuration.mjs';

export const TRANSCRIBE_LIMITS=Object.freeze({maxBytes:1_000_000,maxMs:30_000,maxVerifiedMs:31_000,minBytes:1_000});
export const TRANSCRIBE_MODELS=Object.freeze(['whisper-1']);
// Cumulative ceiling for the whole approved owner test (#70 7291141964).
export const TEST_LEDGER=Object.freeze({maxAttempts:300,maxMicros:2_000_000,prefix:'{jeremiah-pilot-v1}:practice-transcribe:ledger:v1:',ttlSeconds:10*365*24*3600});
const TYPES=new Map([['audio/mp4','answer.m4a']]);
// Fixed, general KJV vocabulary only (spelling help for archaic forms). It
// names no verse and no doctrinal claim; a test keeps every practice line out.
export const TRANSCRIBE_VOCABULARY='KJV English: thee, thou, thy, thine, ye, hath, shalt, saith, unto, doth, art, wherefore, begotten.';

export const transcribeEnabled=(env=process.env)=>env.PRACTICE_TRANSCRIBE_ENABLED==='true';
export function transcribeModel(env=process.env){const m=env.PRACTICE_TRANSCRIBE_MODEL||'whisper-1';return TRANSCRIBE_MODELS.includes(m)?m:null;}
const cap=(env,name,fallback,max)=>{const v=env[name];if(v===undefined||v==='')return fallback;const n=Number(v);return Number.isSafeInteger(n)&&n>0?Math.min(n,max):null;};
const fail=(status,code)=>Object.assign(new Error(code),{status,code});

// Conservative reservation in micro-dollars: the full verified cap, rounded up.
export function transcriptionReservation(model,env=process.env){
 let price;try{price=JSON.parse(env.PILOT_MODEL_PRICING_JSON||'{}')[model]?.transcriptionUsdPerMinute;}catch{/* invalid JSON */}
 if(!(Number.isFinite(price)&&price>0&&price<=0.1))throw fail(503,'pricing_not_configured');
 return Math.ceil(Number((price*1e6*TRANSCRIBE_LIMITS.maxVerifiedMs/60000).toFixed(3)));
}

// Owner only: Basic owner credentials, or a `verify` session (issued only after
// owner Basic auth). Requires an enforced deployment and signed sessions.
export function ownerOnly(req,{enforced=pilotEnforced,owner=ownerAuthorized,sessionOf=session}={}){
 if(!enforced())return false;
 return owner(req)||sessionOf(req)?.scope==='verify';
}

// Password-free owner test (#69 7315509101), ONLY on the isolated preview.
// Every input is a server-set env value, never a request header: Vercel sets
// VERCEL_ENV and VERCEL_GIT_COMMIT_REF per deployment, so production (and
// pilot.jeremiah.app) can never match. The opt-in flag must also be set and
// the branch must equal the configured one. Who can reach the preview URL is
// decided by Vercel SSO deployment protection (the owner's Vercel login).
// The Host comparisons below only narrow further; they grant nothing alone.
export function previewNoLogin(req,env=process.env){
 if(env.PRACTICE_TRANSCRIBE_PREVIEW_NO_LOGIN!=='true')return false;
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.PILOT_RELEASE_APPROVED==='true')return false;
 const branch=env.PRACTICE_TRANSCRIBE_PREVIEW_BRANCH;
 if(!branch||env.VERCEL_GIT_COMMIT_REF!==branch)return false;
 if(pilotHostname(req))return false;
 const host=String(req.headers?.host||'').trim().toLowerCase().split(':')[0];
 return host.endsWith('.vercel.app')&&[env.VERCEL_URL,env.VERCEL_BRANCH_URL].some(h=>h&&h.toLowerCase()===host);
}

function mediaType(req){const t=String(req.headers?.['content-type']||'').split(';')[0].trim().toLowerCase();return TYPES.has(t)?t:null;}

export async function readAudioBody(req,maxBytes=TRANSCRIBE_LIMITS.maxBytes){
 const declared=Number(req.headers?.['content-length']);
 if(Number.isFinite(declared)&&declared>maxBytes)throw Object.assign(new Error('too large'),{status:413});
 if(Buffer.isBuffer(req.body))return req.body.length>maxBytes?Promise.reject(Object.assign(new Error('too large'),{status:413})):req.body;
 return new Promise((resolve,reject)=>{
  const chunks=[];let bytes=0,done=false;
  req.on('data',c=>{if(done)return;bytes+=c.length;if(bytes>maxBytes){done=true;chunks.length=0;reject(Object.assign(new Error('too large'),{status:413}));req.destroy?.();return;}chunks.push(c);});
  req.on('end',()=>{if(!done){done=true;resolve(Buffer.concat(chunks));}});
  req.on('error',e=>{if(!done){done=true;reject(e);}});
 });
}

// Request caps, checked atomically before any provider call.
async function reservePracticeCaps(env,sessionId,evalFn){
 const daily=cap(env,'PRACTICE_TRANSCRIBE_MAX_DAILY',300,300),perSession=cap(env,'PRACTICE_TRANSCRIBE_MAX_PER_SESSION',60,60);
 if(!daily||!perSession)throw fail(503,'caps_misconfigured');
 const day=new Date().toISOString().slice(0,10),prefix='{jeremiah-pilot-v1}:practice-transcribe:';
 const rejected=await evalFn(LIMIT_SCRIPT,[prefix+'day:'+day,prefix+'session:'+sessionId],[daily,172800,1,perSession,86400,1]);
 if(rejected)throw fail(429,'cap');
}
// Cumulative ledger, charged once per PROVIDER ATTEMPT (so retries count).
export async function reserveLedger(env,costMicros,evalFn){
 const attempts=cap(env,'PRACTICE_TRANSCRIBE_TEST_MAX_ATTEMPTS',TEST_LEDGER.maxAttempts,TEST_LEDGER.maxAttempts);
 const cents=cap(env,'PRACTICE_TRANSCRIBE_TEST_BUDGET_CENTS',TEST_LEDGER.maxMicros/10000,TEST_LEDGER.maxMicros/10000);
 if(!attempts||!cents)throw fail(503,'ledger_misconfigured');
 const rejected=await evalFn(LIMIT_SCRIPT,[TEST_LEDGER.prefix+'attempts',TEST_LEDGER.prefix+'micros'],[attempts,TEST_LEDGER.ttlSeconds,1,cents*10000,TEST_LEDGER.ttlSeconds,costMicros]);
 if(rejected)throw fail(429,'test_ceiling');
}

// Safe, fixed reason codes only: never provider bodies, keys, audio or words.
export function providerReason(e){
 if(e?.code==='test_ceiling'||e?.code==='cap')return e.code;
 if(e?.status===429)return 'budget_limit';
 // openAIRequest's fixed categories: authentication, permission, model_unavailable,
 // quota_or_rate_limit, provider_unavailable, request_rejected, network_or_timeout.
 if(e?.name==='OpenAIServiceError'&&/^[a-z_]{1,40}$/.test(String(e.code)))return 'provider_'+e.code;
 if(String(e?.message)==='Usage storage unavailable')return 'usage_storage';
 return 'failed';
}
const log=(fields)=>console.info(JSON.stringify({event:'practice_transcribe',...fields}));

export function createTranscribeHandler({env=process.env,fetcher=fetch,evalFn=redisEval,reserve=reserveProviderCall,request=openAIRequest,isOwner=req=>ownerOnly(req)||previewNoLogin(req,env),hasBudgetContext=providerContextActive,sessionOf=session}={}){
 // Free readiness check (GET): no audio, no provider call. Reaching here
 // means the shared gate's Redis reservation already succeeded.
 async function diagnose(req,res){
  if(!isOwner(req)){sendJson(res,403,{ready:false,reason:'not_owner'});return;}
  const model=transcribeModel(env);let pricing=true;try{transcriptionReservation(model||'whisper-1',env);}catch{pricing=false;}
  const checks={enabled:transcribeEnabled(env),model:Boolean(model),apiKey:Boolean(env.OPENAI_API_KEY),pricing,budgetContext:hasBudgetContext(),redis:true};
  let ledger=null;
  try{const v=await evalFn("return {redis.call('GET',KEYS[1]) or '0',redis.call('GET',KEYS[2]) or '0'}",[TEST_LEDGER.prefix+'attempts',TEST_LEDGER.prefix+'micros'],[]);if(Array.isArray(v)&&v.length===2)ledger={attempts:Number(v[0]),usd:Number(v[1])/1e6,maxAttempts:TEST_LEDGER.maxAttempts,maxUsd:TEST_LEDGER.maxMicros/1e6};else checks.redis=false;}
  catch(e){checks.redis=false;checks.redisReason=/^redis_[a-z0-9_]{1,30}$/.test(e?.code||'')?e.code:'usage_storage';}
  const ready=Object.entries(checks).every(([k,v])=>k==='redisReason'||v===true);
  log({stage:'diagnose',status:200,ready});
  sendJson(res,200,{ready,checks,ledger,previewNoLogin:previewNoLogin(req,env)});
 }
 return async function handle(req,res){
  if(pilotHostname(req)){sendJson(res,404,{error:'Not found.'});return;}
  if(req.method==='GET'){await diagnose(req,res);return;}
  if(req.method!=='POST'){sendJson(res,405,{error:'Method not allowed',reason:'method'});return;}
  if(!transcribeEnabled(env)){sendJson(res,503,{error:'Voice transcription is off.',reason:'disabled',fallback:'tap'});return;}
  if(!isOwner(req)){sendJson(res,403,{error:'Voice transcription is limited to the owner test.',reason:'not_owner',fallback:'tap'});return;}
  const model=transcribeModel(env);
  {const missing=!model?'model':!env.OPENAI_API_KEY?'api_key':!hasBudgetContext()?'budget_context':'';if(missing){sendJson(res,503,{error:'Voice transcription is not configured.',reason:'missing_'+missing,fallback:'tap'});return;}}
  const type=mediaType(req),claimed=Number(req.headers?.['x-recording-ms']);
  if(!type){sendJson(res,415,{error:'Unsupported recording type.',reason:'type',fallback:'tap'});return;}
  if(!Number.isFinite(claimed)||claimed<=0||claimed>TRANSCRIBE_LIMITS.maxMs){sendJson(res,413,{error:'Recording is too long.',reason:'claimed_ms'});return;}
  let audio;
  try{audio=await readAudioBody(req);}catch(e){sendJson(res,e.status===413?413:400,{error:e.status===413?'Recording is too large.':'Could not read the recording.',reason:e.status===413?'too_large':'body_read'});return;}
  if(audio.length<TRANSCRIBE_LIMITS.minBytes){sendJson(res,400,{error:'Recording is empty.',reason:'empty'});return;}
  const ms=mp4DurationMs(audio);
  if(!ms){log({status:422,bytes:audio.length,model,category:'duration_unverified'});sendJson(res,422,{error:'Could not verify the recording length.',reason:'duration_unverified',fallback:'tap'});return;}
  if(ms>TRANSCRIBE_LIMITS.maxVerifiedMs){log({status:413,bytes:audio.length,ms,model,category:'too_long'});sendJson(res,413,{error:'Recording is too long.',reason:'too_long'});return;}
  let cost;
  try{cost=transcriptionReservation(model,env);await reservePracticeCaps(env,sessionOf(req)?.id||'owner',evalFn);}
  catch(e){const reason=e.code==='pricing_not_configured'||e.code==='caps_misconfigured'||e.code==='cap'||/^redis_[a-z0-9_]{1,30}$/.test(e.code||'')?e.code:'usage_storage';log({status:e.status===429?429:503,bytes:audio.length,ms,model,category:reason});sendJson(res,e.status===429?429:503,{error:e.status===429?'Voice transcription limit reached. Tap Answer or type.':'Voice transcription is not configured.',reason,fallback:'tap'});return;}
  const form=new FormData();
  form.append('model',model);
  form.append('language','en');
  form.append('response_format','json');
  form.append('prompt',TRANSCRIBE_VOCABULARY);
  form.append('file',new Blob([audio],{type}),TYPES.get(type));
  // Runs before EACH provider attempt: cumulative ledger first, then the pilot budget.
  const reserveAttempt=async()=>{await reserveLedger(env,cost,evalFn);await reserve({costMicros:cost});};
  try{
   const response=await request('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY},body:form},{service:'practice-transcribe',fetcher,reserve:reserveAttempt});
   const data=await response.json();
   const text=typeof data?.text==='string'?data.text.replace(/\s+/g,' ').trim().slice(0,2000):'';
   log({status:200,bytes:audio.length,ms,model});
   sendJson(res,200,{text});
  }catch(e){
   const reason=providerReason(e);
   log({status:e?.status===429?429:503,bytes:audio.length,ms,model,category:reason});
   sendJson(res,e?.status===429?429:503,{error:e?.status===429?'Voice transcription limit reached. Tap Answer or type.':'Voice transcription is temporarily unavailable. Tap Answer or type.',reason,fallback:'tap'});
  }finally{audio=null;}
 };
}

const handler=createTranscribeHandler();
export async function handlePracticeTranscribe(req,res){
 if(pilotHostname(req)){sendJson(res,404,{error:'Not found.'});return;}
 let reached=false,gate='';
 await withPilotService(req,res,'transcribe',()=>{reached=true;return handler(req,res);},{exposeReason:true,onReason:c=>{gate=c;},trustedOwner:r=>previewNoLogin(r)});
 // Every outcome is logged, including refusals by the shared pilot gate
 // (401 no owner session, 503 closed/storage), which the handler never sees.
 if(!reached||res.statusCode!==200)log({stage:reached?'handler':'pilot_gate',status:res.statusCode,...(gate?{reason:gate}:{})});
}
