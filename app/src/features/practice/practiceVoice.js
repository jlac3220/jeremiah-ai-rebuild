// Browser adapters for Practice with Jeremiah.
// speak: plays the fixed server-produced Ash clip for an allow-listed line.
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

export function createAshSpeaker({Audio=globalThis.Audio}={}){
 return function speak(line,{signal}={}){
  if(typeof Audio!=='function')return wait(readingPause(line),signal).then(()=>'failed');
  return new Promise(resolve=>{
   const audio=new Audio(narrationUrl(line));
   let settled=false;
   const done=result=>{
    if(settled)return;settled=true;
    audio.onended=audio.onerror=null;
    try{audio.pause();audio.removeAttribute('src');}catch{/* already released */}
    if(result==='failed'&&!signal?.aborted)wait(readingPause(line),signal).then(()=>resolve('failed'));
    else resolve(result);
   };
   audio.onended=()=>done('ended');
   audio.onerror=()=>done('failed');
   signal?.addEventListener('abort',()=>done('ended'),{once:true});
   audio.play()?.catch(()=>done('failed'));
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
