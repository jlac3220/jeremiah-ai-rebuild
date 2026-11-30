// Browser adapters for Practice with Jeremiah.
// speak: plays the fixed Ash clip for an allow-listed line: the static
//   pre-generated file from /practice-audio/ when the manifest lists it
//   (no server, no keys), otherwise the narration endpoint,
//   on one audio element unlocked by the Start tap (see primeAudio).
//   Never the device's speech voices. If a clip is unavailable (for example,
//   practice narration not yet approved), the line stays on screen and the
//   session continues after a short reading pause.
// listen: ONE utterance per turn through the browser's SpeechRecognition.
//   On-device recognition is required unless browser-service speech is
//   enabled for this build (same policy as OG.1 voice answers). The app never
//   records, stores or uploads audio itself.
import {BROWSER_SPEECH_BY_DEFAULT,probeOnDevice} from '../classroom/useSpeechDictation.js';

const narrationUrl=line=>'/api/jeremiah/narration?text='+encodeURIComponent(line);
const LISTEN_TIMEOUT_MS=12000;
const readingPause=line=>Math.min(6000,1200+String(line).split(/\s+/).length*280);

function wait(ms,signal){
 return new Promise(resolve=>{
  const t=setTimeout(resolve,ms);
  signal?.addEventListener('abort',()=>{clearTimeout(t);resolve();},{once:true});
 });
}

// A tiny silent WAV, played once inside the Start tap. Phones (iOS Safari in
// particular) only let a page play sound after a tap, and a later clip played
// from a timer is refused unless the SAME audio element was unlocked in that
// tap. The speaker reuses this element for every clip.
function silentWav(){
 const n=800,b=new Uint8Array(44+n),v=new DataView(b.buffer);
 const str=(o,t)=>{for(let i=0;i<t.length;i++)b[o+i]=t.charCodeAt(i);};
 str(0,'RIFF');v.setUint32(4,36+n,true);str(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
 v.setUint32(24,8000,true);v.setUint32(28,8000,true);v.setUint16(32,1,true);v.setUint16(34,8,true);str(36,'data');v.setUint32(40,n,true);
 b.fill(128,44);
 let bin='';for(const x of b)bin+=String.fromCharCode(x);
 return 'data:audio/wav;base64,'+btoa(bin);
}

// Call synchronously inside the click handler, before any await.
export function primeAudio(Audio=globalThis.Audio){
 if(typeof Audio!=='function')return null;
 try{const a=new Audio();a.src=silentWav();a.play()?.catch(()=>{/* the clip itself will report */});return a;}catch{return null;}
}

// onStatus reports what happened to Jeremiah's voice, for the visible voice check:
//   'ok' (a clip played) | 'blocked' (the browser refused to play sound)
//   'unavailable' (the server did not send a clip) | 'unsupported'
export function createAshSpeaker({Audio=globalThis.Audio,player=null,onStatus=()=>{},clipUrls=null}={}){
 const urlFor=line=>clipUrls?.get?.(line)||narrationUrl(line);
 return function speak(line,{signal}={}){
  if(!player&&typeof Audio!=='function'){onStatus('unsupported');return wait(readingPause(line),signal).then(()=>'failed');}
  return new Promise(resolve=>{
   const audio=player||new Audio();
   let settled=false;
   const done=result=>{
    if(settled)return;settled=true;
    audio.onended=audio.onerror=null;
    try{audio.pause();audio.removeAttribute('src');}catch{/* already released */}
    if(result==='failed'&&!signal?.aborted)wait(readingPause(line),signal).then(()=>resolve('failed'));
    else resolve(result);
   };
   audio.onended=()=>{onStatus('ok');done('ended');};
   audio.onerror=()=>{onStatus('unavailable');done('failed');};
   signal?.addEventListener('abort',()=>done('ended'),{once:true});
   audio.src=urlFor(line);
   let played;
   try{played=audio.play();}catch(error){played=Promise.reject(error);}
   played?.then(()=>{if(!settled)onStatus('ok');},error=>{if(settled)return;onStatus(error?.name==='NotAllowedError'?'blocked':'unavailable');done('failed');});
  });
 };
}

const recognitionClass=()=>typeof window==='undefined'?null:(window.SpeechRecognition||window.webkitSpeechRecognition||null);

export async function practiceSpeechMode({Recognition=recognitionClass(),allowBrowserService=BROWSER_SPEECH_BY_DEFAULT}={}){
 if(!Recognition)return 'typing';
 if(allowBrowserService)return 'browser-service';
 return await probeOnDevice(Recognition)?'on-device':'typing';
}

export function createUtteranceListener({mode,Recognition=recognitionClass(),timeoutMs=LISTEN_TIMEOUT_MS}){
 return function listen({signal}={}){
  if(!Recognition||mode==='typing')return Promise.resolve({error:'unsupported'});
  return new Promise(resolve=>{
   let rec;
   try{rec=new Recognition();}catch{resolve({error:'unsupported'});return;}
   rec.lang='en-US';rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;
   if(mode==='on-device')rec.processLocally=true;
   let best=null,settled=false;
   const finish=value=>{
    if(settled)return;settled=true;clearTimeout(timer);
    rec.onresult=rec.onerror=rec.onend=null;
    try{rec.abort();}catch{/* already stopped */}
    resolve(value);
   };
   const timer=setTimeout(()=>finish(best||{noSpeech:true}),timeoutMs);
   rec.onresult=e=>{
    const r=e.results?.[e.results.length-1];
    if(r?.isFinal!==false)best={transcript:String(r?.[0]?.transcript||''),confidence:r?.[0]?.confidence};
   };
   rec.onerror=e=>{
    const code=e?.error;
    if(code==='no-speech'||code==='aborted')finish(best||{noSpeech:true});
    else finish({error:code||'failed'});
   };
   rec.onend=()=>finish(best||{noSpeech:true});
   signal?.addEventListener('abort',()=>finish({noSpeech:true}),{once:true});
   try{rec.start();}catch{finish({error:'failed'});}
  });
 };
}

// Keep the screen on while practising (where supported). Web pages cannot
// listen with the screen locked; this prototype never claims they can.
export async function requestWakeLock(){
 try{return await navigator.wakeLock?.request('screen')||null;}catch{return null;}
}

// Earbud play/pause buttons map to Resume/Pause where the platform allows it.
export function bindMediaSession({onPause,onResume}){
 const ms=typeof navigator!=='undefined'?navigator.mediaSession:null;
 if(!ms?.setActionHandler)return ()=>{};
 try{ms.setActionHandler('pause',onPause);ms.setActionHandler('play',onResume);}catch{return ()=>{};}
 return ()=>{try{ms.setActionHandler('pause',null);ms.setActionHandler('play',null);}catch{/* ignore */}};
}
