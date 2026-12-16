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
// onPlayback reports what the learner should see, per line:
//   'preparing' a clip was asked for but no sound has started yet
//   'speaking'  the media clock is moving (currentTime > 0): sound has begun
//   'text'      the line is shown on screen with no audio (reading pause)
//   'idle'      the line is over (ended, failed, or paused/stopped)
// onDiag receives clip event names and timings only (play, playing, audible,
// ended, error), never the line itself. Timings are ms since speak() was called:
//   'clip play src=mem|net', 'clip playing +Nms', 'clip audible +Nms', 'clip ended +Nms'
// skipClip(): when it returns true the line is shown as text
// and no audio plays (the ?pv=noclip diagnostic for iPhone).
// textOnly(line): when it returns true and no static clip exists for the line
// (for example the reference of a learner-chosen passage, which has no approved
// Ash clip), the line is shown on screen for a reading pause and the server is
// never asked for it. The voice status is left as it was.
// cache: optional createClipCache(); a line whose static clip is in flight is
// awaited (it is the same bytes the network would send), then played from memory.
export function createAshSpeaker({Audio=globalThis.Audio,player=null,onStatus=()=>{},clipUrls=null,onDiag=()=>{},skipClip=()=>false,textOnly=()=>false,onPlayback=()=>{},cache=null,now=()=>Date.now()}={}){
 const urlFor=line=>clipUrls?.get?.(line)||narrationUrl(line);
 const diag=name=>{try{onDiag('clip '+name);}catch{/* optional */}};
 const show=state=>{try{onPlayback(state);}catch{/* optional */}};
 const reading=(line,signal,result)=>{show('text');return wait(readingPause(line),signal).then(()=>{show('idle');return result;});};
 async function sourceFor(line,signal){
  const url=urlFor(line);
  if(!cache||!clipUrls?.get?.(line))return {src:url,from:'net'};
  const mem=cache.peek(url)||(await cache.load(url));
  if(signal?.aborted)return null;
  return mem?{src:mem,from:'mem'}:{src:url,from:'net'};
 }
 return function speak(line,{signal}={}){
  if(skipClip()){diag('skipped');return reading(line,signal,'ended');}
  if(!clipUrls?.get?.(line)&&textOnly(line)){diag('text-only');return reading(line,signal,'ended');}
  if(!player&&typeof Audio!=='function'){onStatus('unsupported');return reading(line,signal,'failed');}
  const t0=now();
  const since=()=>'+'+Math.max(0,now()-t0)+'ms';
  show('preparing');
  return new Promise(resolve=>{
   const audio=player||new Audio();
   let settled=false,audible=false;
   const done=result=>{
    if(settled)return;settled=true;
    audio.onended=audio.onerror=audio.onplaying=audio.ontimeupdate=null;
    try{audio.pause();audio.removeAttribute('src');audio.load?.();}catch{/* already released */}
    show('idle');
    if(result==='failed'&&!signal?.aborted)wait(readingPause(line),signal).then(()=>resolve('failed'));
    else resolve(result);
   };
   const sounding=()=>{if(settled||audible)return;audible=true;diag('audible '+since());show('speaking');};
   signal?.addEventListener('abort',()=>done('ended'),{once:true});
   sourceFor(line,signal).then(source=>{
    if(settled||!source)return;
    audio.onended=()=>{diag('ended '+since());onStatus('ok');done('ended');};
    audio.onerror=()=>{diag('error '+since());onStatus('unavailable');done('failed');};
    audio.onplaying=()=>{if(!settled)diag('playing '+since());};
    // 'playing' can fire before any sound on iOS; the media clock moving is the
    // first reliable sign the learner can hear Jeremiah.
    audio.ontimeupdate=()=>{if(Number(audio.currentTime)>0)sounding();};
    try{audio.volume=1;}catch{/* read-only on iOS */}
    audio.src=source.src;
    let played;
    diag('play src='+source.from+' '+since());
    try{played=audio.play();}catch(error){played=Promise.reject(error);}
    played?.then(()=>{if(!settled)onStatus('ok');},error=>{if(settled)return;onStatus(error?.name==='NotAllowedError'?'blocked':'unavailable');done('failed');});
   });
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
//  - Readiness: if the recognizer starts but no audio arrives within the
//    readiness window, the turn returns {error:'not-capturing'} instead of a
//    silent "no speech", so the controller can offer tap-to-answer.
//    What counts as audio depends on what this browser has shown earlier on
//    this page (iPhone trace on dbb7bad, Nov 30 2026: turn #2 fired
//    'audiostart' at +2 ms and then nothing, so 'audiostart' alone is not
//    proof of a live microphone):
//      'sound'  an earlier turn fired soundstart/speechstart: only those or a
//               result count, within READY_TIMEOUT_MS.
//      'result' an earlier turn produced words but never a sound event: only
//               sound/speech/result count, within RESULT_READY_MS, which
//               leaves room for a learner who is still thinking.
//      'audio'  first turn, nothing known yet: 'audiostart' still counts
//               (unchanged behavior, so a silent first turn stays "no speech").
//  - Events from an earlier recognizer are ignored.
//  - onDiag receives event names and timings only: never words, never audio.
export const READY_TIMEOUT_MS=4000;
export const RESULT_READY_MS=8000;
export const SILENCE_END_MS=1800;
export const FLUSH_MS=1500;
export const listenTimeoutFor=words=>Math.min(30000,8000+600*Math.max(0,Number(words)||0));

export function createUtteranceListener({mode,Recognition=recognitionClass(),timeoutMs=null,readyMs=READY_TIMEOUT_MS,resultReadyMs=RESULT_READY_MS,silenceMs=SILENCE_END_MS,flushMs=FLUSH_MS,onDiag=()=>{},now=()=>Date.now(),sessionType=()=>null}){
 let turn=0,soundEverSeen=false,wordsEverSeen=false;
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
   const policy=soundEverSeen?'sound':wordsEverSeen?'result':'audio';
   const windowMs=policy==='result'?resultReadyMs:readyMs;
   let heard={finalText:'',pending:''},confidence,captured=false,soundThisTurn=false,settled=false,ending=null;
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
    diag('done '+(value.error||(value.noSpeech?'no-speech':'words'))+` sound=${soundThisTurn?'yes':'no'} ready=${policy}`);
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
   // counts: does this event prove a live microphone under this turn's policy?
   const markCaptured=(name,counts=true)=>()=>{
    if(settled)return;diag(name);
    if(name==='soundstart'||name==='speechstart'){soundThisTurn=true;soundEverSeen=true;}
    if(counts&&!captured){captured=true;if(readyTimer){clearTimeout(readyTimer);timers.delete(readyTimer);readyTimer=null;}}
   };
   rec.onstart=()=>{
    if(settled)return;
    let type=null;try{type=sessionType();}catch{/* optional */}
    diag('start'+(type?' as='+type:''));
    readyTimer=later(()=>{readyTimer=null;if(!captured){diag('not-ready');end({error:'not-capturing'},{hard:true});}},windowMs);
   };
   rec.onaudiostart=markCaptured('audiostart',policy==='audio');
   rec.onsoundstart=markCaptured('soundstart');
   rec.onspeechstart=markCaptured('speechstart');
   rec.onresult=e=>{
    if(settled)return;
    markCaptured('result')();
    heard=transcriptFromResults(e.results);
    if(heard.finalText||heard.pending)wordsEverSeen=true;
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

// Diagnostic flags for the iPhone A/B test, read from the page URL:
//   ?pv=noclip  after the first answer, lines are shown as text, no clip plays
//   ?pv=as-off  no audio-session hold
//   ?pv=both    both
export function practiceFlags(search=typeof window==='undefined'?'':window.location.search){
 let pv='';try{pv=new URLSearchParams(search).get('pv')||'';}catch{/* ignore */}
 return {noClip:pv==='noclip'||pv==='both',sessionOff:pv==='as-off'||pv==='both',label:['noclip','as-off','both'].includes(pv)?pv:'default'};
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
