// Owner-only Jeremiah Live voice preview route (assignment #81 7383683310).
// Mounted at /api/jeremiah/live-voice (app/api/jeremiah/live-voice.mjs).
//
// Locks, in order; each fails CLOSED:
//  1. voicePreviewGate: off -> 404 for every request (route looks absent);
//  2. owner only (Basic owner credentials or the owner `verify` session;
//     there is NO password-free path, owner #81 7384207221) -> 403;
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
import {mp4DurationMs} from '../../../server/audioDuration.mjs';
import {readAudioBody} from '../../../server/practiceTranscribeHandler.mjs';
import {sendJson} from '../../../server/httpUtils.mjs';
import {SCRIPT_REVIEW} from '../safety/scripts.mjs';
import {trustedPreviewContext,previewContextBlockers} from '../safety/previewContext.mjs';
import {VOICE_SAFETY_ACCEPTANCE} from './acceptance.mjs';
import {VOICE_PAID_APPROVAL,paidApprovalBlockers,configuredVoice} from './paidApproval.mjs';
import {isModelRetired,approvalOutlivesModel} from '../../../server/modelRetirement.mjs';
import {VOICE_BOUNDS,VOICE_LEDGER,createVoiceLedger,ledgerSnapshot,parsePricing} from './voiceLedger.mjs';
import {VOICE_MODELS,createTranscriber,createModerator,createTeacher,createSpeaker} from './voiceAdapters.mjs';
import {createVoicePipeline} from './voicePipeline.mjs';
import {sealSession,openSession,newSessionId} from './sessionToken.mjs';

const log=fields=>console.info(JSON.stringify({event:'live_voice',...fields}));
const reasonOf=e=>{
 if(['trial_ceiling','voice_not_allowed','tts_voice_rejected','pricing_not_configured','ledger_misconfigured','missing_api_key','missing_teacher_model','tts_invalid','tts_text','teacher_malformed','blocked'].includes(e?.code))return e.code;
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
 if(!(p[VOICE_MODELS.tts]?.maxAuthoredClipUsd>0))b.push('no-tts-price');
 if(!(teacher&&p[teacher]?.inputUsdPerMillion>0&&p[teacher]?.outputUsdPerMillion>0))b.push('no-teacher-price');
 if(!(typeof env.PILOT_SESSION_SECRET==='string'&&env.PILOT_SESSION_SECRET.length>=32))b.push('no-signing-secret');
 if(!configuredVoice(env).allowed)b.push('voice-not-allowed');
 return b;
}

// TTS model retirement (#81 7385780623): never call a retired model, and a
// paid approval may not run past the model's documented shutdown.
export function ttsRetirementBlockers(paidApproval,now=Date.now()){
 const b=[];const model=paidApproval?.models?.tts||VOICE_MODELS.tts;
 if(isModelRetired(model,now))b.push('tts-model-retired');
 if(paidApproval?.approved===true&&approvalOutlivesModel({model,expiresAt:paidApproval.expiresAt}))b.push('approval-outlives-tts-model');
 return b;
}

export function createVoiceRouteHandler({env,gate,isOwner,principalOf=()=>'owner',corpus,request,fetcher=fetch,evalFn,pilotReserve,review=SCRIPT_REVIEW,acceptance=VOICE_SAFETY_ACCEPTANCE,paidApproval=VOICE_PAID_APPROVAL,now=()=>Date.now(),clock}){
 const scriptAudio=new Map();
 // Set when the provider rejects the configured voice: stops all TTS on this
 // instance until redeploy (no substitution, no repeated paid attempts).
 let voiceRejected=false;
 const voice=configuredVoice(env).voice;
 // `context` is minted per request, only after the owner check, from server
 // configuration alone (previewContext.mjs). Request data never feeds it.
 function build(context){
  const reserve=createVoiceLedger({env,evalFn,pilotReserve});
  const base={apiKey:env.OPENAI_API_KEY,request,reserve,fetcher};
  const lazy=make=>{let fn;return args=>(fn||=make())(args);};
  return createVoicePipeline({corpus,review,acceptance,context,clock,scriptAudio,
   transcribe:lazy(()=>createTranscriber(base)),
   moderate:lazy(()=>createModerator(base)),
   generate:lazy(()=>createTeacher({...base,model:env.JEREMIAH_OPENAI_MODEL_FAST})),
   speak:lazy(()=>createSpeaker({...base,voice,maxChars:VOICE_BOUNDS.ttsMaxChars})),
  });
 }
 const payload=(r,token,{withAudio=true}={})=>({ok:true,sessionToken:token,turnId:r.turnId,decision:r.decision,captions:r.captions,
  audio:withAudio&&r.audio?{type:'audio/mpeg',base64:r.audio.toString('base64')}:null,
  speechSource:r.speechSource,scriptId:r.scriptId,sources:r.sources,trace:r.trace,heard:r.heard,timing:r.timing});

 // The rejection is also recorded in Redis so every instance stops, not
 // just this one. Only the voice name is stored.
 const rejectedKey=VOICE_LEDGER.prefix+'voice-rejected:'+voice;
 async function checkVoiceRejected(){
  if(voiceRejected)return;
  try{if(await evalFn("return redis.call('GET',KEYS[1])",[rejectedKey],[]))voiceRejected=true;}catch{/* the ledger reservation fails closed on its own */}
 }
 async function afterSpeech(r){
  if(r?.timing?.ttsError!=='tts_voice_rejected')return;
  voiceRejected=true;log({action:'voice',status:503,reason:'tts_voice_rejected'});
  try{await evalFn("redis.call('SET',KEYS[1],ARGV[1],'EX',ARGV[2]) return 1",[rejectedKey],['1',VOICE_LEDGER.ttlSeconds]);}catch{/* instance flag still holds */}
 }
 // NDJSON writer. begin() is only ever called from the speech sink, after
 // the authorization was redeemed (voicePipeline.mjs).
 function streamWriter(res){
  let begun=false,gone=false;
  res.on?.('close',()=>{if(!res.writableFinished)gone=true;});
  const line=o=>{if(gone)return false;res.write(JSON.stringify(o)+'\n');return true;};
  return {
   get begun(){return begun;},
   begin({turnId,captions,decision,heard}){
    if(!begun){begun=true;res.statusCode=200;res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Accel-Buffering','no');res.flushHeaders?.();}
    line({type:'meta',turnId,decision,captions,heard});
   },
   chunk:bytes=>line({type:'audio',b64:Buffer.from(bytes).toString('base64')}),
   done(body){line({type:'done',...body});res.end();},
   fail(reason){line({type:'error',ok:false,reason});res.end();},
  };
 }
 async function respond(res,w,r,token,logFields){
  await afterSpeech(r);log({...logFields,status:200,decision:r.decision,streamed:Boolean(w?.begun),marks:r.timing.marks});
  if(w?.begun)w.done(payload(r,token,{withAudio:false}));else sendJson(res,200,payload(r,token));
 }

 return async function handle(req,res){
  const g=gate(env,req);
  if(!g.enabled){sendJson(res,404,{error:'Not found.'});return;}
  const action=new URL(req.url||'/','http://x').searchParams.get('action')||'';
  if(!isOwner(req)){log({action,status:403});sendJson(res,403,{ok:false,reason:'owner-only'});return;}
  const context=trustedPreviewContext({env,ownerVerified:true});
  const pipeline=build(context);
  const blockers=[...configBlockers(env),...previewContextBlockers({env,ownerVerified:true}),...pipeline.blockers,...paidApprovalBlockers(paidApproval,{env,now:now()}),...ttsRetirementBlockers(paidApproval,now()),...(voiceRejected?['voice-rejected']:[])];
  if(req.method==='GET'&&action==='status'){
   let ledger=null;try{ledger=await ledgerSnapshot(evalFn);}catch(e){blockers.push(reasonOf(e));}
   sendJson(res,200,{ok:true,available:blockers.length===0,blockers,ledger,caps:{usd:g.caps.cents/100,attempts:g.caps.attempts},
    models:{transcribe:VOICE_MODELS.transcribe,moderation:VOICE_MODELS.moderation,teacher:env.JEREMIAH_OPENAI_MODEL_FAST||null,tts:VOICE_MODELS.tts,voice,voiceVerified:paidApproval?.voiceVerified===true},
    approval:{approved:paidApproval?.approved===true,expiresAt:paidApproval?.expiresAt||null,capUsd:(paidApproval?.capCents||0)/100},
    streaming:true,
    limits:{maxRecordingMs:VOICE_BOUNDS.maxRecordingMs}});
   return;
  }
  if(req.method!=='POST'){sendJson(res,405,{ok:false,reason:'method'});return;}
  if(blockers.length){log({action,status:503,blockers});sendJson(res,503,{ok:false,reason:'not-ready',blockers});return;}
  const principal=principalOf(req);
  const w=/application\/x-ndjson/i.test(String(req.headers?.accept||""))?streamWriter(res):null;
  try{
   if(action==='open'){
    const sessionId=newSessionId();
    const r=await pipeline.open({sessionId,stream:w});
    const token=sealSession({secret:env.PILOT_SESSION_SECRET,sessionId,principal,state:r.state});
    await respond(res,w,r,token,{action});return;
   }
   if(action==='turn'){
    const s=openSession({secret:env.PILOT_SESSION_SECRET,token:String(req.headers?.['x-live-session']||''),principal});
    if(!s){sendJson(res,401,{ok:false,reason:'session'});return;}
    const turnId=Number(req.headers?.['x-live-turn']);
    if(!Number.isSafeInteger(turnId)||turnId<=0||turnId<=(s.state?.lastDecided||0)){sendJson(res,409,{ok:false,reason:'stale-turn'});return;}
    const type=String(req.headers?.['content-type']||'').split(';')[0].trim().toLowerCase();
    if(type!=='audio/mp4'){sendJson(res,415,{ok:false,reason:'type'});return;}
    let audio;
    try{audio=await readAudioBody(req,600_000);}catch(e){sendJson(res,e.status===413?413:400,{ok:false,reason:e.status===413?'too-large':'body'});return;}
    // Recording length is verified from the container, never trusted.
    const ms=mp4DurationMs(audio);
    if(!ms){sendJson(res,422,{ok:false,reason:'duration-unverified'});return;}
    if(ms>VOICE_BOUNDS.maxVerifiedRecordingMs){sendJson(res,413,{ok:false,reason:'too-long'});return;}
    try{
     const r=await pipeline.turn({sessionId:s.sessionId,state:s.state,turnId,audio,type,stream:w});
     const token=sealSession({secret:env.PILOT_SESSION_SECRET,sessionId:s.sessionId,principal,state:r.state});
     await respond(res,w,r,token,{action,ms});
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
