// Transcription-only STREAMING speech recognition: an isolated adapter that
// is DORMANT and was tested only offline (assignment #81 7384207221: the
// owner approved investigating streaming STT; separate hosting or spend
// outside the $3 cap needs its own approval).
//
// NOT WIRED: no route, page or handler imports this module (test-voice.mjs
// checks that). Using it needs an owner decision on the model and its
// verified price, plus a reviewed wiring commit.
//
// Design (findings are in VOICE_PREVIEW.md, "Streaming speech recognition"):
//  - The browser streams microphone audio to a provider realtime session
//    that has the TRANSCRIPTION type, so it returns text only and never model
//    audio or replies. It does this while the learner is still holding Talk.
//    That removes the upload and batch-STT wait after release (#97 mock:
//    about 0.45–0.6 s).
//  - The server only MINTS a short-lived client secret for that session.
//    That keeps it on Vercel functions: there is no socket on our host and so
//    no separate hosting. The provider key never reaches the browser.
//  - Push-to-talk is kept: turn_detection is null, and the browser commits
//    the buffer when Talk is released. Nothing is heard outside Talk.
//  - Partial transcripts are for on-screen display ONLY. Only the completed
//    transcript of the committed buffer is posted to the server, where the
//    #96 turn authorizer handles it exactly like any other learner text. The
//    whole safety gate runs; nothing about speech output changes.
//  - Cost: the server cannot see the streamed audio's duration, so each
//    minted session reserves its worst case up front (maxSessionSeconds ×
//    the verified per-minute price) against the same $3 ledger.
//
// UNVERIFIED from the build sandbox (the provider's docs are unreachable):
// the exact endpoint, body and event names below follow the provider's
// published Realtime transcription interface as of this writing. They must
// be confirmed against current documentation before any wiring.
import {TRANSCRIBE_VOCABULARY} from './voiceAdapters.mjs';

export const STREAMING_STT=Object.freeze({
 endpoint:'https://api.openai.com/v1/realtime/client_secrets',
 candidateModels:Object.freeze(['gpt-4o-mini-transcribe','gpt-4o-transcribe']),
 maxSessionSeconds:60,   // one push-to-talk session; the secret expires with it
 inputFormat:Object.freeze({type:'audio/pcm',rate:24000}),
 status:'investigated; dormant; needs owner approval of model + verified price',
});

export function transcriptionSessionBody({model,language='en',prompt=TRANSCRIBE_VOCABULARY,expiresSeconds=STREAMING_STT.maxSessionSeconds}={}){
 if(!STREAMING_STT.candidateModels.includes(model))throw Object.assign(new Error('stt_model_not_allowed'),{code:'stt_model_not_allowed'});
 return {
  expires_after:{anchor:'created_at',seconds:Math.min(Math.max(10,expiresSeconds|0),STREAMING_STT.maxSessionSeconds)},
  session:{
   type:'transcription',
   audio:{input:{
    format:{...STREAMING_STT.inputFormat},
    noise_reduction:{type:'near_field'},
    transcription:{model,language,prompt},
    turn_detection:null, // push-to-talk: the browser commits on release
   }},
  },
 };
}

// Worst-case reservation in micro-dollars for one minted session.
export function streamingReservationMicros({pricing,model,seconds=STREAMING_STT.maxSessionSeconds}){
 const perMin=pricing?.[model]?.transcriptionUsdPerMinute;
 if(!(Number.isFinite(perMin)&&perMin>0&&perMin<=0.1))throw Object.assign(new Error('pricing_not_configured'),{status:503,code:'pricing_not_configured'});
 return Math.ceil(perMin*1e6*seconds/60);
}

// Server side: mint one short-lived transcription-only client secret. The
// worst-case cost is reserved BEFORE the request is sent. It returns only
// the secret value and its expiry, never the key or the session config.
export function createTranscriptionSessionMinter({apiKey,model,pricing,reserveMicros,fetcher}){
 if(!apiKey)throw Object.assign(new Error('missing_api_key'),{code:'missing_api_key'});
 if(typeof reserveMicros!=='function'||typeof fetcher!=='function')throw new Error('reserveMicros and fetcher required');
 const body=JSON.stringify(transcriptionSessionBody({model}));
 return async function mint(){
  await reserveMicros(streamingReservationMicros({pricing,model}));
  const res=await fetcher(STREAMING_STT.endpoint,{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},body});
  if(!res.ok)throw Object.assign(new Error('stt_session_failed'),{code:'stt_session_failed',status:503});
  const j=await res.json();
  const value=typeof j?.value==='string'?j.value:typeof j?.client_secret?.value==='string'?j.client_secret.value:null;
  if(!value)throw Object.assign(new Error('stt_session_malformed'),{code:'stt_session_malformed',status:503});
  return {clientSecret:value,expiresAt:Number(j.expires_at||j.client_secret?.expires_at)||null};
 };
}

// Browser side: assemble provider events into ONE final transcript per
// committed buffer. Partials go to onPartial (display only). Anything that
// is not a recognised transcription event is ignored, including any model
// audio or response event, which a transcription session should never send.
export function createTranscriptAssembler({onPartial=()=>{}}={}){
 const partial=new Map();let final=null,failed=false;
 return Object.freeze({
  handle(ev){
   if(!ev||typeof ev.type!=='string')return null;
   if(ev.type==='conversation.item.input_audio_transcription.delta'&&typeof ev.delta==='string'){
    const t=(partial.get(ev.item_id)||'')+ev.delta;partial.set(ev.item_id,t);
    try{onPartial(t);}catch{/* display only */}
    return null;
   }
   if(ev.type==='conversation.item.input_audio_transcription.completed'&&typeof ev.transcript==='string'){
    final=ev.transcript.replace(/\s+/g,' ').trim().slice(0,2000);partial.delete(ev.item_id);return {final};
   }
   if(ev.type==='conversation.item.input_audio_transcription.failed'||ev.type==='error'){failed=true;return {failed:true};}
   return null;
  },
  // The only value that may be posted to the server as the learner's turn.
  result:()=>failed?{ok:false}:final==null?{ok:false,pending:true}:{ok:true,transcript:final},
 });
}
