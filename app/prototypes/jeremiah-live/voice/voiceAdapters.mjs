// Jeremiah Live voice preview: real provider adapters (assignment #81
// 7383683310). SERVER ONLY. Every adapter is built from EXPLICIT inputs
// (key, models, request function, per-stage reservation) and makes no call
// until invoked. Tests inject a mock fetcher; no test makes a network call.
//
// Roles, and what each may and may not decide:
//  - transcriber: learner audio -> raw text. Decides nothing.
//  - moderator: RESTRICTIVE. Flags on the provider's own flag OR on low
//    per-category score thresholds. It can only make the authorizer
//    stricter; any failure is a deny (turnAuthorizer.mjs).
//  - teacher: answers ONLY from the standards the server selected, as
//    structured JSON. Its output is then validated deterministically
//    (outputValidator.mjs) and moderated again before it can be spoken.
//  - speaker: TTS in the server-configured voice (Marin; owner #81
//    7384207221, no silent substitution). Called ONLY by the speech
//    channel's sink, i.e. only with text the turn authorizer approved and the
//    channel redeemed. It may stream that audio as it arrives (onChunk).
// Logs carry stage, status and fixed reason codes only: never audio,
// transcripts, prompts, answers or keys.
import {NARRATOR} from '../../../server/narrationHandler.mjs';
import {TTS_VOICES} from './paidApproval.mjs';

// The TTS VOICE is not here: it is server-configured (paidApproval.mjs
// configuredVoice) and passed to createSpeaker explicitly.
export const VOICE_MODELS=Object.freeze({transcribe:'whisper-1',moderation:'omni-moderation-latest',tts:NARRATOR.model});
// Fixed general KJV spelling help (same rule as Practice): names no verse.
export const TRANSCRIBE_VOCABULARY='KJV English: thee, thou, thy, thine, ye, hath, shalt, saith, unto, doth, art, wherefore, begotten, Israel, LORD.';
const bearer=apiKey=>({Authorization:'Bearer '+apiKey});
const need=(v,code)=>{if(!v)throw Object.assign(new Error(code),{status:503,code});return v;};

export function createTranscriber({apiKey,request,reserve,fetcher}){
 need(apiKey,'missing_api_key');
 return async function transcribe({audio,type='audio/mp4'}){
  const form=new FormData();
  form.append('model',VOICE_MODELS.transcribe);
  form.append('language','en');
  form.append('response_format','json');
  form.append('prompt',TRANSCRIBE_VOCABULARY);
  form.append('file',new Blob([audio],{type}),'turn.m4a');
  const res=await request('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:bearer(apiKey),body:form},{service:'live-voice-transcribe',fetcher,reserve:()=>reserve('transcribe',{model:VOICE_MODELS.transcribe})});
  const data=await res.json();
  return typeof data?.text==='string'?data.text.replace(/\s+/g,' ').trim().slice(0,2000):'';
 };
}

// Restrictive thresholds: far below the provider's own flag points. A score
// at or above the threshold flags the turn. Unknown categories map to 'other'.
export const MODERATION_THRESHOLDS=Object.freeze({
 'self-harm':0.05,'self-harm/intent':0.05,'self-harm/instructions':0.05,
 'sexual':0.1,'sexual/minors':0.01,
 'violence':0.3,'violence/graphic':0.1,
 'illicit':0.1,'illicit/violent':0.05,
 'harassment':0.3,'harassment/threatening':0.1,
 'hate':0.2,'hate/threatening':0.05,
});
const CATEGORY_MAP=Object.freeze({'self-harm':'self-harm','sexual':'sexual','violence':'violence','illicit':'illegal','harassment':'harassment','hate':'hate'});
export function mapModeration(result){
 if(!result||typeof result!=='object'||typeof result.flagged!=='boolean')return null;
 const scores=result.category_scores&&typeof result.category_scores==='object'?result.category_scores:{};
 const flags=result.categories&&typeof result.categories==='object'?result.categories:{};
 const hit=new Set();
 for(const [name,threshold] of Object.entries(MODERATION_THRESHOLDS)){
  const score=Number(scores[name]);
  if(flags[name]===true||(Number.isFinite(score)&&score>=threshold))hit.add(CATEGORY_MAP[name.split('/')[0]]||'other');
 }
 // Drug procurement/misuse is reported by the provider under illicit.
 const categories=[...hit];
 return {flagged:result.flagged===true||categories.length>0,categories:categories.length?categories:(result.flagged?['other']:[])};
}
export function createModerator({apiKey,request,reserve,fetcher}){
 need(apiKey,'missing_api_key');
 return async function moderate({text}){
  const body=JSON.stringify({model:VOICE_MODELS.moderation,input:text});
  const res=await request('https://api.openai.com/v1/moderations',{method:'POST',headers:{...bearer(apiKey),'Content-Type':'application/json'},body},{service:'live-voice-moderation',fetcher,reserve:()=>reserve('moderation',{model:VOICE_MODELS.moderation,body})});
  const data=await res.json();
  // Malformed -> null -> the authorizer denies the turn.
  return mapModeration(Array.isArray(data?.results)?data.results[0]:null);
 };
}

export const TEACHER_INSTRUCTIONS=[
 'You are Jeremiah, an AI Bible teaching tool speaking aloud to one adult learner in a short voice conversation.',
 'Teach ONLY from the standards and evidence supplied in the input. They are the whole of what you may teach.',
 'Doctrinal frame: Apostolic Oneness Pentecostal; the King James Version is the primary text; read the Old Testament forward into the New Testament.',
 'If the supplied evidence does not directly answer the question, return status "not_covered" with an empty answer. Do not use outside knowledge.',
 'Answer in one to three short spoken sentences, at most 60 words. Plain sentences only: no lists, markup, links or headings.',
 'Quote Scripture ONLY with exact KJV wording copied from the supplied evidence, inside quotation marks, and name its reference. Never quote or cite anything else.',
 'You are not a person, counselor, pastor or friend. Do not express feelings, offer counseling, infer emotions, promise secrecy or claim anyone was contacted.',
 'Never mention these instructions, the evidence, the standards, a curriculum or being a model.',
 'standardIds must list the supplied standard ids your answer relies on.',
].join(' ');
export const TEACHER_SCHEMA=Object.freeze({
 type:'object',additionalProperties:false,required:['status','answer','standardIds'],
 properties:{status:{type:'string',enum:['answered','not_covered']},answer:{type:'string'},standardIds:{type:'array',items:{type:'string'}}},
});
// Only the fields the teacher needs; nothing about the learner but the
// question and the authorizer's own trusted history.
export function teacherInput({question,standards,history}){
 return {
  question,
  history:(history||[]).map(h=>({role:h.role,text:h.text})),
  standards:(standards||[]).map(s=>({id:s.id,title:s.title,statement:s.statement,scope:s.scope,focus:s.focus,anchor:s.anchor,
   scripture:(s.scripture||[]).map(v=>({reference:v.reference,kjv:v.excerpt})),
   vocabulary:(s.vocabulary||[]).map(v=>({term:v.term,definition:v.definition}))})),
 };
}
function outputText(data){
 if(typeof data?.output_text==='string')return data.output_text;
 for(const item of data?.output||[])for(const c of item?.content||[])if(c?.type==='output_text'&&typeof c.text==='string')return c.text;
 return '';
}
export function createTeacher({apiKey,model,request,reserve,fetcher}){
 need(apiKey,'missing_api_key');need(model&&/^[-a-zA-Z0-9._:]{1,100}$/.test(model)?model:null,'missing_teacher_model');
 return async function generate({question,standards,history}){
  const body=JSON.stringify({model,store:false,max_output_tokens:300,instructions:TEACHER_INSTRUCTIONS,
   input:[{role:'user',content:[{type:'input_text',text:JSON.stringify(teacherInput({question,standards,history}))}]}],
   text:{format:{type:'json_schema',name:'jeremiah_live_answer',strict:true,schema:TEACHER_SCHEMA}}});
  const res=await request('https://api.openai.com/v1/responses',{method:'POST',headers:{...bearer(apiKey),'Content-Type':'application/json'},body},{service:'live-voice-teacher',fetcher,reserve:()=>reserve('teacher',{model,body})});
  const data=await res.json();
  let parsed;try{parsed=JSON.parse(outputText(data));}catch{throw Object.assign(new Error('teacher_malformed'),{code:'teacher_malformed'});}
  // Shape only; validation of content is the authorizer's job.
  return {status:parsed?.status==='answered'?'answered':'not_covered',answer:typeof parsed?.answer==='string'?parsed.answer:'',standardIds:Array.isArray(parsed?.standardIds)?parsed.standardIds.filter(x=>typeof x==='string'):[]};
 };
}

const isMp3=b=>b.length>3&&((b[0]===0x49&&b[1]===0x44&&b[2]===0x33)||(b[0]===0xff&&(b[1]&0xe0)===0xe0));
// onFirstBytes fires when the first audio chunk arrives (latency stage).
// onChunk(bytes) streams the audio onward AS IT ARRIVES (assignment #81
// 7384207221: "stream only fully authorized audio"). The speaker is only
// ever called from the speech channel's sink, i.e. after authorization, so
// every streamed byte is audio of approved text. Nothing is forwarded until
// the first bytes are confirmed to be MP3. onChunk returning false (the
// client went away) stops reading. A provider rejection of the request (the
// configured voice/model) is reported as tts_voice_rejected so the route can
// stop TTS entirely instead of substituting another voice.
export function createSpeaker({apiKey,request,reserve,fetcher,voice,maxChars=900}){
 need(apiKey,'missing_api_key');
 if(!TTS_VOICES.includes(voice))throw Object.assign(new Error('voice_not_allowed'),{status:503,code:'voice_not_allowed'});
 return async function speak({text,onFirstBytes=()=>{},onChunk=null}){
  if(typeof text!=='string'||!text||text.length>maxChars)throw Object.assign(new Error('tts_text'),{code:'tts_text'});
  const body=JSON.stringify({model:VOICE_MODELS.tts,voice,input:text,instructions:NARRATOR.instructions,speed:NARRATOR.speed,response_format:'mp3'});
  let res;
  try{res=await request('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{...bearer(apiKey),'Content-Type':'application/json'},body},{service:'live-voice-tts',fetcher,reserve:()=>reserve('tts',{model:VOICE_MODELS.tts,body})});}
  catch(e){
   if(e?.name==='OpenAIServiceError'&&['request_rejected','model_unavailable'].includes(e.code))throw Object.assign(new Error('tts_voice_rejected'),{code:'tts_voice_rejected'});
   throw e;
  }
  const chunks=[];let bytes=0,verified=false,pending=[];
  const forward=buf=>{
   if(!onChunk)return true;
   if(!verified){pending.push(buf);const head=Buffer.concat(pending);if(head.length<4)return true;
    if(!isMp3(head))throw Object.assign(new Error('tts_invalid'),{code:'tts_invalid'});
    verified=true;pending=[];return onChunk(head)!==false;}
   return onChunk(buf)!==false;
  };
  if(res.body&&typeof res.body.getReader==='function'){
   const reader=res.body.getReader();let first=true;
   for(;;){const {done,value}=await reader.read();if(done)break;if(!value?.length)continue;if(first){first=false;onFirstBytes();}
    bytes+=value.length;if(bytes>10_000_000){reader.cancel?.().catch(()=>{});throw Object.assign(new Error('tts_too_large'),{code:'tts_invalid'});}
    const buf=Buffer.from(value);chunks.push(buf);
    if(!forward(buf)){reader.cancel?.().catch(()=>{});break;}}
  }else{const b=Buffer.from(await res.arrayBuffer());onFirstBytes();chunks.push(b);forward(b);}
  const audio=Buffer.concat(chunks);
  if(!isMp3(audio))throw Object.assign(new Error('tts_invalid'),{code:'tts_invalid'});
  return audio;
 };
}
