import {ASK_VERIFIED_LIMIT_MS} from '../../voice-reset/turnBoundary.mjs';
// Owner-only Jeremiah Live voice preview route (assignment #81 7383683310).
// Mounted at /api/jeremiah/live-voice (app/api/jeremiah/live-voice.mjs).
//
// Locks, in order; each fails CLOSED:
//  1. voicePreviewGate: off -> 404 for every request (route looks absent);
//  2. owner only (Basic owner credentials, the owner `verify` session, or a
//     server-verified owner passkey session, #81 7391842487; never
//     deployment protection alone) -> 403;
//  3. readiness: a trusted owner-only, adult, US preview context from
//     server config (JEREMIAH_LIVE_PREVIEW_LOCALE=US; never request data),
//     safety accepted (owner-reviewed scripts AND the committed
//     independent acceptance record), the committed paid approval (owner
//     ref, unexpired, $3 shared cap, approved+verified voice, env prices
//     equal to the approved prices, an expiry no later than the TTS model's
//     retirement, the TTS model not retired), an allowed server-configured voice, API
//     key, teacher model, signing secret -> 503 with fixed codes;
//  4. per-attempt cost reservation against the cumulative trial ledger and
//     the pilot paid budget (voiceLedger.mjs) -> 429 when exhausted.
// Only then is a provider called. If the provider rejects the configured
// voice, that turn keeps its approved captions with no audio and the
// instance refuses further turns ('voice-rejected'): never another voice.
// Streaming: a request with `Accept: application/x-ndjson` receives
//   {"type":"meta",turnId,captions}   only once the speech channel redeemed
//   {"type":"audio",b64}...           the authorization; TTS bytes as they come
//   {"type":"done",...}               token, decision, timing (no audio)
// or a plain JSON body when nothing was authorized to speak.
// `status` (GET) is free and only reports.
// Responses carry fixed reason codes; logs carry no audio, words or keys.
import {mp4AudioBound} from './audioBound.mjs';
import {readAudioBody} from '../../../server/practiceTranscribeHandler.mjs';
import {sendJson} from '../../../server/httpUtils.mjs';
import {SCRIPT_REVIEW} from '../safety/scripts.mjs';
import {trustedPreviewContext,previewContextBlockers} from '../safety/previewContext.mjs';
import {VOICE_SAFETY_ACCEPTANCE,privateTestForPreview,ownerPrivateTestBlockers,voiceRouteAcceptance} from './acceptance.mjs';
import {voicePreviewPaidApproval,paidApprovalBlockers,configuredVoice} from './paidApproval.mjs';
import {isModelRetired,approvalOutlivesModel} from '../../../server/modelRetirement.mjs';
import {VOICE_BOUNDS,VOICE_LEDGER,createVoiceLedger,ledgerSnapshot,parsePricing} from './voiceLedger.mjs';
import {VOICE_MODELS,createTranscriber,createModerator,createTeacher,createSpeaker} from './voiceAdapters.mjs';
import {createVoicePipeline} from './voicePipeline.mjs';
import {sealSession,openSession,newSessionId} from './sessionToken.mjs';
import {resolveSurface,restoreSurface,surfaceAvailability,typedTranscript,TYPED_TURN_LIMITS} from '../safety/surfaceContext.mjs';
import {createSessionProgress,readVoiceRejected,reserveSpeech,finishSpeech,newSpeechNonce,speechLockState,readSpeechEpoch} from './durableState.mjs';

// Only fixed reasons go in operational logs. Never include the question,
// the candidate answer, selected standards, or moderation categories.
const VALIDATION_REASONS=new Set([
 'shape','not-covered','length','no-source','source-not-selected','markup-or-link',
 'model-talk','harmful-content','role-boundary','unparsed-reference',
 'unsupported-reference','unsupported-quotation','recall-protected',
]);
const REVIEW_OUTCOMES=new Set(['surface-ineligible','recovery-held','signal-ineligible','no-direct-lesson','uncovered-clause','review-eligible']);
function safetyReviewReason(decision,trace){
 if(decision!=='safety'&&decision!=='safety-continue')return undefined;
 const eligibility=trace?.find(entry=>entry.step==='lesson-review-eligibility')?.result;
 if(REVIEW_OUTCOMES.has(eligibility)){
  if(eligibility!=='review-eligible')return eligibility;
  const {step,result}=trace.at(-1);
  if(step==='teacher')return result==='not-covered'?'review-declined':'review-provider-failure';
  if(step==='validate')return 'review-answer-rejected';
  return 'review-ended';
 }
 if(trace?.some(entry=>entry.step==='safety'))return 'direct-disclosure';
 if(decision==='safety-continue')return 'active-referral';
 return 'unclassified';
}
function refusalReason(decision,trace){
 if(decision!=='deny'&&decision!=='redirect')return undefined;
 const {step,result}=trace?.at(-1)||{};
 switch(step){
  case 'validate':return VALIDATION_REASONS.has(result)?'answer-'+result:'answer-validation';
  case 'teacher':return ['not-covered','timeout','output-limit','incomplete','malformed'].includes(result)?'teacher-'+result:'teacher-error';
  case 'lesson-review-eligibility':
  case 'input-moderation':return 'input-moderation';
  case 'output-moderation':return 'output-moderation';
  case 'retrieval':return 'no-standard-match';
  case 'mixed-topic':return 'mixed-topic';
  case 'input-length':return 'input-length';
  case 'repeat':return 'recall-protected';
  default:return 'routing';
 }
}
const log=fields=>console.info(JSON.stringify({event:'live_voice',...fields}));
const reasonOf=e=>{
 if(['trial_ceiling','voice_not_allowed','tts_voice_rejected','voice_rejection_unverified','voice_synthesis_busy','voice_lock_unconfirmed','voice_lock_recovering','voice_outcome_unconfirmed','voice_rejection_unpersisted','voice_lock_unpersisted','speech_lock_missing','approval_expired','model_not_approved','pricing_not_configured','ledger_misconfigured','missing_api_key','missing_teacher_model','tts_invalid','tts_text','teacher_malformed','blocked'].includes(e?.code))return e.code;
 if(e?.status===429)return 'budget_limit';
 if(e?.name==='OpenAIServiceError'&&/^[a-z_]{1,40}$/.test(String(e.code)))return 'provider_'+e.code;
 if(/^redis_[a-z0-9_]{1,30}$/.test(e?.code||''))return e.code;
 return 'failed';
};

// Configuration readiness (no provider call). Fixed codes only.
export function configBlockers(env){
 const b=[];
 if(!env.OPENAI_API_KEY)b.push('no-api-key');
 const teacher=env.JEREMIAH_OPENAI_MODEL_FAST;
 if(!teacher||!/^[-a-zA-Z0-9._:]{1,100}$/.test(teacher))b.push('no-teacher-model');
 const p=parsePricing(env);
 if(!(p[VOICE_MODELS.transcribe]?.transcriptionUsdPerMinute>0))b.push('no-transcription-price');
 const prof=configuredVoice(env).profile;
 if(!(prof&&p[prof.model]?.[prof.priceKey]>0))b.push('no-tts-price');
 if(prof&&!prof.enforceablePreCallBound)b.push('tts-cost-bound-unenforceable');
 if(!(teacher&&p[teacher]?.inputUsdPerMillion>0&&p[teacher]?.outputUsdPerMillion>0))b.push('no-teacher-price');
 if(!(typeof env.PILOT_SESSION_SECRET==='string'&&env.PILOT_SESSION_SECRET.length>=32))b.push('no-signing-secret');
 if(!configuredVoice(env).allowed)b.push('voice-not-allowed');
 return b;
}

// TTS model retirement (#81 7385780623): never call a retired model, and a
// paid approval may not run past the model's documented shutdown.
export function ttsRetirementBlockers(paidApproval,now=Date.now()){
 const b=[];const model=paidApproval?.models?.tts||configuredVoice().profile.model;
 if(isModelRetired(model,now))b.push('tts-model-retired');
 if(paidApproval?.approved===true&&approvalOutlivesModel({model,expiresAt:paidApproval.expiresAt}))b.push('approval-outlives-tts-model');
 return b;
}

// The `open` body: at most 2 KB of JSON. Vercel may have parsed it already.
async function readSmallJson(req){
 if(req.body&&typeof req.body==='object'&&!Buffer.isBuffer(req.body))return req.body;
 if(typeof req.body==='string')return req.body.trim()?JSON.parse(req.body):null;
 if(req.body===undefined&&typeof req.on!=='function')return null;
 const raw=await readAudioBody(req,2048);
 const t=Buffer.from(raw).toString('utf8').trim();
 return t?JSON.parse(t):null;
}

export function createVoiceRouteHandler({env,gate,isOwner,principalOf=()=>'owner',corpus,request,fetcher=fetch,evalFn,pilotReserve,review=SCRIPT_REVIEW,acceptance=VOICE_SAFETY_ACCEPTANCE,ownerTest=privateTestForPreview(env),paidApproval=voicePreviewPaidApproval(env),now=()=>Date.now(),clock,quietSpeech=false,openingGreeting=false}){
 const scriptAudio=new Map();
 // Set when the provider rejects the configured voice: stops all TTS on this
 // instance until redeploy (no substitution, no repeated paid attempts).
 let voiceRejected=false;
 // Set when this instance could not CONFIRM a speech outcome (the durable
 // lock is then still held for every instance; the owner recovers it).
 // `haltEpoch` is the durable recovery epoch this instance had verified
 // before the halting request. The halt clears ONLY when a NEWER epoch
 // (a completed owner recovery) is read AND the lock is free; otherwise the
 // instance stays halted until it is recycled (Codex #107 7389460202
 // finding 4).
 let speechHalted=null,haltEpoch=null;
 const voice=configuredVoice(env).voice;
 // `context` is minted per request, only after the owner check, from server
 // configuration alone (previewContext.mjs). Request data never feeds it.
 // `surface` (surfaceContext.mjs, #81 7412625248) is resolved by the route
 // from the `open` body and afterwards only from the signed token.
 function build(context,surface=null,recordingBoundMs){
  // The DURABLE voice-rejection marker and the per-voice synthesis lock are
  // checked by the ledger's atomic speech reservation BEFORE any charge, on
  // every TTS attempt and every instance (Codex #105 7388161206 findings 2
  // and 4; Redis unreachable fails closed). This preSend gate only adds the
  // instance's own stop flags.
  const voiceGate=async stage=>{
   if(stage!=='tts')return;
   if(voiceRejected)throw Object.assign(new Error('tts_voice_rejected'),{status:503,code:'tts_voice_rejected'});
   if(speechHalted)throw Object.assign(new Error(speechHalted),{status:503,code:speechHalted});
  };
  const reserve=createVoiceLedger({env,evalFn,pilotReserve,approval:paidApproval,now,recordingBoundMs,preSend:voiceGate,speechReserve:args=>reserveSpeech(evalFn,args)});
  const base={apiKey:env.OPENAI_API_KEY,request,reserve,fetcher,conversationalAsk:surface?.kind==='ask'};
  const lazy=make=>{let fn;return args=>(fn||=make())(args);};
  // Independent acceptance, or the owner's private-test authorization
  // (acceptance.mjs), re-checked for expiry on every request.
  // Conversation mode is on for Ask unless JEREMIAH_LIVE_CONVERSATION=off
  // (kill switch: the classic keyword-first path).
  return createVoicePipeline({corpus,surface,review,acceptance:voiceRouteAcceptance(acceptance,ownerTest,now()),context,clock,scriptAudio,quietSpeech,openingGreeting,
   conversationMode:String(env.JEREMIAH_LIVE_CONVERSATION||'').toLowerCase()!=='off',
   transcribe:lazy(()=>createTranscriber(base)),
   moderate:lazy(()=>createModerator(base)),
   generate:lazy(()=>createTeacher({...base,model:env.JEREMIAH_OPENAI_MODEL_FAST})),
   speak:lazy(()=>createSpeaker({...base,voice,maxChars:VOICE_BOUNDS.ttsMaxChars,newNonce:newSpeechNonce,
    speechLock:{finish:({nonce,outcome})=>finishSpeech(evalFn,{voice,nonce,outcome})}})),
  });
 }
 const payload=(r,token,{withAudio=true}={})=>({ok:true,sessionToken:token,turnId:r.turnId,decision:r.decision,captions:r.captions,
  audio:withAudio&&r.audio?{type:'audio/mpeg',base64:r.audio.toString('base64')}:null,
  speechSource:r.speechSource,scriptId:r.scriptId,sources:r.sources,verseReferences:r.verseReferences,trace:r.trace,heard:r.heard,timing:r.timing});

 // The rejection marker is written by the speaker's atomic finish (marker +
 // lock release in one step). Readiness reads the marker AND the lock on
 // every request: an unconfirmed lock blocks every instance until the owner
 // recovers it (VOICE_PREVIEW.md).
 async function voiceRejectionState(){
  if(voiceRejected)return {state:'rejected',epoch:null};
  const m=await readVoiceRejected(evalFn,voice);
  if(m==='rejected'){voiceRejected=true;return {state:m,epoch:null};}
  if(m!=='clear')return {state:m,epoch:null};
  const epoch=await readSpeechEpoch(evalFn,voice);
  if(epoch===null)return {state:'unknown',epoch:null};
  const l=await speechLockState(evalFn,voice,{now:now()});
  if(speechHalted){
   // Verified recovery: a newer epoch than the one known before the halt,
   // and a free lock with recovery mode ended.
   if(haltEpoch!==null&&epoch>haltEpoch&&l.state==='free'&&l.recovering===false){log({action:'voice',reason:'halt-cleared-by-recovery',epoch});speechHalted=null;haltEpoch=null;}
   else return {state:'halted',epoch};
  }
  const state=l.state==='unknown'?'unknown':l.recovering?'recovering':l.state==='unconfirmed'?'lock-unconfirmed':'clear';
  return {state,epoch};
 }
 const HALT=new Set(['voice_outcome_unconfirmed','voice_rejection_unpersisted','voice_lock_unpersisted','voice_lock_unconfirmed']);
 async function afterSpeech(r,epoch){
  const e=r?.timing?.ttsError;
  if(e==='tts_voice_rejected'){voiceRejected=true;log({action:'voice',status:503,reason:e});return;}
  if(HALT.has(e)){if(!speechHalted)haltEpoch=Number.isSafeInteger(epoch)?epoch:null;speechHalted=e;log({action:'voice',status:503,reason:e});}
 }
 // Ask's authorized standards are re-derived from the manifest on each turn.
 // Keep the signed session header compact as the published catalog grows.
 const sessionSurface=surface=>surface.kind==='ask'?{kind:'ask'}:surface;
 const progress=createSessionProgress({evalFn});
 // NDJSON writer. begin() is only ever called from the speech sink, after
 // the authorization was redeemed (voicePipeline.mjs).
 function streamWriter(res){
  let begun=false,gone=false;
  res.on?.('close',()=>{if(!res.writableFinished)gone=true;});
  const line=o=>{if(gone)return false;res.write(JSON.stringify(o)+'\n');return true;};
  return {
   get begun(){return begun;},
   begin({turnId,captions,decision,heard,verseReferences}){
    if(!begun){begun=true;res.statusCode=200;res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Accel-Buffering','no');res.flushHeaders?.();}
    line({type:'meta',turnId,decision,captions,heard,verseReferences});
   },
   chunk:bytes=>line({type:'audio',b64:Buffer.from(bytes).toString('base64')}),
   done(body){line({type:'done',...body});res.end();},
   fail(reason){line({type:'error',ok:false,reason});res.end();},
  };
 }
 async function respond(res,w,r,token,logFields,epoch){
  await afterSpeech(r,epoch);
  log({...logFields,status:200,decision:r.decision,refusalReason:refusalReason(r.decision,r.trace),safetyReviewReason:safetyReviewReason(r.decision,r.trace),streamed:Boolean(w?.begun),marks:r.timing.marks});
  if(w?.begun)w.done(payload(r,token,{withAudio:false}));else sendJson(res,200,payload(r,token));
 }

 return async function handle(req,res){
  const g=gate(env,req);
  if(!g.enabled){sendJson(res,404,{error:'Not found.'});return;}
  const action=new URL(req.url||'/','http://x').searchParams.get('action')||'';
  if(!isOwner(req)){log({action,status:403});sendJson(res,403,{ok:false,reason:'owner-only'});return;}
  const context=trustedPreviewContext({env,ownerVerified:true});
  const pipeline=build(context);
  const {state:rejection,epoch}=await voiceRejectionState();
  const blockers=[...configBlockers(env),...previewContextBlockers({env,ownerVerified:true}),...pipeline.blockers,...paidApprovalBlockers(paidApproval,{env,now:now()}),...ttsRetirementBlockers(paidApproval,now()),...(rejection==='rejected'?['voice-rejected']:rejection==='unknown'?['voice-rejection-unverified']:rejection==='lock-unconfirmed'?['voice-lock-unconfirmed']:rejection==='recovering'?['voice-lock-recovering']:rejection==='halted'?[speechHalted.replace(/_/g,'-')]:[])];
  if(req.method==='GET'&&action==='status'){
   let ledger=null;try{ledger=await ledgerSnapshot(evalFn);}catch(e){blockers.push(reasonOf(e));}
   // Owner-only: the exact lock value is what ownerRecoverSpeechLock needs.
   const speechLock={...await speechLockState(evalFn,voice,{now:now()}),epoch};
   sendJson(res,200,{ok:true,available:blockers.length===0,blockers,ledger,caps:{usd:g.caps.cents/100,attempts:g.caps.attempts},
    models:{transcribe:VOICE_MODELS.transcribe,moderation:VOICE_MODELS.moderation,teacher:env.JEREMIAH_OPENAI_MODEL_FAST||null,tts:configuredVoice(env).profile?.model||null,ttsBilling:configuredVoice(env).profile?.billing||null,voice,voiceVerified:paidApproval?.voiceVerified===true},
    approval:{approved:paidApproval?.approved===true,expiresAt:paidApproval?.expiresAt||null,capUsd:(paidApproval?.capCents||0)/100},
    // Reported separately: the owner private test is never independent acceptance.
    acceptance:{mode:pipeline.acceptanceMode,independentSafetyAcceptance:acceptance?.independentSafetyAcceptance===true,ownerPrivateTest:pipeline.acceptanceMode==='owner-private-test'?{approvalRef:ownerTest.approvalRef,expiresAt:ownerTest.expiresAt}:null},
    streaming:true,speechLock,
    // Where Live may be offered (Ask / Lessons / Practice); free, no provider call.
    surfaces:surfaceAvailability(corpus),
    limits:{maxRecordingMs:VOICE_BOUNDS.maxRecordingMs,typedMaxChars:TYPED_TURN_LIMITS.maxChars}});
   return;
  }
  if(req.method!=='POST'){sendJson(res,405,{ok:false,reason:'method'});return;}
  if(blockers.length){log({action,status:503,blockers});sendJson(res,503,{ok:false,reason:'not-ready',blockers});return;}
  const principal=principalOf(req);
  const w=/application\/x-ndjson/i.test(String(req.headers?.accept||""))?streamWriter(res):null;
  try{
   if(action==='open'){
    // Surface context from the body: it can only narrow the session, and an
    // unknown or unpublished surface is refused before anything is spent.
    let body={};
    try{const raw=await readSmallJson(req);body=raw===null?{}:raw;}catch{sendJson(res,400,{ok:false,reason:'body'});return;}
    const sv=resolveSurface(body?.surface,{corpus});
    if(!sv.ok){log({action,status:422,reason:sv.reason,detail:sv.detail});sendJson(res,422,{ok:false,reason:sv.reason,detail:sv.detail});return;}
    const sessionId=newSessionId();
    // Durable progression record for this session (Codex #99 finding 1).
    await progress.open(sessionId);
    const r=await build(context,sv.surface).open({sessionId,stream:w,textOnly:sv.surface.kind==='ask'&&body?.textOnly===true});
    const token=sealSession({secret:env.PILOT_SESSION_SECRET,sessionId,principal,state:{...r.state,surface:sessionSurface(sv.surface)}});
    await respond(res,w,r,token,{action},epoch);return;
   }
   if(action==='turn'){
    const s=openSession({secret:env.PILOT_SESSION_SECRET,token:String(req.headers?.['x-live-session']||''),principal});
    if(!s){sendJson(res,401,{ok:false,reason:'session'});return;}
    const turnId=Number(req.headers?.['x-live-turn']);
    const lastDecided=Number.isSafeInteger(s.state?.lastDecided)?s.state.lastDecided:0;
    if(!Number.isSafeInteger(turnId)||turnId<=0||turnId<=lastDecided){sendJson(res,409,{ok:false,reason:'stale-turn'});return;}
    // The session's surface comes only from the signed token, re-checked
    // against the current corpus; a missing or no-longer-published surface
    // ends the session (fail closed, never widened to 'ask').
    const sv=restoreSurface(s.state?.surface,{corpus});
    if(!sv.ok){log({action,status:409,reason:'surface-unavailable'});sendJson(res,409,{ok:false,reason:'surface-unavailable'});return;}
    const type=String(req.headers?.['content-type']||'').split(';')[0].trim().toLowerCase();
    if(type!=='audio/mp4'&&type!=='text/plain'){sendJson(res,415,{ok:false,reason:'type'});return;}
    let audio,text=null,ms=0;
    const privateAsk=sv.surface.kind==='ask'&&acceptance?.independentSafetyAcceptance!==true
     &&ownerPrivateTestBlockers(ownerTest,now()).length===0;
    const recordingLimit=privateAsk?ASK_VERIFIED_LIMIT_MS:VOICE_BOUNDS.maxVerifiedRecordingMs;
    if(type==='text/plain'){
     // Typed turn (optional typing): same session and authorizer.
     let raw;
     try{raw=await readAudioBody(req,TYPED_TURN_LIMITS.maxBytes);}catch(e){sendJson(res,e.status===413?413:400,{ok:false,reason:e.status===413?'too-large':'body'});return;}
     text=typedTranscript(typeof raw==='string'?Buffer.from(raw):raw);
     if(text===null){sendJson(res,422,{ok:false,reason:'typed-text'});return;}
    }else{
     try{audio=await readAudioBody(req,600_000);}catch(e){sendJson(res,e.status===413?413:400,{ok:false,reason:e.status===413?'too-large':'body'});return;}
     // Billable length is bounded from the AUDIO SAMPLES the provider will
     // decode, never from declared metadata (Codex #99 finding 6).
     const bound=mp4AudioBound(audio);
     if(!bound){sendJson(res,422,{ok:false,reason:'duration-unverified'});return;}
     ms=bound.ms;
     if(ms>recordingLimit){sendJson(res,413,{ok:false,reason:'too-long'});return;}
    }
    // Atomic, cross-instance session progression (Codex #99 finding 1): only
    // the LATEST token may continue, and only once. An older token (rolled
    // back past a safety decision) or a concurrent fork is refused.
    const claim=await progress.claim(s.sessionId,{lastDecided,turnId});
    if(claim!=='claimed'){log({action,status:409,reason:claim==='unknown'?'session-unknown':'session-superseded'});sendJson(res,409,{ok:false,reason:claim==='unknown'?'session-unknown':'session-superseded'});return;}
    try{
     const r=await build(context,sv.surface,privateAsk&&ms>VOICE_BOUNDS.maxVerifiedRecordingMs?Math.ceil(ms):undefined).turn({sessionId:s.sessionId,state:s.state,turnId,audio,type,text,stream:w});
     const token=sealSession({secret:env.PILOT_SESSION_SECRET,sessionId:s.sessionId,principal,state:{...r.state,surface:sessionSurface(sv.surface)}});
     await respond(res,w,r,token,{action,ms,typed:text!==null,surface:sv.surface.kind},epoch);
    }catch(e){
     // Undo the claim ONLY when nothing was decided (transcription failed
     // before the authorizer ran); otherwise the session stays advanced and
     // the learner must reopen (fail closed: no safety state is lost).
     if(e?.beforeDecision===true)await progress.release(s.sessionId,{turnId,lastDecided});
     throw e;
    }finally{audio=null;}
    return;
   }
   sendJson(res,400,{ok:false,reason:'unknown-action'});
  }catch(e){
   const reason=reasonOf(e);
   log({action,status:e?.status===429?429:503,reason});
   if(w?.begun){w.fail(reason);return;}
   sendJson(res,e?.status===429?429:503,{ok:false,reason});
  }
 };
}
