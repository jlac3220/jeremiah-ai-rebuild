// Durable, atomic shared state for the voice preview and the paid benchmark
// (consolidated correction #81 7386177674; Codex #97 7385937288 and #99
// 7386152850). Every script runs as ONE Redis EVAL, so it is atomic across
// serverless instances, restarts and concurrent requests. Keys live under the
// same `{jeremiah-pilot-v1}:live-voice:` hash tag as the shared $3 ledger.
// Nothing here stores audio, transcripts, answers or keys.
import {randomUUID} from 'node:crypto';
import {VOICE_LEDGER} from './voiceLedger.mjs';

export const DURABLE_KEYS=Object.freeze({
 session:sid=>VOICE_LEDGER.prefix+'session:'+sid,
 voiceRejected:voice=>VOICE_LEDGER.prefix+'voice-rejected:'+voice,
 speechLock:voice=>VOICE_LEDGER.prefix+'speech-lock:'+voice,
 benchTurns:approvalId=>VOICE_LEDGER.prefix+'bench:turns:'+approvalId,
 attempts:VOICE_LEDGER.prefix+'attempts',
 micros:VOICE_LEDGER.prefix+'micros',
});

// Session progression (Codex #99 finding 1). The stored value is the last
// turn the session CLAIMED. A request may only proceed if its signed token's
// lastDecided equals the stored value; it then claims its turn atomically.
// An older token (rolled back) or a second concurrent request from the same
// token (a fork) finds a different stored value and is refused.
export const SESSION_OPEN="if redis.call('SET',KEYS[1],'0','EX',ARGV[1],'NX') then return 1 end return 0";
// ARGV: expected lastDecided, new turnId, ttl. Returns 1 claimed, 0 stale/fork, -1 unknown session.
export const SESSION_CLAIM="local v=redis.call('GET',KEYS[1]) if not v then return -1 end if tonumber(v)~=tonumber(ARGV[1]) then return 0 end redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]) return 1";
// Undo a claim ONLY when nothing was decided (the transcription stage
// failed): ARGV claimed turnId, previous lastDecided, ttl. Compare-and-set.
export const SESSION_RELEASE="local v=redis.call('GET',KEYS[1]) if v and tonumber(v)==tonumber(ARGV[1]) then redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]) return 1 end return 0";
// Voice-rejection marker (Codex #99 finding 2): read before readiness and
// before EVERY TTS attempt, on every instance.
export const MARKER_GET="return redis.call('GET',KEYS[1])";
export const MARKER_SET="redis.call('SET',KEYS[1],ARGV[1],'EX',ARGV[2]) return 1";
// Benchmark turns per approval identity (Codex #97 finding 2): durable, so a
// replayed approval, a restart or a concurrent run cannot reset the count.
// ARGV: cap, ttl. Returns the new count, or 0 when the cap is reached.
export const BENCH_TURN="local n=tonumber(redis.call('GET',KEYS[1]) or '0') if n+1>tonumber(ARGV[1]) then return 0 end redis.call('SET',KEYS[1],tostring(n+1),'EX',ARGV[2]) return n+1";
// Reconciliation (Codex #97 finding 4): when provider-reported usage
// exceeds what was reserved, the excess is recorded UNCONDITIONALLY (the
// money is already spent), so the ledger never under-counts. ARGV: micros.
export const LEDGER_ADD="return redis.call('INCRBY',KEYS[1],ARGV[1])";

const fail=(status,code)=>Object.assign(new Error(code),{status,code});
const SESSION_TTL_SECONDS=2*60*60; // longer than the 30-minute token life

export function createSessionProgress({evalFn,ttlSeconds=SESSION_TTL_SECONDS}){
 const run=async(script,keys,args)=>{try{return await evalFn(script,keys,args);}catch{throw fail(503,'redis_session_unavailable');}};
 return Object.freeze({
  async open(sessionId){if(Number(await run(SESSION_OPEN,[DURABLE_KEYS.session(sessionId)],[ttlSeconds]))!==1)throw fail(503,'redis_session_collision');},
  // 'claimed' | 'stale' | 'unknown'
  async claim(sessionId,{lastDecided,turnId}){
   const r=Number(await run(SESSION_CLAIM,[DURABLE_KEYS.session(sessionId)],[lastDecided,turnId,ttlSeconds]));
   return r===1?'claimed':r===-1?'unknown':'stale';
  },
  async release(sessionId,{turnId,lastDecided}){try{await evalFn(SESSION_RELEASE,[DURABLE_KEYS.session(sessionId)],[turnId,lastDecided,ttlSeconds]);}catch{/* the session stays claimed: fail closed (the learner reopens) */}},
 });
}

// 'clear' | 'rejected' | 'unknown' (Redis unreachable -> unknown -> fail closed)
export async function readVoiceRejected(evalFn,voice){
 try{return (await evalFn(MARKER_GET,[DURABLE_KEYS.voiceRejected(voice)],[]))?'rejected':'clear';}catch{return 'unknown';}
}
export async function writeVoiceRejected(evalFn,voice){
 await evalFn(MARKER_SET,[DURABLE_KEYS.voiceRejected(voice)],['1',VOICE_LEDGER.ttlSeconds]);
}

// ---------------------------------------------------------------------------
// Durable per-voice synthesis lock (Codex #105 7388161206 findings 2-4).
//
// Every speech-synthesis request (preview TTS, benchmark speech, fixtures,
// prerender) runs inside ONE lock per voice, shared by every instance:
//  SPEECH_RESERVE (one atomic EVAL, BEFORE any charge):
//   1. the voice-rejection marker exists        -> 'rejected'   (no charge)
//   2. the lock is held by another request       -> 'busy' while younger than
//      the stale age, then 'unconfirmed'                         (no charge)
//   3. the shared $3 ledger would be exceeded    -> 'ceiling'    (no charge)
//   4. otherwise: charge the shared ledger (same counters and semantics as
//      LIMIT_SCRIPT) AND take the lock, in the same step     -> 'ok'
//   A retry of the same request (same nonce) re-checks 1 and 3 and charges
//   again; it does not need to re-take its own lock.
//  SPEECH_FINISH (one atomic EVAL, after the provider answered or failed):
//   outcome 'rejected' sets the marker AND releases the lock together;
//   any other outcome only releases. Only the lock's own nonce can release.
// A request whose outcome is UNCONFIRMED keeps the lock: it is never
// released by the code, so every instance refuses synthesis until the owner
// recovers it explicitly (ownerRecoverSpeechLock / VOICE_PREVIEW.md). That
// covers: the finish write failing (Redis down), a crash between send and
// finish, and a provider 4xx we cannot classify.
// The lock has no TTL on purpose: expiry would turn an unconfirmed outcome
// back into "clear".
// KEYS: attempts, micros, marker, lock.
// ARGV: attemptCap, ttl, 1, microsCap, ttl, micros, nonce, nowMs, staleMs.
export const SPEECH_RESERVE=`if redis.call('EXISTS',KEYS[3])==1 then return 'rejected' end
local l=redis.call('GET',KEYS[4])
local mine=false
if l then
 local sep=string.find(l,'|',1,true)
 if sep and string.sub(l,1,sep-1)==ARGV[7] then mine=true else
  local t=sep and tonumber(string.sub(l,sep+1)) or nil
  if t and tonumber(ARGV[8])-t<tonumber(ARGV[9]) then return 'busy' end
  return 'unconfirmed'
 end
end
for i=1,2 do if tonumber(redis.call('GET',KEYS[i]) or '0')+tonumber(ARGV[(i-1)*3+3])>tonumber(ARGV[(i-1)*3+1]) then return 'ceiling' end end
for i=1,2 do local v=redis.call('INCRBY',KEYS[i],ARGV[(i-1)*3+3]);if v==tonumber(ARGV[(i-1)*3+3]) then redis.call('EXPIRE',KEYS[i],ARGV[(i-1)*3+2]) end end
if not mine then redis.call('SET',KEYS[4],ARGV[7]..'|'..ARGV[8]) end
return 'ok'`;
// KEYS: marker, lock. ARGV: nonce, outcome, markerTtl.
// Returns 'released', 'rejected-recorded', or 'not-owner' (the lock is not
// this request's: nothing is written).
export const SPEECH_FINISH=`local l=redis.call('GET',KEYS[2])
if not l or string.sub(l,1,string.len(ARGV[1])+1)~=ARGV[1]..'|' then return 'not-owner' end
if ARGV[2]=='rejected' then redis.call('SET',KEYS[1],'1','EX',ARGV[3]) end
redis.call('DEL',KEYS[2])
if ARGV[2]=='rejected' then return 'rejected-recorded' end
return 'released'`;
// Owner recovery: removes ONLY the exact lock value the owner inspected
// (compare-and-delete), never the rejection marker. KEYS: lock. ARGV: value.
export const SPEECH_RECOVER=`if redis.call('GET',KEYS[1])==ARGV[1] then redis.call('DEL',KEYS[1]) return 1 end return 0`;
export const SPEECH_LOCK_STALE_MS=10*60*1000; // far beyond any provider timeout

// Classify a FAILED speech request (Codex #105 finding 3). Only a provider
// rejection that names the voice or the model is a voice rejection; every
// other failure is not, and an unclassifiable 4xx is 'uncertain' (the lock
// stays held: fail closed without calling it a rejection).
//  `provider` = {status, parsed, code, param} (allow-listed facts only) or
//  null when no HTTP response was received (network, timeout, our own gate).
export function classifySpeechFailure(provider){
 const status=provider?.status;
 if(!Number.isInteger(status))return 'failed';               // nothing was rejected by the provider
 if(status===401||status===403||status===429||status>=500)return 'failed';
 if(status>=400&&status<500){
  if(provider.param==='voice'||provider.param==='model'||provider.code==='model_not_found')return 'rejected';
  if(provider.parsed&&(provider.param||provider.code))return 'failed'; // the provider named another cause
  return 'uncertain';
 }
 return 'uncertain';
}
// Allow-listed facts from a raw speech error body (benchmark harness, which
// calls the provider without openAIRequest).
const LOCK_CODES=new Set(['invalid_api_key','insufficient_quota','model_not_found','unsupported_parameter','rate_limit_exceeded','invalid_request_error','invalid_value','unsupported_value']);
const LOCK_PARAMS=new Set(['model','voice','input','response_format','speed','instructions']);
export async function speechFailureFacts(res){
 const out={status:res.status,parsed:false,code:null,param:null};
 try{const e=(await res.json())?.error;if(e&&typeof e==='object'){out.parsed=true;if(LOCK_CODES.has(e.code))out.code=e.code;if(LOCK_PARAMS.has(e.param))out.param=e.param;}}catch{}
 return out;
}

const SPEECH_REFUSAL={rejected:'tts_voice_rejected',busy:'voice_synthesis_busy',unconfirmed:'voice_lock_unconfirmed',ceiling:'trial_ceiling'};
export const newSpeechNonce=()=>randomUUID();
// Atomic marker check + lock + shared-ledger charge. Throws a fixed code;
// Redis unreachable -> 'voice_rejection_unverified' (fail closed, no charge
// we can see).
export async function reserveSpeech(evalFn,{voice,nonce,attemptCap,microsCap,micros,now=Date.now(),staleMs=SPEECH_LOCK_STALE_MS}){
 if(typeof nonce!=='string'||!/^[0-9a-f-]{36}$/.test(nonce))throw fail(503,'speech_lock_missing');
 let r;
 try{r=await evalFn(SPEECH_RESERVE,[DURABLE_KEYS.attempts,DURABLE_KEYS.micros,DURABLE_KEYS.voiceRejected(voice),DURABLE_KEYS.speechLock(voice)],[attemptCap,VOICE_LEDGER.ttlSeconds,1,microsCap,VOICE_LEDGER.ttlSeconds,micros,nonce,now,staleMs]);}
 catch{throw fail(503,'voice_rejection_unverified');}
 if(r==='ok')return;
 const code=SPEECH_REFUSAL[r]||'voice_rejection_unverified';
 throw fail(code==='trial_ceiling'?429:503,code);
}
// Finalize. Throws 'voice_rejection_unpersisted' / 'voice_lock_unpersisted'
// when the write cannot be confirmed: the lock then stays held everywhere.
export async function finishSpeech(evalFn,{voice,nonce,outcome}){
 if(outcome==='uncertain')throw fail(503,'voice_outcome_unconfirmed'); // lock intentionally kept
 let r;
 try{r=await evalFn(SPEECH_FINISH,[DURABLE_KEYS.voiceRejected(voice),DURABLE_KEYS.speechLock(voice)],[nonce,outcome==='rejected'?'rejected':'released',VOICE_LEDGER.ttlSeconds]);}
 catch{r=null;}
 if(outcome==='rejected'){if(r!=='rejected-recorded')throw fail(503,'voice_rejection_unpersisted');return 'rejected-recorded';}
 // 'not-owner' after we took the lock means someone recovered it in between: still released.
 if(r!=='released'&&r!=='not-owner')throw fail(503,'voice_lock_unpersisted');
 return r;
}
// 'free' | 'busy' | 'unconfirmed' | 'unknown' (+ the raw value, for owner recovery).
export async function speechLockState(evalFn,voice,{now=Date.now(),staleMs=SPEECH_LOCK_STALE_MS}={}){
 let v;try{v=await evalFn(MARKER_GET,[DURABLE_KEYS.speechLock(voice)],[]);}catch{return {state:'unknown',value:null};}
 if(!v)return {state:'free',value:null};
 const t=Number(String(v).split('|')[1]);
 return {state:Number.isFinite(t)&&now-t<staleMs?'busy':'unconfirmed',value:String(v)};
}
// Explicit OWNER recovery (no route calls this). The owner first confirms
// from the provider dashboard/logs whether the voice was rejected; if it was,
// they leave the lock and set the marker instead. Compare-and-delete on the
// exact value they inspected, so a newer lock is never removed by mistake.
export async function ownerRecoverSpeechLock(evalFn,voice,{expectedValue}){
 if(typeof expectedValue!=='string'||!expectedValue.includes('|'))throw fail(400,'recovery_value_required');
 return Number(await evalFn(SPEECH_RECOVER,[DURABLE_KEYS.speechLock(voice)],[expectedValue]))===1;
}
