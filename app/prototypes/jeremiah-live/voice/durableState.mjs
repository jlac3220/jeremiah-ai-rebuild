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
 // Owner recovery mode (Codex #107 7389460202 finding 3): while it exists,
 // every instance refuses synthesis BEFORE any charge.
 speechRecovery:voice=>VOICE_LEDGER.prefix+'speech-recovery:'+voice,
 // Recovery epoch (Codex #107 finding 4): incremented by each successful
 // owner recovery; a halted warm instance resumes only after it sees a newer
 // epoch AND a free lock.
 speechEpoch:voice=>VOICE_LEDGER.prefix+'speech-epoch:'+voice,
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
// Bounded request lifetime (Codex #107 finding 3). The lock's timestamp is
// set when it is taken. The holder may (re)send only within
// SPEECH_SEND_WINDOW_MS of that time (a later retry is refused as
// 'unconfirmed' and the lock is kept), and every speech fetch is aborted
// after at most SPEECH_FETCH_TIMEOUT_MS. So once a lock is older than
// SPEECH_LOCK_STALE_MS (> window + timeout, with margin), no request that
// holds it can still be waiting on the provider: that is the quiescence
// owner recovery requires, enforced inside SPEECH_RECOVER.
// KEYS: attempts, micros, marker, lock, recovery.
// ARGV: attemptCap, ttl, 1, microsCap, ttl, micros, nonce, nowMs, staleMs, sendWindowMs.
export const SPEECH_RESERVE=`if redis.call('EXISTS',KEYS[3])==1 then return 'rejected' end
if redis.call('EXISTS',KEYS[5])==1 then return 'recovering' end
local l=redis.call('GET',KEYS[4])
local mine=false
if l then
 local sep=string.find(l,'|',1,true)
 local t=sep and tonumber(string.sub(l,sep+1)) or nil
 if sep and string.sub(l,1,sep-1)==ARGV[7] then
  if not t or tonumber(ARGV[8])-t>tonumber(ARGV[10]) then return 'unconfirmed' end
  mine=true
 else
  if t and tonumber(ARGV[8])-t<tonumber(ARGV[9]) then return 'busy' end
  return 'unconfirmed'
 end
end
for i=1,2 do if tonumber(redis.call('GET',KEYS[i]) or '0')+tonumber(ARGV[(i-1)*3+3])>tonumber(ARGV[(i-1)*3+1]) then return 'ceiling' end end
for i=1,2 do local v=redis.call('INCRBY',KEYS[i],ARGV[(i-1)*3+3]);if v==tonumber(ARGV[(i-1)*3+3]) then redis.call('EXPIRE',KEYS[i],ARGV[(i-1)*3+2]) end end
if not mine then redis.call('SET',KEYS[4],ARGV[7]..'|'..ARGV[8]) end
return 'ok'`;
// KEYS: marker, lock. ARGV: nonce, outcome, markerTtl.
// A VERIFIED rejection ALWAYS sets the marker, even when this request no
// longer owns the lock (Codex #107 finding 3: a late rejection must still
// stop every instance; setting the marker only ever fails closed). Only the
// lock's own nonce releases it.
// Returns 'released', 'rejected-recorded', or 'not-owner' (lock not this
// request's: the lock is untouched; a rejection marker was still written).
export const SPEECH_FINISH=`if ARGV[2]=='rejected' then redis.call('SET',KEYS[1],'1','EX',ARGV[3]) end
local l=redis.call('GET',KEYS[2])
if not l or string.sub(l,1,string.len(ARGV[1])+1)~=ARGV[1]..'|' then
 if ARGV[2]=='rejected' then return 'rejected-recorded' end
 return 'not-owner'
end
redis.call('DEL',KEYS[2])
if ARGV[2]=='rejected' then return 'rejected-recorded' end
return 'released'`;
// OFFLINE owner recovery (Codex #107 finding 3). One atomic step that
// deletes the lock ONLY when ALL hold:
//  1. recovery mode is on (KEYS[3]): every instance is already refusing
//     synthesis before any charge, so nothing new can start;
//  2. the lock still has the exact value the owner inspected;
//  3. the lock is older than the stale age, i.e. its holder can no longer
//     be sending or waiting (bounded send window + fetch timeout).
// On success it increments the recovery epoch (KEYS[4]) so halted warm
// instances can resume (finding 4). The rejection marker is never touched.
// KEYS: lock, marker(unused, kept untouched), recovery, epoch.
// ARGV: expectedValue, nowMs, staleMs.
// Returns 'recovered', 'not-in-recovery', 'mismatch', 'active'.
export const SPEECH_RECOVER=`if redis.call('EXISTS',KEYS[3])==0 then return 'not-in-recovery' end
local l=redis.call('GET',KEYS[1])
if l~=ARGV[1] then return 'mismatch' end
local sep=string.find(l,'|',1,true)
local t=sep and tonumber(string.sub(l,sep+1)) or nil
if t and tonumber(ARGV[2])-t<tonumber(ARGV[3]) then return 'active' end
redis.call('DEL',KEYS[1])
redis.call('INCR',KEYS[4])
return 'recovered'`;
export const SPEECH_RECOVERY_BEGIN="redis.call('SET',KEYS[1],ARGV[1]) return 1";
export const SPEECH_RECOVERY_END="return redis.call('DEL',KEYS[1])";
export const SPEECH_FETCH_TIMEOUT_MS=60*1000;   // every speech fetch is aborted by then (preview: <=20 s)
export const SPEECH_SEND_WINDOW_MS=2*60*1000;   // the holder may (re)send only this long after taking the lock
export const SPEECH_LOCK_STALE_MS=10*60*1000;   // > window + timeout, with a wide margin

// Classify a FAILED speech request (Codex #105 finding 3; Codex #107
// 7389460202 finding 2). Only a provider rejection that names the voice or
// the model is a voice rejection. A 4xx is a plain 'failed' (lock released,
// no marker) ONLY when the provider explicitly named an allow-listed
// UNRELATED parameter of our request; a code alone (invalid_value,
// invalid_request_error, ...) or a missing/unknown param does not say what
// was rejected, so it is 'uncertain' (the lock stays held: fail closed
// without calling it a rejection). Non-4xx answers are unchanged.
//  `provider` = {status, parsed, code, param} (allow-listed facts only) or
//  null when no HTTP response was received (network, timeout, our own gate).
export const UNRELATED_SPEECH_PARAMS=Object.freeze(['input','response_format','speed','instructions']);
export function classifySpeechFailure(provider){
 const status=provider?.status;
 if(!Number.isInteger(status))return 'failed';               // nothing was rejected by the provider
 if(status===401||status===403||status===429||status>=500)return 'failed';
 if(status>=400&&status<500){
  if(provider.param==='voice'||provider.param==='model'||provider.code==='model_not_found')return 'rejected';
  if(provider.parsed&&UNRELATED_SPEECH_PARAMS.includes(provider.param))return 'failed'; // explicitly another cause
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

const SPEECH_REFUSAL={rejected:'tts_voice_rejected',recovering:'voice_lock_recovering',busy:'voice_synthesis_busy',unconfirmed:'voice_lock_unconfirmed',ceiling:'trial_ceiling'};
export const newSpeechNonce=()=>randomUUID();
// Atomic marker check + lock + shared-ledger charge. Throws a fixed code;
// Redis unreachable -> 'voice_rejection_unverified' (fail closed, no charge
// we can see).
export async function reserveSpeech(evalFn,{voice,nonce,attemptCap,microsCap,micros,now=Date.now(),staleMs=SPEECH_LOCK_STALE_MS,sendWindowMs=SPEECH_SEND_WINDOW_MS}){
 if(typeof nonce!=='string'||!/^[0-9a-f-]{36}$/.test(nonce))throw fail(503,'speech_lock_missing');
 let r;
 try{r=await evalFn(SPEECH_RESERVE,[DURABLE_KEYS.attempts,DURABLE_KEYS.micros,DURABLE_KEYS.voiceRejected(voice),DURABLE_KEYS.speechLock(voice),DURABLE_KEYS.speechRecovery(voice)],[attemptCap,VOICE_LEDGER.ttlSeconds,1,microsCap,VOICE_LEDGER.ttlSeconds,micros,nonce,now,staleMs,sendWindowMs]);}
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
// 'free' | 'busy' | 'unconfirmed' | 'unknown' (+ the raw value, for owner
// recovery, and whether recovery mode is on).
export async function speechLockState(evalFn,voice,{now=Date.now(),staleMs=SPEECH_LOCK_STALE_MS}={}){
 let v,rec;
 try{v=await evalFn(MARKER_GET,[DURABLE_KEYS.speechLock(voice)],[]);rec=await evalFn(MARKER_GET,[DURABLE_KEYS.speechRecovery(voice)],[]);}
 catch{return {state:'unknown',value:null,recovering:null};}
 const recovering=Boolean(rec);
 if(!v)return {state:'free',value:null,recovering};
 const t=Number(String(v).split('|')[1]);
 return {state:Number.isFinite(t)&&now-t<staleMs?'busy':'unconfirmed',value:String(v),recovering};
}
// The current recovery epoch (0 when never recovered); null when unreadable.
export async function readSpeechEpoch(evalFn,voice){
 try{return Number(await evalFn(MARKER_GET,[DURABLE_KEYS.speechEpoch(voice)],[])||0);}catch{return null;}
}
// Explicit OFFLINE owner recovery (no route calls any of these;
// VOICE_PREVIEW.md runbook):
//  1. ownerBeginSpeechRecovery: every instance refuses synthesis (no charge);
//  2. the owner confirms from the provider dashboard/logs whether the voice
//     was rejected; if it was, they set the marker and do NOT recover;
//  3. ownerRecoverSpeechLock: atomic compare-and-delete that also requires
//     recovery mode AND a lock past the stale age (no request in flight);
//     bumps the recovery epoch;
//  4. ownerEndSpeechRecovery: synthesis may resume.
export async function ownerBeginSpeechRecovery(evalFn,voice,{ref}){
 if(typeof ref!=='string'||!/^[\w #:.-]{3,80}$/.test(ref))throw fail(400,'recovery_ref_required');
 await evalFn(SPEECH_RECOVERY_BEGIN,[DURABLE_KEYS.speechRecovery(voice)],[ref]);
}
export async function ownerEndSpeechRecovery(evalFn,voice){
 await evalFn(SPEECH_RECOVERY_END,[DURABLE_KEYS.speechRecovery(voice)],[]);
}
// Returns 'recovered' | 'not-in-recovery' | 'mismatch' | 'active'.
export async function ownerRecoverSpeechLock(evalFn,voice,{expectedValue,now=Date.now(),staleMs=SPEECH_LOCK_STALE_MS}){
 if(typeof expectedValue!=='string'||!expectedValue.includes('|'))throw fail(400,'recovery_value_required');
 return String(await evalFn(SPEECH_RECOVER,[DURABLE_KEYS.speechLock(voice),DURABLE_KEYS.voiceRejected(voice),DURABLE_KEYS.speechRecovery(voice),DURABLE_KEYS.speechEpoch(voice)],[expectedValue,now,staleMs]));
}
