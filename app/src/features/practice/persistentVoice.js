// Persistent-microphone voice path for Practice (isolated prototype; owner
// approval #69 7290678852). Built on the iPhone mic spike that passed 6/6
// (88ff462): the microphone is opened ONCE with consent and kept open for the
// whole session; it is never re-opened per turn, and SpeechRecognition is not
// used on this path. Two interfaces, so a native app can swap either one:
//   VoiceCapture: open() -> Promise<{ok}|{error}>, recordTurn({signal})
//                 -> Promise<{blob,mime,ms,end,speechMs}|{noSpeech}|{error}>,
//                 finishTurn(), close()
//   Transcriber:  transcribe(blob,{ms,mime}) -> Promise<{text}|{error}>
// createCaptureListener() joins them into the controller's listen() contract.
// No recording is kept: each blob is sent once (when transcription is on) and
// dropped. The trace holds event names, levels and timings, never words or audio.
import {CAPTURE_DEFAULTS,FRAME_MS,createEndpointer,rmsOf,toDb} from '../../core/practice/voiceEndpointer.js';

export const AUDIO_CONSTRAINTS=Object.freeze({echoCancellation:true,noiseSuppression:true,autoGainControl:true});
export const TRANSCRIBE_URL='/api/practice/transcribe';

// Call open() synchronously inside the Start tap: the AudioContext is created
// and resumed before any await, as in the spike.
export function createWebVoiceCapture({
 mediaDevices=globalThis.navigator?.mediaDevices,
 AudioContextClass=globalThis.AudioContext||globalThis.webkitAudioContext,
 MediaRecorderClass=globalThis.MediaRecorder,
 setIntervalFn=globalThis.setInterval?.bind(globalThis),clearIntervalFn=globalThis.clearInterval?.bind(globalThis),
 options={},onDiag=()=>{},
}={}){
 const o={...CAPTURE_DEFAULTS,...options};
 let ctx=null,stream=null,analyser=null,buf=null,closed=false,currentEp=null,opening=null,result=null;
 const setEnabled=on=>{try{stream?.getAudioTracks().forEach(t=>{t.enabled=on;});}catch{/* ignore */}};
 const diag=s=>{try{onDiag(s);}catch{/* optional */}};
 const level=()=>{analyser.getFloatTimeDomainData(buf);return toDb(rmsOf(buf));};
 return {
  get isOpen(){return Boolean(stream)&&!closed;},
  get isClosed(){return closed;},
  // The open() outcome once settled ({ok} or {error}); null while asking.
  get result(){return result;},
  // True while the one authorized stream can still be used for a turn.
  get isLive(){return !closed&&Boolean(stream)&&stream.getAudioTracks().some(t=>t.readyState==='live');},
  open(){
   if(opening)return opening;
   if(closed)return Promise.resolve({error:'cancelled'});
   if(!mediaDevices?.getUserMedia||!AudioContextClass||!MediaRecorderClass)return Promise.resolve({error:'unsupported'});
   try{ctx=new AudioContextClass();}catch{return Promise.resolve({error:'unsupported'});}
   const resumed=ctx.resume?.().catch(()=>{});
   opening=(async()=>{
    try{stream=await mediaDevices.getUserMedia({audio:{...AUDIO_CONSTRAINTS}});}
    catch(e){diag('mic open failed '+(e?.name||''));try{if(ctx.state!=='closed')ctx.close();}catch{/* ignore */}return {error:e?.name==='NotAllowedError'?'not-allowed':'audio-capture'};}
    await resumed;await ctx.resume?.().catch(()=>{});
    if(closed){stream.getTracks().forEach(t=>t.stop());return {error:'cancelled'};}
    const tr=stream.getAudioTracks()[0];
    if(tr){tr.onmute=()=>diag('track mute');tr.onunmute=()=>diag('track unmute');tr.onended=()=>diag('track ended');}
    const src=ctx.createMediaStreamSource(stream);
    analyser=ctx.createAnalyser();analyser.fftSize=2048;buf=new Float32Array(analyser.fftSize);src.connect(analyser);
    diag('mic open ctx='+ctx.state);
    return {ok:true};
   })().then(r=>{result=r;return r;});
   return opening;
  },
  async recordTurn({signal}={}){
   if(!stream||closed)return {error:'not-capturing'};
   const tr=stream.getAudioTracks()[0];
   if(!tr||tr.readyState!=='live')return {error:'not-capturing'};
   setEnabled(true); // a turn always captures, even after suspend()
   const ep=createEndpointer(o);currentEp=ep;
   let rec,chunks=[];
   try{rec=new MediaRecorderClass(stream);rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data);};rec.start();}
   catch(e){diag('rec unavailable '+(e?.name||''));return {error:'audio-capture'};}
   diag('rec start track='+tr.readyState+' muted='+tr.muted+' ctx='+ctx.state);
   const onAbort=()=>ep.finish('cancelled');
   signal?.addEventListener('abort',onAbort,{once:true});
   await new Promise(resolve=>{
    const iv=setIntervalFn(()=>{
     if(closed)ep.finish('released');
     if(ep.result||ep.push(level())){clearIntervalFn(iv);resolve();}
    },FRAME_MS);
   });
   signal?.removeEventListener?.('abort',onAbort);
   currentEp=null;
   if(rec.state!=='inactive')await new Promise(r=>{rec.onstop=r;try{rec.stop();}catch{r();}});
   const stats=ep.stats();
   const mime=String(rec.mimeType||'audio/mp4').split(';')[0];
   const blob=new Blob(chunks,{type:mime});chunks=[];
   diag(`rec end ${stats.end} speech=${stats.speechMs}ms first=${stats.firstSpeechMs??'-'}ms peak=${stats.peakDb}dB dur=${stats.durMs}ms bytes=${blob.size}`);
   if(['cancelled','released'].includes(stats.end))return {noSpeech:true,cancelled:true};
   if(stats.end==='no-speech'||stats.speechMs<o.minSpeechMs)return {noSpeech:true};
   return {blob,mime,ms:Math.min(stats.durMs,o.maxMs),end:stats.end,speechMs:stats.speechMs};
  },
  // Pause, 'Read before you try' and typing: the same stream stays authorized
  // but its track is disabled, so no audio is captured and browsers turn the
  // capture indicator off. wake() (inside a tap) enables it again without a
  // new getUserMedia call, so the browser has no reason to ask again.
  suspend(){if(closed)return;currentEp?.finish('released');setEnabled(false);diag('mic suspended');},
  wake(){if(closed)return;setEnabled(true);diag('mic resumed');},
  // The learner's "Done speaking" tap.
  finishTurn(){currentEp?.finish('done-tap');},
  close(){
   if(closed)return;closed=true;
   currentEp?.finish('released');
   try{stream?.getTracks().forEach(t=>t.stop());}catch{/* ignore */}
   try{if(ctx&&ctx.state!=='closed')ctx.close();}catch{/* ignore */}
   diag('mic released');
  },
 };
}

// Sends ONLY the recording and its length: never the verse, reference or
// expected words, so the transcript cannot be steered toward the KJV text.
export function createServerTranscriber({fetcher=globalThis.fetch?.bind(globalThis),url=TRANSCRIBE_URL}={}){
 return {
  async transcribe(blob,{ms,mime}={}){
   if(!blob?.size)return {error:'no-audio'};
   let res;
   try{res=await fetcher(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':mime||blob.type||'audio/mp4','X-Recording-Ms':String(Math.round(ms||0))},body:blob});}
   catch{return {error:'network'};}
   // Status and the server's fixed reason code go into the trace (no words, no secrets).
   const why=async()=>{try{const r=(await res.json())?.reason;return typeof r==='string'&&/^[a-z0-9_]{1,40}$/.test(r)?r:'-';}catch{return '-';}};
   if(res.status===429)return {error:'transcribe-limit',status:429,reason:await why()};
   if(!res.ok)return {error:'transcribe-unavailable',status:res.status,reason:await why()};
   try{const data=await res.json();return typeof data?.text==='string'?{text:data.text}:{error:'transcribe-unavailable'};}
   catch{return {error:'transcribe-unavailable'};}
  },
 };
}

// listen() for the practice controller. Grading runs on the raw transcript.
// onStage('thinking') while the answer is being turned into words, then onStage(null): UI only.
export function createCaptureListener({capture,transcriber,onDiag=()=>{},onStage=()=>{}}){
 let turn=0;
 return async function listen({signal}={}){
  const n=++turn,diag=s=>{try{onDiag('#'+n+' '+s);}catch{/* optional */}};
  const opened=await capture.open();
  if(opened?.error){diag('open '+opened.error);return {error:opened.error};}
  diag('listen');
  const got=await capture.recordTurn({signal});
  if(got.error||got.noSpeech){diag('done '+(got.error||'no-speech'));return got.cancelled?{noSpeech:true,cancelled:true}:got;}
  if(signal?.aborted)return {noSpeech:true,cancelled:true};
  diag('transcribe ms='+got.ms+' bytes='+got.blob.size);
  try{onStage('thinking');}catch{/* optional */}
  let out;
  try{out=await transcriber.transcribe(got.blob,{ms:got.ms,mime:got.mime});}finally{try{onStage(null);}catch{/* optional */}}
  // The learner switched to typing, opened the verse, paused or stopped while
  // the words were on their way: the late result is dropped, never graded.
  if(signal?.aborted){diag('done stale-dropped');return {noSpeech:true,cancelled:true};}
  if(out.error){diag('done '+out.error+(out.status?' status='+out.status+' reason='+(out.reason||'-'):''));return {error:out.error};}
  const text=out.text.trim();
  diag('done '+(text?'words':'no-speech'));
  return text?{transcript:text}:{noSpeech:true};
 };
}

// Turned on per page with ?mic=persistent, or for iPhone/iPad builds with
// VITE_PRACTICE_PERSISTENT_MIC=ios. Off by default everywhere.
export function persistentMicWanted({search=typeof window==='undefined'?'':window.location.search,buildFlag=import.meta.env?.VITE_PRACTICE_PERSISTENT_MIC,ua=globalThis.navigator?.userAgent||'',touchMac=(globalThis.navigator?.maxTouchPoints||0)>1&&/Macintosh/.test(globalThis.navigator?.userAgent||'')}={}){
 let q='';try{q=new URLSearchParams(search).get('mic')||'';}catch{/* ignore */}
 if(q==='off')return false;
 if(q==='persistent')return true;
 return buildFlag==='ios'&&(/iPhone|iPad|iPod/.test(ua)||touchMac);
}
