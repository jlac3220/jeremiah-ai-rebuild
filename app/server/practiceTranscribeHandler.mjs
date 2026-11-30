// POST /api/practice/transcribe — isolated prototype (owner approval, #69
// 7290678852). Turns ONE spoken Practice answer into raw text.
//  - Off unless PRACTICE_TRANSCRIBE_ENABLED=true. Never served on the live
//    pilot host. Requires a valid pilot session where pilot access is enforced.
//  - Body: the raw recording (audio/mp4 or audio/webm), at most 1 MB, and an
//    X-Recording-Ms header of at most 30 000. Nothing else is accepted: no
//    verse, reference or expected text, so the transcript can never be steered
//    toward the KJV wording. Grading runs on the raw transcript, client-side.
//  - Audio is held in memory for this request only, never written to disk,
//    Blob storage or logs. Logs hold bytes, ms, model and status only.
//  - Cost: each call reserves maxMs of audio at the VERIFIED per-minute price
//    (PILOT_MODEL_PRICING_JSON[model].transcriptionUsdPerMinute) against the
//    pilot's paid budget; with no verified price it refuses (503). Separate
//    hard caps: PRACTICE_TRANSCRIBE_MAX_DAILY (default 300, max 300) and
//    PRACTICE_TRANSCRIBE_MAX_PER_SESSION (default 60, max 60).
import {withPilotService,reserveProviderCall,redisEval,LIMIT_SCRIPT,session,pilotEnforced} from './pilotSecurity.mjs';
import {pilotHostname} from './pilotCapabilities.mjs';
import {openAIRequest} from './openaiService.mjs';
import {sendJson} from './httpUtils.mjs';

export const TRANSCRIBE_LIMITS=Object.freeze({maxBytes:1_000_000,maxMs:30_000,minBytes:1_000});
export const TRANSCRIBE_MODELS=Object.freeze(['whisper-1','gpt-4o-mini-transcribe','gpt-4o-transcribe']);
const TYPES=new Map([['audio/mp4','answer.m4a'],['audio/webm','answer.webm']]);
// Fixed, general KJV vocabulary only (spelling help for archaic forms). It
// names no verse and no doctrinal claim; a test keeps every practice line out.
export const TRANSCRIBE_VOCABULARY='KJV English: thee, thou, thy, thine, ye, hath, shalt, saith, unto, doth, art, wherefore, begotten.';

export const transcribeEnabled=(env=process.env)=>env.PRACTICE_TRANSCRIBE_ENABLED==='true';
export function transcribeModel(env=process.env){const m=env.PRACTICE_TRANSCRIBE_MODEL||'whisper-1';return TRANSCRIBE_MODELS.includes(m)?m:null;}
const cap=(env,name,fallback,max)=>{const v=env[name];if(v===undefined||v==='')return fallback;const n=Number(v);return Number.isSafeInteger(n)&&n>0?Math.min(n,max):null;};

// Conservative reservation in micro-dollars: the full 30 s cap, rounded up.
export function transcriptionReservation(model,env=process.env){
 let price;try{price=JSON.parse(env.PILOT_MODEL_PRICING_JSON||'{}')[model]?.transcriptionUsdPerMinute;}catch{/* invalid JSON */}
 if(!(Number.isFinite(price)&&price>0&&price<=0.1))throw Object.assign(new Error('Verified transcription pricing is required.'),{status:503,code:'pricing_not_configured'});
 return Math.ceil(price*(TRANSCRIBE_LIMITS.maxMs/60000)*1e6);
}

function mediaType(req){const t=String(req.headers?.['content-type']||'').split(';')[0].trim().toLowerCase();return TYPES.has(t)?t:null;}

export async function readAudioBody(req,maxBytes=TRANSCRIBE_LIMITS.maxBytes){
 const declared=Number(req.headers?.['content-length']);
 if(Number.isFinite(declared)&&declared>maxBytes)throw Object.assign(new Error('too large'),{status:413});
 if(Buffer.isBuffer(req.body))return req.body.length>maxBytes?Promise.reject(Object.assign(new Error('too large'),{status:413})):req.body;
 return new Promise((resolve,reject)=>{
  const chunks=[];let bytes=0,done=false;
  req.on('data',c=>{if(done)return;bytes+=c.length;if(bytes>maxBytes){done=true;chunks.length=0;reject(Object.assign(new Error('too large'),{status:413}));req.destroy?.();return;}chunks.push(c);});
  req.on('end',()=>{if(!done){done=true;resolve(Buffer.concat(chunks));}});
  req.on('error',e=>{if(!done){done=true;reject(e);}});
 });
}

// Separate prototype caps, checked atomically before any provider call.
async function reservePracticeCaps(env,s,evalFn){
 const daily=cap(env,'PRACTICE_TRANSCRIBE_MAX_DAILY',300,300),perSession=cap(env,'PRACTICE_TRANSCRIBE_MAX_PER_SESSION',60,60);
 if(!daily||!perSession)throw Object.assign(new Error('caps misconfigured'),{status:503});
 const day=new Date().toISOString().slice(0,10),prefix='{jeremiah-pilot-v1}:practice-transcribe:';
 const rejected=await evalFn(LIMIT_SCRIPT,[prefix+'day:'+day,prefix+'session:'+(s?.id||'local')],[daily,172800,1,perSession,86400,1]);
 if(rejected)throw Object.assign(new Error('cap'),{status:429});
}

const log=(fields)=>console.info(JSON.stringify({event:'practice_transcribe',...fields}));

export function createTranscribeHandler({env=process.env,fetcher=fetch,evalFn=redisEval,reserve=reserveProviderCall,request=openAIRequest}={}){
 return async function handle(req,res){
  if(pilotHostname(req)){sendJson(res,404,{error:'Not found.'});return;}
  if(req.method!=='POST'){sendJson(res,405,{error:'Method not allowed'});return;}
  if(!transcribeEnabled(env)){sendJson(res,503,{error:'Voice transcription is off.',fallback:'tap'});return;}
  const model=transcribeModel(env);
  if(!model||!env.OPENAI_API_KEY){sendJson(res,503,{error:'Voice transcription is not configured.',fallback:'tap'});return;}
  const type=mediaType(req),ms=Number(req.headers?.['x-recording-ms']);
  if(!type){sendJson(res,415,{error:'Unsupported recording type.'});return;}
  if(!Number.isFinite(ms)||ms<=0||ms>TRANSCRIBE_LIMITS.maxMs){sendJson(res,413,{error:'Recording is too long.'});return;}
  let audio;
  try{audio=await readAudioBody(req);}catch(e){sendJson(res,e.status===413?413:400,{error:e.status===413?'Recording is too large.':'Could not read the recording.'});return;}
  if(audio.length<TRANSCRIBE_LIMITS.minBytes){sendJson(res,400,{error:'Recording is empty.'});return;}
  let cost;
  try{cost=transcriptionReservation(model,env);await reservePracticeCaps(env,pilotEnforced()?session(req):null,evalFn);}
  catch(e){log({status:e.status===429?429:503,bytes:audio.length,ms,model});sendJson(res,e.status===429?429:503,{error:e.status===429?'Voice transcription limit reached. Tap Answer or type.':'Voice transcription is not configured.',fallback:'tap'});return;}
  const form=new FormData();
  form.append('model',model);
  form.append('language','en');
  form.append('response_format','json');
  form.append('prompt',TRANSCRIBE_VOCABULARY);
  form.append('file',new Blob([audio],{type}),TYPES.get(type));
  try{
   const response=await request('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY},body:form},{service:'practice-transcribe',fetcher,reserve:()=>reserve({costMicros:cost})});
   const data=await response.json();
   const text=typeof data?.text==='string'?data.text.replace(/\s+/g,' ').trim().slice(0,2000):'';
   log({status:200,bytes:audio.length,ms,model});
   sendJson(res,200,{text});
  }catch(e){
   log({status:503,bytes:audio.length,ms,model,category:e?.code||'failed'});
   sendJson(res,e?.status===429?429:503,{error:'Voice transcription is temporarily unavailable. Tap Answer or type.',fallback:'tap'});
  }finally{audio=null;}
 };
}

const handler=createTranscribeHandler();
export async function handlePracticeTranscribe(req,res){
 if(pilotHostname(req)){sendJson(res,404,{error:'Not found.'});return;}
 return withPilotService(req,res,'transcribe',()=>handler(req,res));
}
