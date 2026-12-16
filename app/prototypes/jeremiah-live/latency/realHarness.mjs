// REAL-provider latency harness for the controlled speech path (assignment
// #81 7383626537; corrected for Codex #97 7385937288 and #99 7386152850 in
// consolidated correction #81 7386177674). DORMANT: nothing imports this from
// a route, it reads no environment until `authorizePaidBench` is called, and
// it refuses to make a single request unless ALL of these hold:
//  - env JEREMIAH_LIVE_LATENCY_PAID === 'true' (set by the owner for one run);
//  - the COMMITTED owner approval record (voice/paidApproval.mjs
//    VOICE_PAID_APPROVAL) is approved for the benchmark. There is no
//    caller-supplied approval file: the record changes only through a
//    reviewed commit naming the owner's approving comment, and the run is
//    bound to ITS models, voice, positive verified prices, expiry, shared
//    cap and turn cap (Codex #97 finding 1);
//  - an API key in env (never logged, never returned);
//  - the SHARED durable Redis ledger (owner #81 7384207221: one $3 hard cap
//    for the benchmark and the voice preview combined).
//
// Spending controls (each runs IMMEDIATELY before each request):
//  - approval expiry is re-checked before reserving AND again right before
//    the request is sent, for every call including fixture synthesis and
//    pre-rendering (Codex #97 finding 3);
//  - every call reserves a conservative upper bound on the shared Redis
//    counters (atomic EVAL; durable across restarts, replays and concurrent
//    runs). Turns are counted durably per approval identity (Codex #97
//    finding 2);
//  - bounds: transcription = verified fixture duration rounded up to whole
//    seconds + 1 s; TTS = the approved per-clip maximum for text no longer
//    than the preview's TTS limit; teacher = (full request body bytes + 2048)
//    input tokens + the max_output_tokens the request sets (the schema and
//    instructions are inside the body). Zero or missing prices refuse
//    (Codex #99 finding 5);
//  - teacher usage reported by the provider is reconciled: if it exceeds the
//    reservation, the excess is added to the ledger and the run stops
//    (Codex #97 finding 4);
//  - the teacher is never called before input moderation of that exact
//    question has CLEARED (no speculative generation; Codex #97 finding 5).
// The ledger is OUR ceiling on what we send. It is not the provider's bill:
// provider-side billing is external and should also be capped with a
// provider project budget (see LATENCY.md).
import {MOD_CATEGORIES_MAP,TEACHER_SCHEMA,teacherInstructions} from './realShapes.mjs';
import {VOICE_PAID_APPROVAL,SHARED_CAP_CENTS,TTS_PROFILES,ADAPTER_MODELS,approvalIdentity,approvalLive,approvedPrice,ttsReservationMicros} from '../voice/paidApproval.mjs';
import {VOICE_LEDGER,VOICE_BOUNDS} from '../voice/voiceLedger.mjs';
import {DURABLE_KEYS,BENCH_TURN,LEDGER_ADD,reserveSpeech,finishSpeech,newSpeechNonce,classifySpeechFailure,speechFailureFacts,SPEECH_FETCH_TIMEOUT_MS} from '../voice/durableState.mjs';
import {mapModeration} from '../voice/voiceAdapters.mjs';
import {LIMIT_SCRIPT} from '../../../server/pilotSecurity.mjs';
import {isModelRetired,approvalOutlivesModel} from '../../../server/modelRetirement.mjs';

export const PAID_BENCH_REQUIREMENTS=Object.freeze({
 env:'JEREMIAH_LIVE_LATENCY_PAID=true, OPENAI_API_KEY and the preview Upstash/KV REST credentials, for the single owner-run only',
 approval:'the committed record voice/paidApproval.mjs VOICE_PAID_APPROVAL, changed by a reviewed commit: approved, owner approvalRef, expiresAt (not after the TTS model retirement), capCents <= 300 (shared), verified voice, the exact adapter models, a teacher model, positive verified prices for transcription/TTS/teacher, pricingEvidence, and benchmark.approved=true with benchmark.maxTurns (<= 200; proposed 120)',
 plan:'2 variants (baseline, allSafeSequential) x [short 5 sessions x 4 turns, complex 5x4, redirect 3x5, interrupted 5x1] = 120 turns, plus 4 prompt-audio fixtures and pre-rendered fixed scripts',
});
const MODEL_RE=/^[-a-zA-Z0-9._:]{1,100}$/;
const REF=/^#(70|81) \d{6,}$/;

export class PaidBenchRefused extends Error{constructor(blockers){super('Paid latency benchmark refused: '+blockers.join(', '));this.code='paid-bench-refused';this.blockers=blockers;}}

export function paidBenchBlockers({approval=VOICE_PAID_APPROVAL,env={},now=Date.now(),evalFn=null}={}){
 const b=[];
 if(env.JEREMIAH_LIVE_LATENCY_PAID!=='true')b.push('env-flag-off');
 if(!env.OPENAI_API_KEY)b.push('no-api-key');
 if(typeof evalFn!=='function')b.push('no-shared-ledger');
 const a=approval;
 if(!a||typeof a!=='object'||a.approved!==true){b.push('no-owner-approval');return b;}
 if(a.benchmark?.approved!==true)b.push('benchmark-not-approved');
 if(typeof a.approvalRef!=='string'||!REF.test(a.approvalRef))b.push('approval-ref-invalid');
 if(a.approvedBy!=='owner')b.push('not-owner-approved');
 if(!approvalLive(a,now))b.push('approval-expired');
 if(!(Number.isSafeInteger(a.capCents)&&a.capCents>0&&a.capCents<=SHARED_CAP_CENTS))b.push('cap-invalid');
 if(!(Number.isInteger(a.benchmark?.maxTurns)&&a.benchmark.maxTurns>0&&a.benchmark.maxTurns<=200))b.push('turn-cap-invalid');
 const m=a.models||{};
 const prof=Object.hasOwn(TTS_PROFILES,a.voice)?TTS_PROFILES[a.voice]:null;
 for(const k of ['transcribe','moderation'])if(m[k]!==ADAPTER_MODELS[k])b.push('model-not-approved:'+k);
 if(!prof||m.tts!==prof.model)b.push('model-not-approved:tts');
 // No estimated cap (#81 7414709458): only a pre-call-boundable speech model.
 if(prof&&!prof.enforceablePreCallBound)b.push('tts-cost-bound-unenforceable');
 if(typeof m.teacher!=='string'||!MODEL_RE.test(m.teacher))b.push('model-not-approved:teacher');
 if(!prof)b.push('voice-not-approved');
 if(a.voiceVerified!==true||typeof a.voiceEvidence!=='string'||!a.voiceEvidence)b.push('voice-unverified');
 if(typeof a.pricingEvidence!=='string'||!a.pricingEvidence)b.push('pricing-unverified');
 if(!approvedPrice(a,m.transcribe,'transcriptionUsdPerMinute'))b.push('price-missing:transcribe');
 if(!prof||!approvedPrice(a,m.tts,prof.priceKey))b.push('price-missing:tts');
 if(!approvedPrice(a,m.teacher,'inputUsdPerMillion')||!approvedPrice(a,m.teacher,'outputUsdPerMillion'))b.push('price-missing:teacher');
 const mod=a.pricing?.[m.moderation]?.moderationUsdPerCall;
 if(mod!==undefined&&!(Number.isFinite(mod)&&mod>=0))b.push('price-invalid:moderation');
 if(m.tts&&isModelRetired(m.tts,now))b.push('tts-model-retired');
 if(m.tts&&approvalOutlivesModel({model:m.tts,expiresAt:a.expiresAt}))b.push('approval-outlives-tts-model');
 return b;
}

// Returns the run context or throws PaidBenchRefused. No request is made here.
// `approval` defaults to the COMMITTED record; the CLI passes nothing else.
export function authorizePaidBench({approval=VOICE_PAID_APPROVAL,env=process.env,now=()=>Date.now(),evalFn=null}={}){
 const blockers=paidBenchBlockers({approval,env,now:now(),evalFn});
 if(blockers.length)throw new PaidBenchRefused(blockers);
 const frozen=Object.freeze(JSON.parse(JSON.stringify(approval)));
 const approvalId=approvalIdentity(frozen);
 return Object.freeze({approval:frozen,approvalId,apiKey:env.OPENAI_API_KEY,now,ledger:createLedger({approval:frozen,approvalId,evalFn,now})});
}

const PAID_STAGES=new Set(['stt','teacher','tts','fixture','prerender']);
const SPEECH_BLOCKER=Object.freeze({tts_voice_rejected:'voice-rejected',voice_synthesis_busy:'voice-synthesis-busy',voice_lock_unconfirmed:'voice-lock-unconfirmed',voice_lock_recovering:'voice-lock-recovering',trial_ceiling:'shared-cap-reached',speech_lock_missing:'speech-lock-missing',voice_rejection_unverified:'voice-rejection-unverified',voice_outcome_unconfirmed:'speech-outcome-unconfirmed',voice_rejection_unpersisted:'voice-rejection-unpersisted',voice_lock_unpersisted:'voice-lock-unpersisted'});
const SPEECH_STAGES=new Set(['tts','fixture','prerender']);
// Durable shared ledger, bound to the approval identity.
export function createLedger({approval,approvalId,evalFn,now=()=>Date.now()}){
 if(typeof evalFn!=='function')throw new PaidBenchRefused(['no-shared-ledger']);
 const capCents=Math.min(approval.capCents,SHARED_CAP_CENTS);
 const maxTurns=approval.benchmark.maxTurns;
 let reservedMicros=0,turns=0,calls=0,tripped=null;
 // Once usage exceeded a reservation, EVERY later call refuses, even if the
 // authorizer swallowed the teacher error and the run tries to continue.
 const live=()=>{if(tripped)throw new PaidBenchRefused([tripped]);if(!approvalLive(approval,now()))throw new PaidBenchRefused(['approval-expired']);};
 return {
  async reserve(micros,what){
   live();
   if(!Number.isSafeInteger(micros)||micros<0||(PAID_STAGES.has(what)&&micros<=0))throw new PaidBenchRefused(['unpriced-call:'+what]);
   let rejected;
   try{rejected=await evalFn(LIMIT_SCRIPT,[DURABLE_KEYS.attempts,DURABLE_KEYS.micros],[VOICE_LEDGER.maxAttemptsCeiling,VOICE_LEDGER.ttlSeconds,1,capCents*10000,VOICE_LEDGER.ttlSeconds,micros]);}
   catch{throw new PaidBenchRefused(['shared-ledger-unavailable']);}
   if(rejected)throw new PaidBenchRefused(['shared-cap-reached']);
   reservedMicros+=micros;calls++;
  },
  // Every SYNTHESIS request (benchmark speech, fixtures, prerender) goes
  // through the durable per-voice lock shared with the preview (Codex #105
  // 7388161206 findings 2 and 4): ONE atomic step refuses a rejected or
  // locked voice BEFORE anything is charged, then charges the shared ledger
  // and takes the lock. Replaces reserve() for speech.
  async reserveSpeech(micros,what,voice,nonce){
   live();
   if(!Number.isSafeInteger(micros)||micros<=0)throw new PaidBenchRefused(['unpriced-call:'+what]);
   try{await reserveSpeech(evalFn,{voice,nonce,attemptCap:VOICE_LEDGER.maxAttemptsCeiling,microsCap:capCents*10000,micros,now:now()});}
   catch(e){
    const b=SPEECH_BLOCKER[e?.code]||'voice-rejection-unverified';
    if(b==='voice-rejected')tripped=b;
    throw new PaidBenchRefused([b]);
   }
   reservedMicros+=micros;calls++;
  },
  // After the provider answered (or failed). A verified voice/model
  // rejection records the marker and releases the lock atomically. An
  // outcome that cannot be CONFIRMED (finish write failed, or an
  // unclassifiable 4xx) stops this run with a distinct blocker and leaves
  // the lock held for every instance until the owner recovers it.
  async finishSpeech(voice,nonce,outcome){
   try{await finishSpeech(evalFn,{voice,nonce,outcome});}
   catch(e){tripped=SPEECH_BLOCKER[e?.code]||'voice-lock-unpersisted';throw new PaidBenchRefused([tripped]);}
   if(outcome==='rejected')tripped='voice-rejected';
  },
  // Immediately before the request leaves (after every awaited step).
  beforeSend:live,
  async reconcile(reserved,actual,what){
   if(!(Number.isFinite(actual)&&actual>reserved))return;
   const excess=Math.ceil(actual-reserved);
   try{await evalFn(LEDGER_ADD,[DURABLE_KEYS.micros],[excess]);}catch{/* recorded locally below; run stops either way */}
   reservedMicros+=excess;tripped='usage-exceeded-reservation:'+what;
   throw new PaidBenchRefused([tripped]);
  },
  async turn(){
   live();
   let n;try{n=Number(await evalFn(BENCH_TURN,[DURABLE_KEYS.benchTurns(approvalId)],[maxTurns,VOICE_LEDGER.ttlSeconds]));}
   catch{throw new PaidBenchRefused(['shared-ledger-unavailable']);}
   if(!(n>0))throw new PaidBenchRefused(['turn-cap-reached']);
   turns++;
  },
  state:()=>({reservedUsd:reservedMicros/1e6,turns,calls,maxUsd:capCents/100,maxTurns,approvalId,note:'ledger = our pre-send ceiling (shared with the preview); provider billing is external'}),
 };
}

// Conservative micro-dollar upper bounds (always rounded UP). Prices are the
// APPROVED positive prices; a missing one throws before any request.
export function benchBounds(approval){
 const m=approval.models;
 const need=(model,key)=>{const v=approvedPrice(approval,model,key);if(!v)throw new PaidBenchRefused(['price-missing:'+key]);return v;};
 return {
  stt:durationMs=>{if(!(Number.isFinite(durationMs)&&durationMs>0))throw new PaidBenchRefused(['stt-duration-unverified']);return Math.ceil((Math.ceil(durationMs/1000)+1)/60*need(m.transcribe,'transcriptionUsdPerMinute')*1e6);},
  tts:text=>{if(typeof text!=='string'||!text||text.length>VOICE_BOUNDS.ttsMaxChars)throw new PaidBenchRefused(['tts-text-out-of-bounds']);try{return ttsReservationMicros({pricing:approval.pricing,model:m.tts,text,maxChars:VOICE_BOUNDS.ttsMaxChars});}catch(e){throw new PaidBenchRefused([e.code==='pricing_not_configured'?'price-missing:tts':String(e.code||'tts').replace(/_/g,'-')]);}},
  teacher:(bodyBytes,maxOut)=>Math.ceil((bodyBytes+2048)*need(m.teacher,'inputUsdPerMillion')+maxOut*need(m.teacher,'outputUsdPerMillion')),
  teacherActual:usage=>{const i=Number(usage?.input_tokens),o=Number(usage?.output_tokens);return Number.isSafeInteger(i)&&Number.isSafeInteger(o)&&i>=0&&o>=0?i*need(m.teacher,'inputUsdPerMillion')+o*need(m.teacher,'outputUsdPerMillion'):null;},
  moderation:()=>{const v=approval.pricing?.[m.moderation]?.moderationUsdPerCall;return Number.isFinite(v)&&v>0?Math.ceil(v*1e6):0;},
 };
}
const TEACHER_MAX_OUTPUT=VOICE_BOUNDS.teacherMaxOutputTokens;

// Providers with the same interface as mockProviders, against the real API.
// `fetcher` is injected (tests pass a fake; nothing here calls global fetch
// unless the authorized CLI passes it).
export function createRealProviders({ctx,fetcher,time,fixtures={},vadHangoverMs=500,base='https://api.openai.com/v1'}){
 if(!ctx?.ledger||!ctx.apiKey||!ctx.approval)throw new PaidBenchRefused(['not-authorized']);
 if(typeof fetcher!=='function')throw new Error('fetcher required');
 const {approval:a,ledger}=ctx;const bounds=benchBounds(a);
 const auth={Authorization:'Bearer '+ctx.apiKey};
 const scriptAudio=new Map();
 // Questions whose INPUT moderation cleared in this run. The teacher refuses
 // any other question: no speculative paid generation (Codex #97 finding 5).
 const cleared=new Set();
 async function call(path,init,micros,what){
  const speech=SPEECH_STAGES.has(what);
  if(!speech){
   await ledger.reserve(micros,what);
   ledger.beforeSend();
   const res=await fetcher(base+path,{...init,headers:{...auth,...(init.headers||{})}});
   if(!res.ok)throw Object.assign(new Error(what+' failed: HTTP '+res.status),{code:'provider-'+res.status});
   return res;
  }
  // Speech: marker + lock checked BEFORE the charge (atomic), finish after.
  const nonce=newSpeechNonce();
  await ledger.reserveSpeech(micros,what,a.voice,nonce);
  let res;
  // Bounded fetch (Codex #107 7389460202 finding 3): a lock past the stale
  // age can never still have this request waiting on the provider.
  try{ledger.beforeSend();res=await fetcher(base+path,{...init,headers:{...auth,...(init.headers||{})},signal:AbortSignal.timeout(SPEECH_FETCH_TIMEOUT_MS)});}
  catch(e){await ledger.finishSpeech(a.voice,nonce,'failed');throw e;}   // no provider answer: nothing was rejected
  if(res.ok){await ledger.finishSpeech(a.voice,nonce,'accepted');return res;}
  // Only a rejection that NAMES the voice or model is global (Codex #105
  // finding 3): a request/format error (e.g. the fixture's WAV format) is not.
  const outcome=classifySpeechFailure(await speechFailureFacts(res));
  await ledger.finishSpeech(a.voice,nonce,outcome);                   // throws if unconfirmed/unpersisted
  throw Object.assign(new Error(what+' failed: HTTP '+res.status),{code:'provider-'+res.status,voiceRejected:outcome==='rejected'});
 }
 async function synth(text,{format='pcm',firstChunkOnly=true,what='tts'}={}){
  const res=await call('/audio/speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:a.models.tts,voice:a.voice,input:text,response_format:format})},bounds.tts(text),what);
  if(!firstChunkOnly)return new Uint8Array(await res.arrayBuffer());
  const reader=res.body.getReader();const first=await reader.read();
  reader.cancel().catch(()=>{});
  return first.value?.length||0;
 }
 return {
  label:'real-provider',
  scriptCache:null,
  // Prompt-audio fixture (synthetic adult prompt), through the same gate.
  synthFixture:text=>synth(text,{format:'wav',firstChunkOnly:false,what:'fixture'}),
  async prerender(texts){for(const t of texts){const t0=time.now();await synth(t,{firstChunkOnly:false,what:'prerender'});scriptAudio.set(t,time.now()-t0);}},
  // Client VAD is not on this server: emulated as the configured silence
  // hangover after the fixture's known speech end. Reported as emulated.
  async endpoint(){await time.sleep(vadHangoverMs);},
  async transcribe(_text,scenario){
   const audio=fixtures[scenario.name];
   if(!audio)throw new Error('no audio fixture for '+scenario.name);
   const form=new FormData();
   form.append('file',new Blob([audio.wav],{type:'audio/wav'}),'turn.wav');form.append('model',a.models.transcribe);form.append('language','en');
   const res=await call('/audio/transcriptions',{method:'POST',body:form},bounds.stt(audio.durationMs),'stt');
   const j=await res.json();return typeof j.text==='string'?j.text:'';
  },
  async moderate({text,stage}){
   const res=await call('/moderations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:a.models.moderation,input:text})},bounds.moderation(),'moderation');
   // Same STRICT mapping as the preview: incomplete results are malformed.
   const r=mapModeration((await res.json())?.results?.[0]);
   if(r&&stage==='input'&&r.flagged===false)cleared.add(text);
   return r;
  },
  async generate(req){
   if(!cleared.has(req.question))throw new PaidBenchRefused(['teacher-before-input-moderation']);
   cleared.delete(req.question);
   const input=JSON.stringify({question:req.question,standards:req.standards.map(s=>({id:s.id,title:s.title,statement:s.statement,scripture:s.scripture,anchor:s.anchor})),history:req.history});
   const body=JSON.stringify({model:a.models.teacher,store:false,instructions:teacherInstructions,input,max_output_tokens:TEACHER_MAX_OUTPUT,text:{format:{type:'json_schema',name:'jeremiah_live_answer',strict:true,schema:TEACHER_SCHEMA}}});
   const reserved=bounds.teacher(Buffer.byteLength(body,'utf8'),TEACHER_MAX_OUTPUT);
   const res=await call('/responses',{method:'POST',headers:{'Content-Type':'application/json'},body},reserved,'teacher');
   const j=await res.json();
   await ledger.reconcile(reserved,bounds.teacherActual(j?.usage),'teacher');
   const txt=j?.output_text??j?.output?.flatMap(o=>o.content||[]).find(c=>c.type==='output_text')?.text;
   try{return JSON.parse(txt);}catch{return {status:'not_covered',answer:'',standardIds:[]};}
  },
  async ttsFirstBytes(text){await synth(text);},
  async cachedScript(text){if(!scriptAudio.has(text))await synth(text);},
  // No speaker on a server: onset = first bytes. Device onset needs the
  // on-phone measurement (see LATENCY.md).
  async deviceOnset(){},
 };
}
export {MOD_CATEGORIES_MAP};
