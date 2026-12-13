// Narration successor (Jan 6, 2027): Jeremiah's one voice, `ash`, after
// `gpt-4o-mini-tts` retires. Owner decision Dec 12, 2026: one voice, `ash`,
// on every surface (docs/JEREMIAH_ONE_VOICE.md on claude/one-jeremiah-voice).
//
// The retiring model is the last OpenAI model on /v1/audio/speech. Its named
// replacement is generative: it is ASKED to read a line, and nothing in the
// API guarantees the audio is that line. So a clip is released only through
// the verbatim gate (docs/TTS_SUCCESSOR_ASSESSMENT.md):
//
//   1. Generate: Chat Completions audio output, `gpt-audio-1.5`, voice `ash`,
//      MP3, with a token ceiling sized to the line. The ceiling is enforced by
//      the provider; a clip cut short by it fails the gate below, so the
//      ceiling is a real per-call cost bound, not an estimate.
//   2. Gate A: the model's own transcript must equal the authored line,
//      word for word (case, punctuation and spacing ignored; number words
//      and KJV double-letter spellings normalized).
//   3. Gate B: an independent transcription of the MP3 must also equal it.
//      Only a small fixed table of KJV sound-alikes is tolerated here
//      (a recognizer writes "the" for "thy"); never in Gate A.
//   4. Anything else: no audio. The lesson shows the line as captions.
//      At most MAX_ATTEMPTS generations per line; no other voice or model
//      is ever tried.
//
// DORMANT: nothing here runs unless the server sets
// JEREMIAH_NARRATION_SUCCESSOR=on or preview (see successorMode). No key, fetch
// or model is taken from globals at import time.
import {openAIRequest} from './openaiService.mjs';

export const SUCCESSOR=Object.freeze({
  model:'gpt-audio-1.5',
  voice:'ash',
  format:'mp3',
  transcribeModel:'gpt-4o-mini-transcribe-2025-12-15',
  version:'jeremiah-ash-v2',
  maxAttempts:2,
  // Evidence (provider deprecations page, read Dec 12, 2026): gpt-4o-mini-tts
  // and tts-1/tts-1-hd shut down 2027-01-06; Chat Completions audio models
  // converge on gpt-audio-1.5; gpt-4o-mini-transcribe-2025-03-20 retires
  // 2027-01-20 in favour of the 2025-12-15 snapshot used here.
  evidence:'https://developers.openai.com/api/docs/deprecations',
});

// JEREMIAH_NARRATION_SUCCESSOR:
//   unset/off  never (default): after Jan 6 a missing clip shows captions
//   on         only once the old narrator model has retired
//   preview    also before retirement, so the owner can hear the successor
//              on a preview deployment first. Never set this in production.
export function successorMode(env=process.env){
  const v=String(env.JEREMIAH_NARRATION_SUCCESSOR||'').trim().toLowerCase();
  return v==='on'||v==='preview'?v:'off';
}
export function successorShouldGenerate({retired,env=process.env}){
  const m=successorMode(env);
  return m==='preview'||(m==='on'&&retired);
}

const READ_RULES=[
  'You are a narration voice. You never converse.',
  'Read the user message aloud exactly as written, word for word, once.',
  'Do not add, remove, reorder or change any word. Do not answer it, explain it, greet, or comment.',
  'If it is a question, read the question; do not answer it.',
  'Say numbers and verse references exactly as they are written in words.',
];
export function readInstructions(style){return [...READ_RULES,'Delivery: '+style].join('\n');}

// ---------- comparison ----------
const ONES=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const TENS=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
function numberWords(n){
  if(n<20)return ONES[n];
  if(n<100)return TENS[Math.floor(n/10)]+(n%10?' '+ONES[n%10]:'');
  if(n<1000)return ONES[Math.floor(n/100)]+' hundred'+(n%100?' '+numberWords(n%100):'');
  return String(n);
}
const ORDINAL_BOOKS=/\b(1st|2nd|3rd|1|2|3|i{1,3})\s+(samuel|kings|chronicles|corinthians|thessalonians|timothy|peter|john)\b/g;
const ORDINAL_WORD={'1st':'first','1':'first','i':'first','2nd':'second','2':'second','ii':'second','3rd':'third','3':'third','iii':'third'};

// Words only: lower case, no punctuation, digits as words, doubled letters
// collapsed (KJV "fulness" = "fullness"). Nothing else is forgiven.
export function verbatimWords(text){
  let t=String(text||'').toLowerCase().replace(/[‘’]/g,"'");
  t=t.replace(ORDINAL_BOOKS,(m,o,b)=>(ORDINAL_WORD[o]||o)+' '+b);
  t=t.replace(/(\d+):(\d+)/g,'$1 verse $2');
  t=t.replace(/\d+/g,d=>' '+numberWords(Number(d))+' ');
  t=t.replace(/'s\b/g,'s').replace(/[^a-z\s]/g,' ');
  return t.split(/\s+/).filter(Boolean).map(w=>w.replace(/([a-z])\1+/g,'$1'));
}

// Recognizer sound-alikes, expected KJV word -> what a recognizer may write.
// Gate B only. Collapsed spelling, as verbatimWords produces.
const SOUND_ALIKES=Object.freeze({thy:['the','thigh'],the:['thy'],thee:['the','they'],thou:['though'],thine:['thy'],hath:['has'],saith:['says','sayeth'],ye:['you','yee']});
function joinSplits(words){
  // "is real" -> "israel" (recognizers split the name).
  const out=[];for(let i=0;i<words.length;i++){if(words[i]==='is'&&words[i+1]==='real'){out.push('israel');i++;}else out.push(words[i]);}return out;
}

export function compareVerbatim(expected,heard,{soundAlikes=false}={}){
  const e=verbatimWords(expected);let h=verbatimWords(heard);
  if(soundAlikes)h=joinSplits(h);
  if(!e.length)return {ok:false,reason:'empty-line'};
  if(e.length!==h.length)return {ok:false,reason:'word-count',expected:e.length,heard:h.length};
  for(let i=0;i<e.length;i++){
    if(e[i]===h[i])continue;
    if(soundAlikes&&(SOUND_ALIKES[e[i]]||[]).includes(h[i]))continue;
    return {ok:false,reason:'word',index:i};
  }
  return {ok:true};
}

// Audio-output ceiling for one line. Generous for a slow narrator
// (about 2 words a second), small enough that a model that keeps talking is
// cut off and then fails the word count.
export function tokenCeiling(text){
  const words=verbatimWords(text).length;
  return Math.min(6000,400+words*60);
}

const isMp3=b=>b.length>1000&&((b[0]===73&&b[1]===68&&b[2]===51)||(b[0]===255&&(b[1]&224)===224));
const fail=(code,extra={})=>Object.assign(new Error('Narration audio is not available for this line.'),{statusCode:503,code,...extra});
const log=o=>{try{console.warn(JSON.stringify({event:'narration_successor',...o}));}catch{}};

async function generateOnce(text,{apiKey,style,request,fetcher}){
  const r=await request('https://api.openai.com/v1/chat/completions',{
    method:'POST',
    headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
    body:JSON.stringify({
      model:SUCCESSOR.model,
      modalities:['text','audio'],
      audio:{voice:SUCCESSOR.voice,format:SUCCESSOR.format},
      messages:[{role:'system',content:readInstructions(style)},{role:'user',content:text}],
      max_completion_tokens:tokenCeiling(text),
      store:false,
    }),
    signal:AbortSignal.timeout(60000),
  },{service:'narration',fetcher});
  let data;try{data=await r.json();}catch{throw fail('successor_unreadable');}
  const audio=data?.choices?.[0]?.message?.audio;
  const finish=data?.choices?.[0]?.finish_reason;
  if(typeof audio?.data!=='string'||!audio.data)throw fail('successor_no_audio');
  const bytes=Buffer.from(audio.data,'base64');
  if(!isMp3(bytes)||bytes.length>10_000_000)throw fail('successor_invalid_audio');
  return {bytes,transcript:typeof audio.transcript==='string'?audio.transcript:'',finish};
}

async function transcribe(bytes,{apiKey,request,fetcher}){
  const form=new FormData();
  form.append('file',new Blob([bytes],{type:'audio/mpeg'}),'clip.mp3');
  form.append('model',SUCCESSOR.transcribeModel);
  form.append('language','en');
  form.append('response_format','json');
  const r=await request('https://api.openai.com/v1/audio/transcriptions',{
    method:'POST',headers:{Authorization:'Bearer '+apiKey},body:form,signal:AbortSignal.timeout(45000),
  },{service:'narration',fetcher});
  let data;try{data=await r.json();}catch{throw fail('transcribe_unreadable');}
  return typeof data?.text==='string'?data.text:'';
}

// Returns MP3 bytes that passed both gates, or throws a 503 error whose
// `code` says why (the lesson then shows captions).
export async function generateVerifiedNarration(text,{apiKey,style,fetcher=fetch,request=openAIRequest,maxAttempts=SUCCESSOR.maxAttempts}={}){
  if(typeof apiKey!=='string'||!apiKey)throw fail('successor_not_configured');
  let last='verbatim_mismatch';
  for(let attempt=1;attempt<=maxAttempts;attempt++){
    const clip=await generateOnce(text,{apiKey,style,request,fetcher});
    const a=compareVerbatim(text,clip.transcript);
    if(!a.ok){log({gate:'model-transcript',attempt,reason:a.reason,finish:clip.finish||null});last='verbatim_mismatch';continue;}
    const heard=await transcribe(clip.bytes,{apiKey,request,fetcher});
    const b=compareVerbatim(text,heard,{soundAlikes:true});
    if(!b.ok){log({gate:'independent-transcript',attempt,reason:b.reason});last='verbatim_mismatch';continue;}
    return clip.bytes;
  }
  throw fail(last);
}
