// Browser adapters for Practice with Jeremiah.
// speak: plays the fixed Ash clip for an allow-listed line: the static
//   pre-generated file from /practice-audio/ when the manifest lists it
//   (no server, no keys), otherwise the narration endpoint,
//   on one audio element unlocked by the Start tap (see primeAudio).
//   Never the device's speech voices. If a clip is unavailable (for example,
//   practice narration not yet approved), the line stays on screen and the
//   session continues after a short reading pause.
// listen: ONE answer per turn through the browser's SpeechRecognition.
//   On-device recognition is required unless browser-service speech is
//   enabled for this build (same policy as OG.1 voice answers). The app never
//   records, stores or uploads audio itself.
import {BROWSER_SPEECH_BY_DEFAULT,probeOnDevice,transcriptFromResults} from '../classroom/useSpeechDictation.js';

const narrationUrl=line=>'/api/jeremiah/narration?text='+encodeURIComponent(line);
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
    try{audio.pause();audio.removeAttribute('src');audio.load?.();}catch{/* already released */}
    if(result==='failed'&&!signal?.aborted)wait(readingPause(line),signal).then(()=>resolve('failed'));
    else resolve(result);
   };
   audio.onended=()=>{onStatus('ok');done('ended');};
   audio.onerror=()=>{onStatus('unavailable');done('failed');};
   signal?.addEventListener('abort',()=>done('ended'),{once:true});
   try{audio.volume=1;}catch{/* read-only on iOS */}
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

// Listener tuned for iPhone Safari as well as desktop (owner device tests,
// Nov 30 2026: desktop works; iPhone answered once, then volume dropped and
// later turns heard nothing). Matches the Classroom dictation that works on
// iPhone: continuous + interim results, and words still marked non-final are
// kept ("Safari can end with words still marked non-final").
//  - The turn ends by stop() (never abort(), which drops pending words) after
//    SILENCE_END_MS of quiet following the last words, or at a time limit that
//    grows with the verse length.
//  - The promise resolves only after the recognizer has ended (onend, or a
//    forced end after FLUSH_MS), so the microphone is released before
//    Jeremiah's next clip plays.
//  - Readiness: if the recognizer starts but no audio arrives within
//    READY_TIMEOUT_MS, the turn returns {error:'not-capturing'} instead of a
//    silent "no speech", so the controller can offer tap-to-answer.
//  - Events from an earlier recognizer are ignored.
//  - onDiag receives event names and timings only: never words, never audio.
export const READY_TIMEOUT_MS=2500;
export const SILENCE_END_MS=1800;
export const FLUSH_MS=1500;
export const listenTimeoutFor=words=>Math.min(30000,8000+600*Math.max(0,Number(words)||0));

export function createUtteranceListener({mode,Recognition=recognitionClass(),timeoutMs=null,readyMs=READY_TIMEOUT_MS,silenceMs=SILENCE_END_MS,flushMs=FLUSH_MS,onDiag=()=>{},now=()=>Date.now()}){
 let turn=0;
 return function listen({signal,expectedWords=0}={}){
  if(!Recognition||mode==='typing')return Promise.resolve({error:'unsupported'});
  const myTurn=++turn;
  return new Promise(resolve=>{
   let rec;
   try{rec=new Recognition();}catch{resolve({error:'unsupported'});return;}
   rec.lang='en-US';rec.continuous=true;rec.interimResults=true;rec.maxAlternatives=1;
   if(mode==='on-device')rec.processLocally=true;
   const t0=now();
   const diag=name=>{try{onDiag(`#${myTurn} ${name} +${now()-t0}ms`);}catch{/* diagnostics are optional */}};
   let heard={finalText:'',pending:''},confidence,captured=false,settled=false,ending=null;
   const timers=new Set();
   const later=(fn,ms)=>{const t=setTimeout(()=>{timers.delete(t);fn();},ms);timers.add(t);return t;};
   let silenceTimer=null,readyTimer=null;
   const outcome=()=>{
    const text=[heard.finalText,heard.pending].filter(Boolean).join(' ').trim();
    if(text)return confidence===undefined?{transcript:text}:{transcript:text,confidence};
    return captured?{noSpeech:true}:{error:'not-capturing'};
   };
   const settle=value=>{
    if(settled)return;settled=true;
    for(const t of timers)clearTimeout(t);timers.clear();
    rec.onstart=rec.onaudiostart=rec.onsoundstart=rec.onspeechstart=rec.onresult=rec.onerror=rec.onend=null;
    diag('done '+(value.error||(value.noSpeech?'no-speech':'words')));
    resolve(value);
   };
   // value: null = use whatever was heard when the recognizer ends.
   const end=(value,{hard=false}={})=>{
    if(settled||ending)return;
    ending={value};
    diag(hard?'abort':'stop');
    try{hard?rec.abort():rec.stop();}catch{/* already ended */}
    later(()=>{diag('forced-end');try{rec.abort();}catch{/* ignore */}settle(ending.value||outcome());},flushMs);
   };
   const markCaptured=name=>()=>{if(settled)return;diag(name);if(!captured){captured=true;if(readyTimer){clearTimeout(readyTimer);timers.delete(readyTimer);readyTimer=null;}}};
   rec.onstart=()=>{
    if(settled)return;diag('start');
    readyTimer=later(()=>{readyTimer=null;if(!captured){diag('not-ready');end({error:'not-capturing'},{hard:true});}},readyMs);
   };
   rec.onaudiostart=markCaptured('audiostart');
   rec.onsoundstart=markCaptured('soundstart');
   rec.onspeechstart=markCaptured('speechstart');
   rec.onresult=e=>{
    if(settled)return;
    markCaptured('result')();
    heard=transcriptFromResults(e.results);
    const last=e.results?.[e.results.length-1];
    if(last?.isFinal&&typeof last?.[0]?.confidence==='number')confidence=last[0].confidence;
    const finals=[...(e.results||[])].filter(r=>r?.isFinal).length;
    diag(`results n=${e.results?.length||0} final=${finals}`);
    if(silenceTimer){clearTimeout(silenceTimer);timers.delete(silenceTimer);}
    if(!ending&&(heard.finalText||heard.pending))silenceTimer=later(()=>end(null),silenceMs);
   };
   rec.onerror=e=>{
    if(settled)return;
    const code=e?.error||'failed';
    diag('error '+code);
    if(code==='aborted')return; // onend follows
    if(code==='no-speech'){if(!ending)ending={value:null};return;} // onend follows
    if(!ending)ending={value:{error:code}};
   };
   rec.onend=()=>{if(settled)return;diag('end');settle(ending?.value||outcome());};
   signal?.addEventListener('abort',()=>{
    if(settled)return;
    diag('cancelled');
    try{rec.abort();}catch{/* ignore */}
    settle({noSpeech:true,cancelled:true});
   },{once:true});
   later(()=>end(null),timeoutMs??listenTimeoutFor(expectedWords));
   try{rec.start();diag('start-called');}catch{diag('start-threw');settle({error:'failed'});}
  });
 };
}

// iPhone audio session (Safari 16.4+ navigator.audioSession, where present).
// Hypothesis from the owner's iPhone test (not yet verified on a device):
// each recognition turn switches the page's audio session to record, which
// lowered clip volume and could leave later turns unable to capture. Holding
// one 'play-and-record' session for the whole practice avoids switching every
// turn; release() restores the previous type when practice pauses or stops.
// Elsewhere (desktop Chrome/Edge) this does nothing.
export function holdPracticeAudioSession(nav=globalThis.navigator){
 const session=nav?.audioSession;
 if(!session||typeof session!=='object'||!('type' in session))return {type:null,release(){}};
 const previous=session.type;
 try{session.type='play-and-record';}catch{return {type:null,release(){}};}
 let released=false;
 return {type:session.type,release(){if(released)return;released=true;try{session.type=previous||'auto';}catch{/* ignore */}}};
}

// Keep the screen on while practicing (where supported). Web pages cannot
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
