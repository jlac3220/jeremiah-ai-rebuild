// Durable, atomic shared state for the voice preview and the paid benchmark
// (consolidated correction #81 7386177674; Codex #97 7385937288 and #99
// 7386152850). Every script runs as ONE Redis EVAL, so it is atomic across
// serverless instances, restarts and concurrent requests. Keys live under the
// same `{jeremiah-pilot-v1}:live-voice:` hash tag as the shared $3 ledger.
// Nothing here stores audio, transcripts, answers or keys.
import {VOICE_LEDGER} from './voiceLedger.mjs';

export const DURABLE_KEYS=Object.freeze({
 session:sid=>VOICE_LEDGER.prefix+'session:'+sid,
 voiceRejected:voice=>VOICE_LEDGER.prefix+'voice-rejected:'+voice,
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
