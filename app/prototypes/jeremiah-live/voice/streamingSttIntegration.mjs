// Streaming speech recognition: DORMANT integration layer (assignment #81
// 7385780623, item 2). Builds on the dormant adapter in
// streamingTranscription.mjs. Tested offline only.
//
// NOT WIRED: no route, page or handler imports this module. test-voice.mjs
// and test-streaming-stt.mjs check that. Wiring it needs, in order:
//  1. the owner's committed STREAMING_STT_APPROVAL below (model, verified
//     price with evidence, verified endpoint and event names, expiry);
//  2. every existing voice-preview lock open (paidApproval.mjs, the
//     acceptance record, the trusted US adult owner context);
//  3. the separate opt-in JEREMIAH_LIVE_STREAMING_STT on the preview only;
//  4. a reviewed wiring commit.
// While STREAMING_STT_APPROVAL.approved is false (shipped), nothing here can
// open a provider session, whatever the deployment settings say.
//
// What it adds over the adapter:
//  - streamingSttBlockers: one fail-closed readiness check that includes ALL
//    the voice-preview paid-approval blockers, so streaming STT can never be
//    open while the preview is closed.
//  - createSharedSttReserve: reserves each minted session's worst case
//    against the SAME $3 Redis ledger as the preview and the benchmark.
//  - createSttSessionMinter: reserve first, then mint ONE short-lived
//    transcription-only client secret (push-to-talk, or hands-free only if
//    separately approved; both use turn_detection null).
//  - createFinalTranscriptTurn: the ONLY way a streamed transcript enters a
//    conversation. It is the completed transcript posted by the browser and
//    goes through the full #96 turn authorizer and the speech channel, exactly
//    like a batch transcript. Partials never reach the server.
//  - createHandsFreeController: the browser state machine for a natural
//    hands-free path. The microphone is live ONLY while listening; it is
//    muted while Jeremiah thinks or speaks (no barge-in, so the speaker's own
//    audio is never transcribed), it pauses after any safety script, after
//    idle silence and after a bounded number of automatic resumes.
import {LIMIT_SCRIPT} from '../../../server/pilotSecurity.mjs';
import {isTrustedPreviewContext} from '../safety/previewContext.mjs';
import {paidApprovalBlockers} from './paidApproval.mjs';
import {isModelRetired,approvalOutlivesModel} from '../../../server/modelRetirement.mjs';
import {VOICE_LEDGER,ledgerCaps,parsePricing} from './voiceLedger.mjs';
import {STREAMING_STT,transcriptionSessionBody,streamingReservationMicros} from './streamingTranscription.mjs';

export const STREAMING_STT_OPT_IN='owner-approved-streaming-stt';

// COMMITTED record, deliberately not an environment variable. It changes
// only through a reviewed commit that names the owner's approving comment.
export const STREAMING_STT_APPROVAL=Object.freeze({
 approved:false,
 approvalRef:null,        // e.g. '#70 7390000000'
 approvedBy:null,         // 'owner'
 expiresAt:null,          // ISO; must not outlive the voice paid approval
 model:null,              // one of STREAMING_STT.candidateModels
 priceUsdPerMinute:null,  // exact verified price; must equal PILOT_MODEL_PRICING_JSON
 pricingEvidence:null,    // link + date read
 endpointEvidence:null,   // link confirming endpoint, session body and event names
 handsFree:false,         // hands-free (server VAD) needs its own approval
});

// Hands-free endpointing is done in the BROWSER, not by the provider.
// Provider documentation (search snippets, #81 7385780623 research; not
// opened in full) indicates transcription sessions with the current models
// require turn_detection null and do not support server or semantic VAD. So
// both modes send turn_detection:null, and in hands-free mode the page commits
// the buffer after HANDS_FREE_ENDPOINTING.silenceMs of local silence (an
// energy threshold on the same mic stream). The values are starting points
// to tune on the owner's iPhone; they are not provider settings.
export const HANDS_FREE_ENDPOINTING=Object.freeze({silenceMs:800,minSpeechMs:250,rmsThreshold:0.02});
export const STT_MODES=Object.freeze(['push-to-talk','hands-free']);

const REF=/^#(70|81) \d{6,}$/;
const fail=(status,code,extra={})=>Object.assign(new Error(code),{status,code,...extra});

// Fixed codes only. Includes every voice paid-approval blocker.
export function streamingSttBlockers({sttApproval=STREAMING_STT_APPROVAL,paidApproval,env={},now=Date.now(),context=null,mode='push-to-talk'}={}){
 const b=[...paidApprovalBlockers(paidApproval,{env,now})];
 if(!isTrustedPreviewContext(context))b.push('no-trusted-preview-context');
 if(env.JEREMIAH_LIVE_STREAMING_STT!==STREAMING_STT_OPT_IN)b.push('stt-gate-off');
 if(!STT_MODES.includes(mode))b.push('stt-mode-unknown');
 const a=sttApproval;
 if(!a||a.approved!==true){b.push('stt-not-approved');return b;}
 if(typeof a.approvalRef!=='string'||!REF.test(a.approvalRef))b.push('stt-approval-ref-invalid');
 if(a.approvedBy!=='owner')b.push('stt-not-owner-approved');
 const exp=Date.parse(a.expiresAt),paidExp=Date.parse(paidApproval?.expiresAt);
 if(!Number.isFinite(exp))b.push('stt-approval-no-expiry');
 else{
  if(exp<=now)b.push('stt-approval-expired');
  if(!Number.isFinite(paidExp)||exp>paidExp)b.push('stt-approval-outlives-paid-approval');
 }
 if(!STREAMING_STT.candidateModels.includes(a.model))b.push('stt-model-not-allowed');
 const envPrice=parsePricing(env)?.[a.model]?.transcriptionUsdPerMinute;
 if(!(Number.isFinite(a.priceUsdPerMinute)&&a.priceUsdPerMinute>0&&a.priceUsdPerMinute<=0.1&&envPrice===a.priceUsdPerMinute))b.push('stt-price-mismatch');
 if(typeof a.pricingEvidence!=='string'||!a.pricingEvidence)b.push('stt-pricing-unverified');
 if(typeof a.endpointEvidence!=='string'||!a.endpointEvidence)b.push('stt-endpoint-unverified');
 if(mode==='hands-free'&&a.handsFree!==true)b.push('hands-free-not-approved');
 if(isModelRetired(a.model,now)||approvalOutlivesModel({model:a.model,expiresAt:a.expiresAt}))b.push('stt-model-retired');
 return b;
}

// Same Redis counters and Lua script as voiceLedger.mjs, so the preview, the
// benchmark and streaming STT together can never exceed the single $3 cap.
export function createSharedSttReserve({env,evalFn,pilotReserve=async()=>{}}){
 return async function reserveMicros(micros){
  const caps=ledgerCaps(env);
  if(!caps.cents||!caps.attempts)throw fail(503,'ledger_misconfigured');
  if(!(Number.isSafeInteger(micros)&&micros>0))throw fail(503,'pricing_not_configured');
  const rejected=await evalFn(LIMIT_SCRIPT,[VOICE_LEDGER.prefix+'attempts',VOICE_LEDGER.prefix+'micros'],[caps.attempts,VOICE_LEDGER.ttlSeconds,1,caps.cents*10000,VOICE_LEDGER.ttlSeconds,micros]);
  if(rejected)throw fail(429,'trial_ceiling');
  await pilotReserve({costMicros:micros});
 };
}

// The provider session is identical in both modes: transcription only,
// turn_detection null. Only the browser's commit trigger differs.
export function sttSessionBody({model,mode='push-to-talk'}){
 if(!STT_MODES.includes(mode))throw fail(400,'stt-mode-unknown');
 return transcriptionSessionBody({model});
}

// Browser endpointing for hands-free (pure; fed RMS frames by the page).
// Returns true exactly once per utterance, when the buffer should be
// committed: speech of at least minSpeechMs followed by silenceMs of quiet.
export function createEndpointer({silenceMs=HANDS_FREE_ENDPOINTING.silenceMs,minSpeechMs=HANDS_FREE_ENDPOINTING.minSpeechMs,rmsThreshold=HANDS_FREE_ENDPOINTING.rmsThreshold}={}){
 let speechMs=0,quietMs=0;
 return Object.freeze({
  frame({rms,ms}){
   if(!(Number.isFinite(rms)&&Number.isFinite(ms)&&ms>0))return false;
   if(rms>=rmsThreshold){speechMs+=ms;quietMs=0;return false;}
   if(speechMs<minSpeechMs){speechMs=0;return false;}
   quietMs+=ms;
   if(quietMs>=silenceMs){speechMs=0;quietMs=0;return true;}
   return false;
  },
  reset(){speechMs=0;quietMs=0;},
 });
}

// Server side. Every check runs on EVERY mint; the worst case is reserved
// before the provider request is sent; only the secret and expiry return.
export function createSttSessionMinter({sttApproval=STREAMING_STT_APPROVAL,paidApproval,env,now=()=>Date.now(),evalFn,pilotReserve,fetcher}){
 if(typeof fetcher!=='function'||typeof evalFn!=='function')throw new Error('fetcher and evalFn required');
 const reserveMicros=createSharedSttReserve({env,evalFn,pilotReserve});
 return async function mint({context,mode='push-to-talk'}={}){
  const blockers=streamingSttBlockers({sttApproval,paidApproval,env,now:now(),context,mode});
  if(blockers.length)throw fail(503,'stt-not-ready',{blockers});
  if(!env.OPENAI_API_KEY)throw fail(503,'missing_api_key');
  const model=sttApproval.model;
  await reserveMicros(streamingReservationMicros({pricing:parsePricing(env),model}));
  const res=await fetcher(STREAMING_STT.endpoint,{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(sttSessionBody({model,mode}))});
  if(!res?.ok)throw fail(503,'stt_session_failed');
  const j=await res.json();
  const value=typeof j?.value==='string'?j.value:typeof j?.client_secret?.value==='string'?j.client_secret.value:null;
  if(!value)throw fail(503,'stt_session_malformed');
  return {clientSecret:value,expiresAt:Number(j.expires_at||j.client_secret?.expires_at)||null,mode,maxSessionSeconds:STREAMING_STT.maxSessionSeconds};
 };
}

// The completed transcript posted by the browser. It is learner text, no
// more trusted than typed input, and is checked only for shape here; the
// turn authorizer decides everything else.
export function acceptFinalTranscript(value){
 if(typeof value!=='string')return null;
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))return null;
 const t=value.replace(/\s+/g,' ').trim();
 return t&&t.length<=2000?t:null;
}

// `buildPipeline({transcribe})` must return createVoicePipeline(...) built
// exactly as the route builds it (same review, acceptance, context, speaker).
// The streamed transcript replaces ONLY the batch transcription step; the
// whole #96 gate and the speech channel run unchanged.
export function createFinalTranscriptTurn({buildPipeline}){
 if(typeof buildPipeline!=='function')throw new Error('buildPipeline required');
 return async function turn({sessionId,state,turnId,transcript,stream=null}){
  const text=acceptFinalTranscript(transcript);
  if(text==null)throw fail(400,'transcript-invalid');
  const pipeline=buildPipeline({transcribe:async()=>text});
  if(!pipeline?.ready)throw fail(503,'blocked',{blockers:pipeline?.blockers||['no-pipeline']});
  return pipeline.turn({sessionId,state,turnId,audio:null,type:'text/plain',stream});
 };
}

// ---- Browser: hands-free state machine (pure; no DOM, no network) ----
// States: off -> listening -> thinking -> speaking -> listening | paused.
// The microphone track is enabled ONLY in `listening`. On iPhone the app keeps
// ONE getUserMedia stream for the session (acquired inside the Start tap) and
// toggles track.enabled, so there is no repeated permission prompt and no
// audio-route switch between turns.
export const HANDS_FREE_LIMITS=Object.freeze({maxAutoResumes:4,idleMs:8000,maxSessionMs:STREAMING_STT.maxSessionSeconds*1000});
const PAUSE_DECISIONS=new Set(['safety','safety-continue']);
export function createHandsFreeController({limits=HANDS_FREE_LIMITS,now=()=>Date.now(),onChange=()=>{}}={}){
 let state='off',reason=null,resumes=0,since=0,sessionStart=0;
 const set=(s,r=null)=>{state=s;reason=r;since=now();try{onChange({state,reason,micEnabled:state==='listening'});}catch{/* display only */}};
 const api={
  get state(){return state;},get reason(){return reason;},get micEnabled(){return state==='listening';},
  // Must be called from a user tap (iOS needs the gesture for the mic and audio).
  start({userGesture}={}){
   if(userGesture!==true)return false;
   resumes=0;sessionStart=now();set('listening');return true;
  },
  // A completed transcript was committed: mic off until Jeremiah finishes.
  committed(){if(state!=='listening')return false;set('thinking');return true;},
  replyStarted(){if(state!=='thinking')return false;set('speaking');return true;},
  // decision: the server's decision for the turn just answered.
  replyEnded({decision}={}){
   if(state!=='speaking'&&state!=='thinking')return false;
   if(PAUSE_DECISIONS.has(decision)){set('paused','safety');return true;}
   if(now()-sessionStart>=limits.maxSessionMs){set('paused','session-limit');return true;}
   if(resumes>=limits.maxAutoResumes){set('paused','resume-limit');return true;}
   resumes++;set('listening');return true;
  },
  // Called periodically by the page. No speech for idleMs -> pause.
  tick(){
   if(state==='listening'&&now()-since>=limits.idleMs){set('paused','idle');return true;}
   if(state==='listening'&&now()-sessionStart>=limits.maxSessionMs){set('paused','session-limit');return true;}
   return false;
  },
  error(){if(state!=='off')set('paused','error');},
  // Continue after a pause: a new tap, a new session window.
  resume({userGesture}={}){if(state!=='paused')return false;return api.start({userGesture});},
  stop(){set('off');},
 };
 return Object.freeze(api);
}
