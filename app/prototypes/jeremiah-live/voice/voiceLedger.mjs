// Voice-preview cost control (assignment #81 7383683310).
// Every paid provider ATTEMPT (retries included) reserves a conservative,
// verified upper bound BEFORE it is sent, against:
//  (a) a cumulative trial ledger for the whole owner preview that never
//      resets: owner-set cents and attempt caps, hard-capped in code;
//  (b) the pilot's existing paid daily/monthly budget (reserveProviderCall).
// Prices come only from PILOT_MODEL_PRICING_JSON (the existing verified
// pricing record). A missing or implausible price refuses the call.
// Failed calls are not refunded: the ledger over-counts, never under-counts.
import {LIMIT_SCRIPT} from '../../../server/pilotSecurity.mjs';
import {SHARED_CAP_CENTS,approvalLive,ttsReservationMicros} from './paidApproval.mjs';

// Hard ceilings in code. The environment can lower these, never raise them.
export const VOICE_LEDGER=Object.freeze({
 // ONE cumulative $3 cap for the preview AND the real-provider benchmark
 // (owner, #81 7384207221). Both reserve against these same keys.
 maxCentsCeiling:SHARED_CAP_CENTS,
 maxAttemptsCeiling:1500,   // provider attempts across all stages
 prefix:'{jeremiah-pilot-v1}:live-voice:ledger:v1:',
 ttlSeconds:10*365*24*3600,
});
// Per-turn worst case bounds used for reservations.
export const VOICE_BOUNDS=Object.freeze({
 maxRecordingMs:15_000, maxVerifiedRecordingMs:16_000,
 // Match typed Ask's provider budget. This includes any reasoning tokens;
 // the approved spoken answer length is enforced separately.
 teacherMaxOutputTokens:700,
 ttsMaxChars:900,
});
const fail=(status,code)=>Object.assign(new Error(code),{status,code});
export function parsePricing(env){try{return JSON.parse(env.PILOT_MODEL_PRICING_JSON||'{}');}catch{return {};}}

// Micro-dollar reservation for one attempt of a stage. `pricing` is the
// APPROVED pricing record (paidApproval.pricing); `env` is accepted only for
// the configuration readiness check and older callers.
export function stageReservation(stage,{model,body,env,pricing,recordingBoundMs=VOICE_BOUNDS.maxVerifiedRecordingMs}){
 const p=(pricing||parsePricing(env))[model];
 const ok=(v,max)=>Number.isFinite(v)&&v>0&&v<=max;
 if(stage==='transcribe'){
  if(!ok(p?.transcriptionUsdPerMinute,0.1))throw fail(503,'pricing_not_configured');
  return Math.ceil(p.transcriptionUsdPerMinute*1e6*recordingBoundMs/60000);
 }
 if(stage==='tts'){
  // Exact pre-call ceiling from the EXACT request body (#81 7414709458): the
  // text sent is the text priced. Only character-billed speech models have
  // one; a model billed by audio output is refused here, before any charge
  // ('tts_cost_bound_unenforceable'), whatever per-clip figure is configured.
  let req=null;try{req=JSON.parse(String(body||''));}catch{req=null;}
  if(!req||req.model!==model)throw fail(503,'tts_body_unpriceable');
  return ttsReservationMicros({pricing:pricing||parsePricing(env),model,text:req.input,maxChars:VOICE_BOUNDS.ttsMaxChars});
 }
 if(stage==='teacher'){
  if(!ok(p?.inputUsdPerMillion,100)||!ok(p?.outputUsdPerMillion,400))throw fail(503,'pricing_not_configured');
  const upperInputTokens=Buffer.byteLength(String(body||''),'utf8')+2048;
  return Math.ceil(upperInputTokens*p.inputUsdPerMillion+VOICE_BOUNDS.teacherMaxOutputTokens*p.outputUsdPerMillion);
 }
 if(stage==='moderation'){
  // The moderation endpoint is documented as free of charge. It still counts
  // as an attempt; a positive verified price, if configured, is reserved.
  return Number.isFinite(p?.moderationUsdPerCall)&&p.moderationUsdPerCall>0?Math.ceil(p.moderationUsdPerCall*1e6):0;
 }
 throw fail(503,'unknown_stage');
}

export function ledgerCaps(env){
 const read=(name,max)=>{const n=Number(env[name]);return Number.isSafeInteger(n)&&n>0?Math.min(n,max):null;};
 return {cents:read('JEREMIAH_LIVE_VOICE_BUDGET_CENTS',VOICE_LEDGER.maxCentsCeiling),attempts:read('JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS',VOICE_LEDGER.maxAttemptsCeiling)};
}

// Returns reserve(stage,{model,body}) for openAIRequest's per-attempt hook.
// openAIRequest calls it before EVERY attempt, retries included, so each
// check below runs immediately before each provider attempt:
//  - the committed approval is still unexpired (Codex #99 finding 3);
//  - the model about to be called is the model the approval names for that
//    stage, and its price is the APPROVED positive price (Codex #99 finding 4);
//  - the shared cumulative ledger and the pilot paid budget admit it.
const STAGE_KEY=Object.freeze({transcribe:'transcribe',moderation:'moderation',tts:'tts',teacher:'teacher'});
//  - AFTER every awaited step (both reservations and the optional preSend
//    gate, e.g. the durable voice-rejection read), expiry is checked AGAIN,
//    synchronously, so nothing asynchronous runs between that last check and
//    the provider send in openAIRequest (Codex #104 7387216202 finding 1).
//  - TTS (Codex #105 7388161206 findings 2 and 4): the shared-ledger charge
//    is made by `speechReserve` (durableState.reserveSpeech, injected by the
//    route), which in ONE atomic step refuses a rejected or locked voice
//    BEFORE charging, then charges and takes the per-voice synthesis lock.
//    A TTS reservation without a speech nonce or without speechReserve fails
//    closed.
//  - `reserve.beforeSend` is the synchronous expiry check openAIRequest runs
//    immediately before EVERY fetcher call (Codex #105 finding 1).
export function createVoiceLedger({env,evalFn,pilotReserve=async()=>{},approval,now=()=>Date.now(),preSend=null,speechReserve=null,recordingBoundMs}){
 const beforeSend=()=>{if(!approvalLive(approval,now()))throw fail(503,'approval_expired');};
 return Object.assign(async function reserve(stage,{model,body,speech}={}){
  if(!approvalLive(approval,now()))throw fail(503,'approval_expired');
  const key=STAGE_KEY[stage];
  if(!key||typeof model!=='string'||approval.models?.[key]!==model)throw fail(503,'model_not_approved');
  const caps=ledgerCaps(env);
  if(!caps.cents||!caps.attempts)throw fail(503,'ledger_misconfigured');
  const micros=stageReservation(stage,{model,body,recordingBoundMs,pricing:approval.pricing||{}});
  if(stage==='tts'){
   if(typeof speechReserve!=='function'||!speech?.nonce||!speech?.voice)throw fail(503,'speech_lock_missing');
   await speechReserve({voice:speech.voice,nonce:speech.nonce,attemptCap:caps.attempts,microsCap:caps.cents*10000,micros,now:now()});
   speech.onLocked?.();
  }else{
   const rejected=await evalFn(LIMIT_SCRIPT,[VOICE_LEDGER.prefix+'attempts',VOICE_LEDGER.prefix+'micros'],[caps.attempts,VOICE_LEDGER.ttlSeconds,1,caps.cents*10000,VOICE_LEDGER.ttlSeconds,micros]);
   if(rejected)throw fail(429,'trial_ceiling');
  }
  // Shared pilot paid budget (counts and spend), only when it charges.
  if(micros>0)await pilotReserve({costMicros:micros});
  if(preSend)await preSend(stage);
  // Final synchronous gate: the approval may have expired during any await above.
  if(!approvalLive(approval,now()))throw fail(503,'approval_expired');
 },{beforeSend});
}
export async function ledgerSnapshot(evalFn){
 const v=await evalFn("return {redis.call('GET',KEYS[1]) or '0',redis.call('GET',KEYS[2]) or '0'}",[VOICE_LEDGER.prefix+'attempts',VOICE_LEDGER.prefix+'micros'],[]);
 return Array.isArray(v)&&v.length===2?{attempts:Number(v[0]),usd:Number(v[1])/1e6}:null;
}
// The owner-run latency benchmark reserves on these SAME counters through
// latency/realHarness.mjs createLedger (durable, approval-bound).
