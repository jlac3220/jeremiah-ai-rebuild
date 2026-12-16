import {useCallback,useEffect,useRef,useState} from 'react';
import {shouldResumeAfterEnd} from '../../shared/voice/turnTaking.js';

// Voice capture policy (owner direction, Nov 29 2026): voice-first, typing
// always available, no new paid service and no new transfer of audio off the
// device without owner approval. Modes, in order of preference:
//  - 'on-device': the browser's SpeechRecognition with processLocally, where
//    the browser confirms an installed on-device English model (Chrome).
//  - 'browser-service': the browser's own SpeechRecognition, which may send
//    audio to the browser vendor (Apple on iPhone Safari, Google in Chrome).
//    This is the only genuine one-tap microphone iPhone Safari offers. It is
//    on by default in preview builds (Vercel VERCEL_ENV=preview, owner
//    direction Nov 30 2026) and in any build with VITE_OG1_BROWSER_SPEECH=true.
//    Production stays off until the owner approves it there. There is no
//    learner-facing switch, query parameter or per-device opt-in.
//  - 'keyboard': the phone keyboard's own microphone (iOS/Android dictation).
//    Jeremiah guides the learner to it; the OS handles the audio, as it
//    already does today.
// Server transcription (recording audio and uploading it to a paid API) is
// deliberately not implemented: it needs owner approval for cost and privacy.
const LANG='en-US';
// Set at build time in vite.config.js; undefined under plain Node (tests).
// eslint-disable-next-line no-undef
export const BROWSER_SPEECH_BY_DEFAULT=typeof __OG1_BROWSER_SPEECH_DEFAULT__!=='undefined'&&__OG1_BROWSER_SPEECH_DEFAULT__===true;

function recognitionClass(){
 if(typeof window==='undefined')return null;
 return window.SpeechRecognition||window.webkitSpeechRecognition||null;
}

export function browserSpeechSupported(){return Boolean(recognitionClass());}

// Probing for an on-device model (SpeechRecognition.available) crashed the
// whole page renderer in Chromium 158 headless, so Jeremiah never probes on
// page load: it reports 'on-device-unknown' and probes only when the learner
// taps Speak, after their draft is already autosaved.
export async function probeOnDevice(Recognition=recognitionClass()){
 if(typeof Recognition?.available!=='function')return false;
 try{return await Recognition.available({langs:[LANG],processLocally:true})==='available';}catch{return false;}
}
export async function detectSpeechMode({allowBrowserService=BROWSER_SPEECH_BY_DEFAULT,probe=false}={}){
 const Recognition=recognitionClass();
 if(!Recognition)return 'keyboard';
 if(allowBrowserService)return 'browser-service';
 if(typeof Recognition.available!=='function')return 'keyboard';
 if(!probe)return 'on-device-unknown';
 return await probeOnDevice(Recognition)?'on-device':'keyboard';
}

export const startsSentence=draft=>{const text=String(draft||'').trim();return !text||/[.!?]["”’)]?$/.test(text);};
export function joinDictation(draft,spoken){
 const text=String(spoken||'').trim();
 if(!text)return draft||'';
 const base=String(draft||'').replace(/\s+$/,'');
 return base?base+' '+text:text.charAt(0).toUpperCase()+text.slice(1);
}

// Rebuild the whole session transcript from every result on each event.
// iPhone Safari re-delivers earlier final results, so appending only "new"
// finals duplicates words; rebuilding from the full list cannot.
export function transcriptFromResults(results){
 let finalText='',pending='';
 for(let i=0;i<(results?.length||0);i++){
  const transcript=String(results[i]?.[0]?.transcript||'');
  if(results[i].isFinal)finalText+=(finalText&&!/^\s/.test(transcript)?' ':'')+transcript;
  else pending+=(pending&&!/^\s/.test(transcript)?' ':'')+transcript;
 }
 return {finalText:finalText.replace(/\s+/g,' ').trim(),pending:pending.replace(/\s+/g,' ').trim()};
}

// Voice-first, never voice-only (owner direction, Nov 30 2026). Jeremiah never
// asks for the microphone until the learner chooses voice, and never decides
// from a device list (a device list is not conclusive before permission).
// Every failure is named, keeps the words so far, and hands over to typing.
export const MIC_ISSUE_MESSAGES={
 denied:'Microphone access is blocked for this site, so you can type instead. Your words are kept. To use voice, allow the microphone in your browser settings and try again.',
 missing:'No working microphone was found, so you can type instead. Your words so far are kept. Connect a microphone and try again if you like.',
 busy:'Another app is using the microphone, so you can type instead. Your words so far are kept. Close that app and try again if you like.',
 unsupported:'Voice answers are not available in this browser, so please type your answer.',
 failed:'Voice stopped working, so you can type instead. Your words so far are kept. You can try voice again.'
};
// getUserMedia DOMException names.
export function classifyMediaError(name){
 if(name==='NotAllowedError'||name==='SecurityError'||name==='PermissionDeniedError')return 'denied';
 if(name==='NotFoundError'||name==='OverconstrainedError'||name==='DevicesNotFoundError')return 'missing';
 if(name==='NotReadableError'||name==='TrackStartError'||name==='AbortError')return 'busy';
 if(name==='TypeError'||name==='NotSupportedError')return 'unsupported';
 return 'failed';
}
// SpeechRecognition error codes. null = not a failure.
export function classifyRecognitionError(code){
 if(code==='aborted'||code==='no-speech')return null;
 if(code==='not-allowed'||code==='service-not-allowed')return 'denied';
 if(code==='audio-capture')return 'missing';
 if(code==='language-not-supported')return 'unsupported';
 return 'failed';
}
export function microphoneCapability(){
 if(typeof window==='undefined')return {recognition:false,media:false,secure:false,touch:false};
 return {recognition:Boolean(recognitionClass()),media:typeof navigator!=='undefined'&&typeof navigator.mediaDevices?.getUserMedia==='function',
  secure:window.isSecureContext!==false,touch:Boolean(window.matchMedia?.('(pointer: coarse)')?.matches)};
}
// Reads the permission without prompting. 'unknown' where unsupported or slow.
export async function microphonePermission(){
 try{
  if(typeof navigator==='undefined'||typeof navigator.permissions?.query!=='function')return 'unknown';
  const result=await Promise.race([navigator.permissions.query({name:'microphone'}),new Promise(resolve=>setTimeout(()=>resolve(null),300))]);
  return result?.state||'unknown';
 }catch{return 'unknown';}
}
// After 'audio-capture', tell "no microphone" from "microphone busy" only when
// permission is already granted, so this never shows a second prompt.
export async function diagnoseAudioCapture(){
 if(await microphonePermission()!=='granted'||!microphoneCapability().media)return 'missing';
 try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});stream.getTracks().forEach(track=>track.stop());return 'failed';}
 catch(error){return classifyMediaError(error?.name);}
}
// Permission before recognition (owner iPhone report, Nov 30 2026): on the
// first tap, Safari showed its microphone prompt while the recognizer had
// already "started". The 2.5 s readiness watchdog then fired during the prompt
// and restarted the recognizer, which (a) could raise the prompt again and
// (b) left a recognizer that never captured, so the learner had to stop and
// tap again. Now, when the microphone is not yet known to be granted, the tap
// first asks for it with getUserMedia (status 'permission', the browser's own
// prompt), releases that stream at once, and only then starts recognition,
// in the same tap. The stream is never kept: nothing records between answers.
// A grant is remembered for this page load so later answers skip the step.
let pageMicGranted=false;
export const resetPageMicGrant=()=>{pageMicGranted=false;};
// Lets Safari hand the audio session back to the recognizer after the
// preflight stream is released (unverified on a real iPhone; harmless elsewhere).
const SETTLE_AFTER_GRANT_MS=200;
const FLUSH_TIMEOUT_MS=1500;
// Safari sometimes never fires onend after stop(); finish locally so the
// textbox never stays locked (seen in the first owner iPhone test).
const FORCE_END_MS=1600;
const MAX_RECORDING_MS=3*60*1000;
// First-tap reliability (owner iPhone retest, Nov 30 2026): Safari can report
// onstart while the microphone is not yet capturing, typically right after a
// permission prompt. "Listening" is shown only once audio actually starts
// (onaudiostart) or words arrive. If neither happens in READY_TIMEOUT_MS the
// recognizer is restarted once, silently; if it still is not ready, it is
// stopped and the learner is told plainly to tap again. Nothing is bypassed:
// any permission prompt is still the browser's own.
export const READY_TIMEOUT_MS=2500;
export const NOT_READY_MESSAGE='The microphone didn’t start. Tap it again to speak.';
// Bound for a recognizer that never fires onstart (armed before start()).
export const START_TIMEOUT_MS=6000;
// Bound for a resumed recognizer to show audio evidence. On timeout the
// answer ends with its words kept, for review or a fresh tap to continue.
export const RESUME_READY_TIMEOUT_MS=4000;
export const STALLED_MESSAGE='The microphone stopped listening. Your words so far are kept: check them below, or tap to continue.';
const detach=recognition=>{recognition.onstart=recognition.onaudiostart=recognition.onspeechstart=recognition.onresult=recognition.onerror=recognition.onend=null;};

// Words heard after the learner taps Stop are trailing speech (a TV, a
// second recitation, talking to someone). Late results may still revise the
// words that were on screen at Stop, but may not add new ones.
export function limitWords(text,limit){
 if(limit===null||limit===undefined)return text;
 const list=String(text||'').trim().split(/\s+/).filter(Boolean);
 return list.slice(0,Math.max(0,limit)).join(' ');
}
const countWords=text=>String(text||'').trim().split(/\s+/).filter(Boolean).length;

// `normalize(raw,{sentenceStart})` returns {text,changes}: contextual
// spelling/punctuation of the words heard (transcriptNormalization.js). It is
// applied only to what the microphone produced, never to typed text.
// `normalizeLive(final,pending,{sentenceStart})` returns {committed,live,held}:
// the same normalization applied while the learner is still speaking, with any
// same-sound word that still depends on words not yet heard held back.
const asIs=raw=>({text:raw,changes:[]});
const liveAsIs=(finalText,pending)=>({committed:finalText,live:pending,held:false});
// `turn` (optional, Jeremiah Communication Engine turn policy, e.g.
// DISCUSSION_TURN): when set, a recognizer the browser ends on its own during
// a pause is resumed so the answer continues, and the learner ends the turn
// with Done/Stop. Without it (default), behaviour is unchanged.
export default function useSpeechDictation({value,onChange,disabled,onTake,onIssue,normalize=asIs,normalizeLive=liveAsIs,turn=null}){
 const [mode,setMode]=useState('detecting');
 const [status,setStatus]=useState('idle');
 const [interim,setInterim]=useState('');
 const [held,setHeld]=useState(false);
 // Re-record (owner direction, Nov 30 2026): a fresh attempt replaces the
 // answer instead of adding to it. The previous answer is kept here until the
 // new attempt produces words; any failure puts it back.
 const restoreRef=useRef(null);
 const failedRef=useRef(false);
 const [recovered,setRecovered]=useState(false);
 const [elapsed,setElapsed]=useState(0);
 const [issue,setIssueState]=useState(null);
 const onIssueRef=useRef(onIssue);
 useEffect(()=>{onIssueRef.current=onIssue;},[onIssue]);
 const setIssue=useCallback(kind=>{setIssueState(kind);if(kind)onIssueRef.current?.(kind);},[]);
 const recognitionRef=useRef(null);
 const draftRef=useRef(value||'');
 const baseRef=useRef('');
 const sessionRef=useRef({finalText:'',pending:''});
 const limitRef=useRef(null);
 const timerRef=useRef(null);
 const forceRef=useRef(null);
 const flushRef=useRef([]);
 const finishRef=useRef(null);
 const readyRef=useRef(null);
 const retriedRef=useRef(false);
 const stoppedRef=useRef(false);
 const beginRef=useRef(null);
 const [notReady,setNotReady]=useState(false);
 // A resumed recognizer that never captured: the answer ended with its words kept.
 const [stalled,setStalled]=useState(false);
 // Lifecycle guards (Codex #81 7358541243): alive while mounted; a start
 // token invalidated by cancel; takes of a multi-segment turn held until the
 // turn ends.
 const aliveRef=useRef(true);
 const startTokenRef=useRef(0);
 const pendingStartRef=useRef(false);
 const attemptHeardRef=useRef(false);
 const pendingTakesRef=useRef([]);
 const clearReady=useCallback(()=>{if(readyRef.current){clearTimeout(readyRef.current);readyRef.current=null;}},[]);
 const onChangeRef=useRef(onChange);
 const onTakeRef=useRef(onTake);
 const normalizeRef=useRef(normalize);
 useEffect(()=>{normalizeRef.current=normalize||asIs;},[normalize]);
 const normalizeLiveRef=useRef(normalizeLive);
 useEffect(()=>{normalizeLiveRef.current=normalizeLive||liveAsIs;},[normalizeLive]);
 const disabledRef=useRef(disabled);
 const turnRef=useRef(turn);
 useEffect(()=>{turnRef.current=turn||null;},[turn]);
 const lastWordsRef=useRef(0);
 const turnStartRef=useRef(0);
 const resumesRef=useRef(0);
 const [resumes,setResumes]=useState(0);
 useEffect(()=>{draftRef.current=value||'';},[value]);
 useEffect(()=>{onChangeRef.current=onChange;},[onChange]);
 useEffect(()=>{onTakeRef.current=onTake;},[onTake]);

 const redetect=useCallback(()=>{let live=true;detectSpeechMode().then(next=>{if(live)setMode(next);});return ()=>{live=false;};},[]);
 useEffect(()=>redetect(),[redetect]);

 const clearTimer=useCallback(()=>{if(timerRef.current){clearInterval(timerRef.current);timerRef.current=null;}if(forceRef.current){clearTimeout(forceRef.current);forceRef.current=null;}},[]);
 const commit=useCallback(text=>{if(disabledRef.current)return;draftRef.current=text;onChangeRef.current?.(text);},[]);
 // A fresh attempt that failed or heard nothing: put the previous answer back.
 const restorePrevious=useCallback(()=>{
  const previous=restoreRef.current;restoreRef.current=null;
  if(previous===null)return false;
  if(draftRef.current!==previous)commit(previous);
  setRecovered(Boolean(previous.trim()));
  return true;
 },[commit]);
 const settle=useCallback(()=>{const waiting=flushRef.current;flushRef.current=[];waiting.forEach(fn=>fn());},[]);
 // A start that is still awaiting permission or the on-device probe has no
 // recognizer yet. Typing, Check, Done, hiding the page, disabling and
 // leaving all invalidate it, so a late permission answer can never open the
 // microphone after the learner has moved on (Codex #81 7358541243, finding 2).
 const cancelPendingStart=useCallback(()=>{
  if(!pendingStartRef.current)return false;
  startTokenRef.current++;pendingStartRef.current=false;
  if(!recognitionRef.current)setStatus(previous=>['permission','starting'].includes(previous)?'idle':previous);
  return true;
 },[]);
 const stop=useCallback(()=>{
  cancelPendingStart();
  const recognition=recognitionRef.current;
  if(!recognition)return;
  stoppedRef.current=true;clearReady();
  setStatus(previous=>['listening','resuming'].includes(previous)?'processing':previous);
  // Recall/default: words heard after Stop are trailing speech and may not be
  // added. A discussion turn instead accepts the recognizer's final tail for
  // the bounded stop flush (FORCE_END_MS), because words spoken just before
  // Done can arrive after it; the learner reviews them before any Check.
  if(limitRef.current===null&&!turnRef.current){const {finalText,pending}=sessionRef.current;limitRef.current=countWords([finalText,pending].filter(Boolean).join(' '));}
  try{recognition.stop();}catch{/* forced below */}
  if(!forceRef.current)forceRef.current=setTimeout(()=>{forceRef.current=null;if(recognitionRef.current===recognition){try{recognition.abort?.();}catch{/* ignore */}finishRef.current?.(recognition);}},FORCE_END_MS);
 },[clearReady,cancelPendingStart]);
 // Stop and wait until the last words are written into the textbox.
 const stopAndFlush=useCallback(()=>new Promise(resolve=>{
  cancelPendingStart();
  if(!recognitionRef.current){resolve();return;}
  flushRef.current.push(resolve);
  stop();
  setTimeout(()=>{const pending=flushRef.current;flushRef.current=[];pending.forEach(fn=>fn());},FLUSH_TIMEOUT_MS+300);
 }),[stop,cancelPendingStart]);
 // Leaving the moment: invalidate any pending start, detach the recognizer's
 // handlers BEFORE aborting (so a following onend cannot resume a recognizer
 // for an unmounted workspace), clear every timer and release waiting flushes
 // (Codex #81 7358541243, finding 1).
 useEffect(()=>{
  aliveRef.current=true;
  return ()=>{
   // eslint-disable-next-line react-hooks/exhaustive-deps -- the token counter is not a DOM ref; bumping the live value is the point
   aliveRef.current=false;startTokenRef.current++;pendingStartRef.current=false;
   const recognition=recognitionRef.current;recognitionRef.current=null;
   clearTimer();clearReady();
   if(recognition){detach(recognition);try{recognition.abort?.();}catch{/* ignore */}}
   settle();
  };
 },[clearTimer,clearReady,settle]);
 useEffect(()=>{disabledRef.current=disabled;if(disabled)stop();},[disabled,stop]);
 // A phone call, app switch or screen lock interrupts listening; keep the words.
 useEffect(()=>{
  if(typeof document==='undefined')return undefined;
  const onHide=()=>{if(document.visibilityState!=='hidden')return;cancelPendingStart();if(recognitionRef.current){failedRef.current=true;stop();}};
  document.addEventListener('visibilitychange',onHide);
  return ()=>document.removeEventListener('visibilitychange',onHide);
 },[stop,cancelPendingStart]);

 // Ends the whole answer turn (every recognizer segment of it). A fresh
 // attempt (Re-record) that failed or heard nothing gives the previous answer
 // back and records no take; otherwise the takes of every segment are
 // published together, only now that the attempt has succeeded
 // (Codex #81 7358541243, finding 6).
 const endTurn=useCallback(({failed})=>{
  clearTimer();clearReady();setInterim('');setHeld(false);
  recognitionRef.current=null;sessionRef.current={finalText:'',pending:''};limitRef.current=null;
  const takes=pendingTakesRef.current;pendingTakesRef.current=[];
  if(restoreRef.current!==null&&(failed||!attemptHeardRef.current)){restorePrevious();setStatus('idle');settle();return;}
  restoreRef.current=null;
  takes.forEach(take=>onTakeRef.current?.(take));
  // A resumed turn may end on a silent segment; earlier segments' words still need review.
  const reviewable=attemptHeardRef.current||Boolean(turnRef.current&&resumesRef.current>0&&draftRef.current.trim());
  setStatus(previous=>['listening','starting','processing','resuming'].includes(previous)&&reviewable?'reviewing':'idle');
  settle();
 },[clearTimer,clearReady,restorePrevious,settle]);

 // resume=true continues the same answer after the browser ended recognition
 // during a pause (turn policy only): the turn clock keeps running, and the
 // status is 'resuming' until the replacement shows real audio evidence.
 const begin=useCallback((Recognition,mode,base=draftRef.current,retry=true,resume=false)=>{
  if(!aliveRef.current||disabledRef.current||recognitionRef.current)return false;
  setIssue(null);setInterim('');setHeld(false);setStalled(false);
  if(!resume){setElapsed(0);turnStartRef.current=Date.now();lastWordsRef.current=Date.now();resumesRef.current=0;setResumes(0);attemptHeardRef.current=false;pendingTakesRef.current=[];}
  failedRef.current=false;
  // A fresh attempt clears the box at once so old words are never mistaken for new ones.
  if(restoreRef.current!==null&&draftRef.current!==base)commit(base);
  baseRef.current=base;draftRef.current=base;sessionRef.current={finalText:'',pending:''};limitRef.current=null;
  const recognition=new Recognition();
  recognition.lang=LANG;recognition.continuous=true;recognition.interimResults=true;recognition.maxAlternatives=1;
  if(mode==='on-device')recognition.processLocally=true;
  const startedAt=Date.now();
  let ready=false;
  // Readiness is audio evidence only: onaudiostart, onspeechstart or a
  // result. onstart alone is never treated as "Listening" (finding 4).
  const markReady=()=>{
   if(ready||recognitionRef.current!==recognition)return;
   ready=true;clearReady();setNotReady(false);setStatus(previous=>['starting','resuming'].includes(previous)?'listening':previous);
   const readyAt=resume?turnStartRef.current:Date.now();
   if(timerRef.current)clearInterval(timerRef.current);
   timerRef.current=setInterval(()=>{const ms=Date.now()-readyAt;setElapsed(Math.floor(ms/1000));if(ms>=MAX_RECORDING_MS)stop();},500);
  };
  const notCapturing=()=>{
   readyRef.current=null;
   if(ready||stoppedRef.current||recognitionRef.current!==recognition)return;
   // Not capturing: discard this recognizer without writing anything.
   recognitionRef.current=null;detach(recognition);
   try{recognition.abort?.();}catch{/* ignore */}
   // A replacement recognizer that never captured: end the answer here with
   // every word so far kept for review; the learner can tap to continue.
   if(resume){setStalled(true);endTurn({failed:false});return;}
   if(!retriedRef.current&&retry){retriedRef.current=true;setStatus('idle');beginRef.current?.(Recognition,mode,base,false);return;}
   clearTimer();setStatus('idle');setNotReady(true);restorePrevious();settle();
  };
  recognition.onstart=()=>{
   if(recognitionRef.current!==recognition||resume)return;
   clearReady();readyRef.current=setTimeout(notCapturing,READY_TIMEOUT_MS);
  };
  recognition.onaudiostart=markReady;
  recognition.onspeechstart=markReady;
  recognition.onresult=event=>{
   if(recognitionRef.current!==recognition)return;
   markReady();
   const session=transcriptFromResults(event.results);
   if(session.finalText!==sessionRef.current.finalText||session.pending!==sessionRef.current.pending)lastWordsRef.current=Date.now();
   const limit=limitRef.current;
   if(limit!==null){
    // After Stop: keep revisions of the words already shown, drop new ones.
    const finalWords=countWords(session.finalText);
    session.finalText=limitWords(session.finalText,limit);
    session.pending=limitWords(session.pending,Math.max(0,limit-finalWords));
   }
   // Words are spelled in context as they arrive (Hear, O Israel), and a
   // same-sound word still waiting on the next words is held back as "…"
   // rather than shown as raw recognizer text. Derived from this event alone,
   // so an older event can never overwrite a newer one.
   const live=normalizeLiveRef.current(session.finalText,session.pending,{sentenceStart:startsSentence(baseRef.current)});
   const next=joinDictation(baseRef.current,live.committed);
   if(live.committed&&next!==draftRef.current)commit(next);
   sessionRef.current=session;
   setInterim(limit===null?live.live:'');setHeld(limit===null&&live.held);
  };
  recognition.onerror=event=>{
   if(recognitionRef.current!==recognition)return;
   const kind=classifyRecognitionError(event.error);
   if(!kind)return;
   failedRef.current=true;
   setIssue(kind);
   if(kind==='missing')diagnoseAudioCapture().then(found=>{if(found!=='failed'&&aliveRef.current)setIssue(found);});
  };
  const finish=ended=>{
   if(recognitionRef.current!==ended)return;
   clearReady();setInterim('');setHeld(false);
   // Safari can end with words still marked non-final; keep them for review.
   const {finalText,pending}=sessionRef.current;
   const heardText=[finalText,pending].filter(Boolean).join(' ');
   const tidied=heardText?normalizeRef.current(heardText,{sentenceStart:startsSentence(baseRef.current)}):{text:'',changes:[]};
   const segmentAnswer=heardText?joinDictation(baseRef.current,tidied.text):baseRef.current;
   if(heardText){
    attemptHeardRef.current=true;
    if(segmentAnswer!==draftRef.current)commit(segmentAnswer);
    // `heard` is the raw recognizer text, kept for comparison and undo.
    pendingTakesRef.current.push({id:startedAt,before:baseRef.current,after:segmentAnswer,heard:heardText,shown:tidied.text,changes:tidied.changes,seconds:Math.round((Date.now()-startedAt)/1000),mode});
   }
   sessionRef.current={finalText:'',pending:''};limitRef.current=null;
   // Turn policy: the browser ended recognition during a pause, not the
   // learner. Keep the words heard so far and keep listening to the same answer.
   if(shouldResumeAfterEnd({policy:turnRef.current,stopped:stoppedRef.current,failed:failedRef.current,ready,disabled:disabledRef.current||!aliveRef.current,
    hidden:typeof document!=='undefined'&&document.visibilityState==='hidden',quietMs:Date.now()-lastWordsRef.current,resumes:resumesRef.current,
    recordingMs:Date.now()-turnStartRef.current,maxRecordingMs:MAX_RECORDING_MS})){
    recognitionRef.current=null;resumesRef.current++;setResumes(resumesRef.current);
    if(beginRef.current?.(Recognition,mode,segmentAnswer,false,true))return;
    // Could not continue: the turn ends; a failed Re-record restores the previous answer.
    endTurn({failed:true});
    return;
   }
   // Ended before audio ever started, with no error: say so instead of
   // silently returning to idle (first-tap failure on iPhone).
   if(!resume&&!ready&&!heardText&&!stoppedRef.current)setNotReady(true);
   endTurn({failed:failedRef.current});
  };
  finishRef.current=finish;
  recognition.onend=()=>finish(recognition);
  recognitionRef.current=recognition;stoppedRef.current=false;
  if(retry)retriedRef.current=false;
  setNotReady(false);setStatus(resume?'resuming':'starting');
  // Bounded watchdog armed BEFORE start(): a recognizer that never fires
  // onstart, or a replacement that never shows audio, cannot hang.
  clearReady();readyRef.current=setTimeout(notCapturing,resume?RESUME_READY_TIMEOUT_MS:START_TIMEOUT_MS);
  try{recognition.start();}catch{
   recognitionRef.current=null;clearReady();detach(recognition);
   if(resume)return false;
   setStatus('idle');restorePrevious();setIssue('failed');return false;
  }
  return true;
 },[clearTimer,clearReady,commit,stop,setIssue,restorePrevious,settle,endTurn]);
 useEffect(()=>{beginRef.current=begin;},[begin]);

 // Check a permission the learner already refused before starting, so the
 // browser is not asked again; this never prompts. `live()` is false once the
 // start was cancelled: nothing more happens and a late stream is released.
 const blocked=useCallback(async(live=()=>true)=>{
  if(!microphoneCapability().secure){setIssue('unsupported');return true;}
  const permission=await microphonePermission();
  if(!live())return true;
  if(permission==='denied'){setIssue('denied');return true;}
  if(permission==='granted'){pageMicGranted=true;return false;}
  if(pageMicGranted||!microphoneCapability().media)return false;
  // Ask once, explicitly, before any recognizer exists (see pageMicGranted).
  setIssue(null);setStatus('permission');
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   stream.getTracks().forEach(track=>track.stop());
   pageMicGranted=true;
  }catch(error){if(!live())return true;setStatus('idle');setIssue(classifyMediaError(error?.name));return true;}
  if(!live())return true;
  await new Promise(resolve=>setTimeout(resolve,SETTLE_AFTER_GRANT_MS));
  if(!live())return true;
  setStatus('idle');
  if(disabledRef.current||recognitionRef.current)return true;
  return false;
 },[setIssue]);
 // One start at a time. The token is taken before the first await and
 // re-checked after each one (Codex #81 7358541243, finding 2).
 const claimStart=useCallback(()=>{
  if(pendingStartRef.current||recognitionRef.current||!aliveRef.current)return null;
  const token=++startTokenRef.current;pendingStartRef.current=true;
  const live=()=>aliveRef.current&&pendingStartRef.current&&startTokenRef.current===token;
  const release=()=>{if(startTokenRef.current===token)pendingStartRef.current=false;};
  return {live,release};
 },[]);
 // start({fresh:true}) is Re-record: the new words replace the answer.
 const start=useCallback(async({fresh=false}={})=>{
  const Recognition=recognitionClass();
  if(!Recognition||!['on-device','browser-service'].includes(mode)||disabled||recognitionRef.current||status==='permission')return false;
  const claim=claimStart();
  if(!claim)return false;
  try{
   setRecovered(false);
   const base=fresh?'':draftRef.current;// the answer at the moment of the tap
   if(await blocked(claim.live))return false;// nothing has changed yet: the answer stays
   if(!claim.live())return false;
   claim.release();
   restoreRef.current=fresh?draftRef.current:null;
   return begin(Recognition,mode,base);
  }finally{claim.release();}
 },[mode,disabled,begin,blocked,status,claimStart]);
 // Resolve 'on-device-unknown' on tap. Returns true if recording started.
 const startOrProbe=useCallback(async()=>{
  if(mode!=='on-device-unknown')return start();
  const claim=claimStart();
  if(!claim)return false;
  try{
   const base=draftRef.current;
   setStatus('starting');
   const local=await probeOnDevice();
   if(!claim.live())return 'blocked';
   setStatus('idle');
   setMode(local?'on-device':'keyboard');
   if(!local)return false;
   if(await blocked(claim.live))return 'blocked';
   if(!claim.live())return 'blocked';
   claim.release();
   return begin(recognitionClass(),'on-device',base)||'blocked';
  }finally{claim.release();}
 },[mode,start,begin,blocked,claimStart]);
 return {mode,startOrProbe,status,turn:turn||null,resumes,listening:['listening','starting','processing','resuming'].includes(status),ready:status==='listening',askingPermission:status==='permission',resuming:status==='resuming',notReady,stalled,clearStalled:()=>setStalled(false),interim,held,recovered,elapsed,issue,error:issue?MIC_ISSUE_MESSAGES[issue]:'',
  reportIssue:setIssue,clearIssue:()=>setIssue(null),clearNotReady:()=>setNotReady(false),start,stop,stopAndFlush,redetect,
  isRecording:()=>Boolean(recognitionRef.current)||pendingStartRef.current,dismissReview:()=>setStatus('idle'),
  // Replace the answer immediately (remove/retry a take) so a new take starts from it.
  replaceDraft:text=>{commit(text);setStatus('idle');setNotReady(false);setStalled(false);}};
}

export function canReadAloud(){return typeof window!=='undefined'&&'speechSynthesis' in window&&typeof window.SpeechSynthesisUtterance==='function';}
export function readAloud(text){
 if(!canReadAloud()||!String(text||'').trim())return false;
 window.speechSynthesis.cancel();
 const utterance=new window.SpeechSynthesisUtterance(String(text));
 utterance.lang=LANG;utterance.rate=0.95;
 window.speechSynthesis.speak(utterance);
 return true;
}
export function stopReadAloud(){if(canReadAloud())window.speechSynthesis.cancel();}
