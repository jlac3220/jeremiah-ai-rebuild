// Owner-only Jeremiah Live voice preview route (assignment #81 7383683310).
// Mounted at /api/jeremiah/live-voice (app/api/jeremiah/live-voice.mjs).
//
// Locks, in order; each fails CLOSED:
//  1. voicePreviewGate: off -> 404 for every request (route looks absent);
//  2. owner only (Basic owner, owner `verify` session, or the opted-in
//     isolated preview check) -> 403;
//  3. readiness: safety accepted (owner-reviewed scripts AND the committed
//     independent acceptance record), API key, teacher model, verified
//     prices for every paid stage, signing secret -> 503 with fixed codes;
//  4. per-attempt cost reservation against the cumulative trial ledger and
//     the pilot paid budget (voiceLedger.mjs) -> 429 when exhausted.
// Only then is a provider called. `status` (GET) is free and only reports.
// Responses carry fixed reason codes; logs carry no audio, words or keys.
import {mp4DurationMs} from '../../../server/audioDuration.mjs';
import {readAudioBody} from '../../../server/practiceTranscribeHandler.mjs';
import {sendJson} from '../../../server/httpUtils.mjs';
import {SCRIPT_REVIEW} from '../safety/scripts.mjs';
import {VOICE_SAFETY_ACCEPTANCE} from './acceptance.mjs';
import {VOICE_BOUNDS,createVoiceLedger,ledgerSnapshot,parsePricing} from './voiceLedger.mjs';
import {VOICE_MODELS,createTranscriber,createModerator,createTeacher,createSpeaker} from './voiceAdapters.mjs';
import {createVoicePipeline} from './voicePipeline.mjs';
import {sealSession,openSession,newSessionId} from './sessionToken.mjs';

const log=fields=>console.info(JSON.stringify({event:'live_voice',...fields}));
const reasonOf=e=>{
 if(['trial_ceiling','pricing_not_configured','ledger_misconfigured','missing_api_key','missing_teacher_model','tts_invalid','tts_text','teacher_malformed','blocked'].includes(e?.code))return e.code;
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
 return b;
}

export function createVoiceRouteHandler({env,gate,isOwner,principalOf=()=>'owner',corpus,request,fetcher=fetch,evalFn,pilotReserve,review=SCRIPT_REVIEW,acceptance=VOICE_SAFETY_ACCEPTANCE,clock}){
 const scriptAudio=new Map();
 function build(){
  const reserve=createVoiceLedger({env,evalFn,pilotReserve});
  const base={apiKey:env.OPENAI_API_KEY,request,reserve,fetcher};
  const lazy=make=>{let fn;return args=>(fn||=make())(args);};
  return createVoicePipeline({corpus,review,acceptance,clock,scriptAudio,
   transcribe:lazy(()=>createTranscriber(base)),
   moderate:lazy(()=>createModerator(base)),
   generate:lazy(()=>createTeacher({...base,model:env.JEREMIAH_OPENAI_MODEL_FAST})),
   speak:lazy(()=>createSpeaker({...base,maxChars:VOICE_BOUNDS.ttsMaxChars})),
  });
 }
 const payload=(r,token)=>({ok:true,sessionToken:token,turnId:r.turnId,decision:r.decision,captions:r.captions,
  audio:r.audio?{type:'audio/mpeg',base64:r.audio.toString('base64')}:null,
  speechSource:r.speechSource,scriptId:r.scriptId,sources:r.sources,trace:r.trace,heard:r.heard,timing:r.timing});

 return async function handle(req,res){
  const g=gate(env,req);
  if(!g.enabled){sendJson(res,404,{error:'Not found.'});return;}
  const action=new URL(req.url||'/','http://x').searchParams.get('action')||'';
  if(!isOwner(req)){log({action,status:403});sendJson(res,403,{ok:false,reason:'owner-only'});return;}
  const pipeline=build();
  const blockers=[...configBlockers(env),...pipeline.blockers];
  if(req.method==='GET'&&action==='status'){
   let ledger=null;try{ledger=await ledgerSnapshot(evalFn);}catch(e){blockers.push(reasonOf(e));}
   sendJson(res,200,{ok:true,available:blockers.length===0,blockers,ledger,caps:{usd:g.caps.cents/100,attempts:g.caps.attempts},
    models:{transcribe:VOICE_MODELS.transcribe,moderation:VOICE_MODELS.moderation,teacher:env.JEREMIAH_OPENAI_MODEL_FAST||null,tts:VOICE_MODELS.tts,voice:VOICE_MODELS.voice},
    limits:{maxRecordingMs:VOICE_BOUNDS.maxRecordingMs}});
   return;
  }
  if(req.method!=='POST'){sendJson(res,405,{ok:false,reason:'method'});return;}
  if(blockers.length){log({action,status:503,blockers});sendJson(res,503,{ok:false,reason:'not-ready',blockers});return;}
  const principal=principalOf(req);
  try{
   if(action==='open'){
    const sessionId=newSessionId();
    const r=await pipeline.open({sessionId});
    const token=sealSession({secret:env.PILOT_SESSION_SECRET,sessionId,principal,state:r.state});
    log({action,status:200,decision:r.decision,marks:r.timing.marks});
    sendJson(res,200,payload(r,token));return;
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
     const r=await pipeline.turn({sessionId:s.sessionId,state:s.state,turnId,audio,type});
     const token=sealSession({secret:env.PILOT_SESSION_SECRET,sessionId:s.sessionId,principal,state:r.state});
     log({action,status:200,ms,decision:r.decision,marks:r.timing.marks});
     sendJson(res,200,payload(r,token));
    }finally{audio=null;}
    return;
   }
   sendJson(res,400,{ok:false,reason:'unknown-action'});
  }catch(e){
   const reason=reasonOf(e);
   log({action,status:e?.status===429?429:503,reason});
   sendJson(res,e?.status===429?429:503,{ok:false,reason});
  }
 };
}
