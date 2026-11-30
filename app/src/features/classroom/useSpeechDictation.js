import {useCallback,useEffect,useRef,useState} from 'react';

// Voice capture policy (owner direction, Nov 29 2026): voice-first, typing
// always available, no new paid service and no new transfer of audio off the
// device without owner approval. Modes, in order of preference:
//  - 'on-device': the browser's SpeechRecognition with processLocally, where
//    the browser confirms an installed on-device English model (Chrome).
//  - 'browser-service': the browser's own SpeechRecognition, which may send
//    audio to the browser vendor (Apple on iPhone Safari, Google in Chrome).
//    This is the only genuine one-tap microphone iPhone Safari offers. It is
//    OFF unless (a) the build sets VITE_OG1_BROWSER_SPEECH=true, which needs
//    owner approval, or (b) someone opts in on their own device through the
//    owner test link (?voice-test=browser) and confirms the notice.
//  - 'keyboard': the phone keyboard's own microphone (iOS/Android dictation).
//    Jeremiah guides the learner to it; the OS handles the audio, as it
//    already does today.
// Server transcription (recording audio and uploading it to a paid API) is
// deliberately not implemented: it needs owner approval for cost and privacy.
const LANG='en-US';
export const BROWSER_SPEECH_OPT_IN_KEY='og1.voiceTest.browserSpeech';

function recognitionClass(){
 if(typeof window==='undefined')return null;
 return window.SpeechRecognition||window.webkitSpeechRecognition||null;
}

function safeStorage(){try{return typeof window!=='undefined'?window.localStorage:null;}catch{return null;}}
export function deviceOptedIn(){try{return safeStorage()?.getItem(BROWSER_SPEECH_OPT_IN_KEY)==='yes';}catch{return false;}}
export function setDeviceOptIn(on){try{const s=safeStorage();if(!s)return false;if(on)s.setItem(BROWSER_SPEECH_OPT_IN_KEY,'yes');else s.removeItem(BROWSER_SPEECH_OPT_IN_KEY);return true;}catch{return false;}}
// The owner test link only offers the opt-in; it never turns speech on by itself.
export function testLinkRequested(search=typeof window!=='undefined'?window.location?.search:''){
 try{return new URLSearchParams(search||'').get('voice-test')==='browser';}catch{return false;}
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
export async function detectSpeechMode({allowBrowserService=import.meta.env?.VITE_OG1_BROWSER_SPEECH==='true'||deviceOptedIn(),probe=false}={}){
 const Recognition=recognitionClass();
 if(!Recognition)return 'keyboard';
 if(allowBrowserService)return 'browser-service';
 if(typeof Recognition.available!=='function')return 'keyboard';
 if(!probe)return 'on-device-unknown';
 return await probeOnDevice(Recognition)?'on-device':'keyboard';
}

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

const ERROR_MESSAGES={
 'not-allowed':'Microphone access is off. You can allow it in your browser settings, or type your answer below.',
 'service-not-allowed':'Speech recognition is not available here. Use the microphone on your keyboard, or type your answer below.',
 'audio-capture':'The microphone stopped or was not found. Your words so far are kept; you can try again or type.',
 'network':'Speech recognition lost its connection. Your words so far are kept; you can try again or type.',
 'language-not-supported':'Speech recognition for English is not ready on this device. Use your keyboard microphone or type.'
};
const FLUSH_TIMEOUT_MS=1500;
// Safari sometimes never fires onend after stop(); finish locally so the
// textbox never stays locked (seen in the first owner iPhone test).
const FORCE_END_MS=1600;
const MAX_RECORDING_MS=3*60*1000;

// Words heard after the learner taps Stop are trailing speech (a TV, a
// second recitation, talking to someone). Late results may still revise the
// words that were on screen at Stop, but may not add new ones.
export function limitWords(text,limit){
 if(limit===null||limit===undefined)return text;
 const list=String(text||'').trim().split(/\s+/).filter(Boolean);
 return list.slice(0,Math.max(0,limit)).join(' ');
}
const countWords=text=>String(text||'').trim().split(/\s+/).filter(Boolean).length;

export default function useSpeechDictation({value,onChange,disabled,onTake}){
 const [mode,setMode]=useState('detecting');
 const [status,setStatus]=useState('idle');
 const [interim,setInterim]=useState('');
 const [elapsed,setElapsed]=useState(0);
 const [error,setError]=useState('');
 const recognitionRef=useRef(null);
 const draftRef=useRef(value||'');
 const baseRef=useRef('');
 const sessionRef=useRef({finalText:'',pending:''});
 const limitRef=useRef(null);
 const timerRef=useRef(null);
 const forceRef=useRef(null);
 const flushRef=useRef([]);
 const finishRef=useRef(null);
 const onChangeRef=useRef(onChange);
 const onTakeRef=useRef(onTake);
 const disabledRef=useRef(disabled);
 useEffect(()=>{draftRef.current=value||'';},[value]);
 useEffect(()=>{onChangeRef.current=onChange;},[onChange]);
 useEffect(()=>{onTakeRef.current=onTake;},[onTake]);

 const redetect=useCallback(()=>{let live=true;detectSpeechMode().then(next=>{if(live)setMode(next);});return ()=>{live=false;};},[]);
 useEffect(()=>redetect(),[redetect]);

 const clearTimer=useCallback(()=>{if(timerRef.current){clearInterval(timerRef.current);timerRef.current=null;}if(forceRef.current){clearTimeout(forceRef.current);forceRef.current=null;}},[]);
 const commit=useCallback(text=>{if(disabledRef.current)return;draftRef.current=text;onChangeRef.current?.(text);},[]);
 const stop=useCallback(()=>{
  const recognition=recognitionRef.current;
  if(!recognition)return;
  if(limitRef.current===null){const {finalText,pending}=sessionRef.current;limitRef.current=countWords([finalText,pending].filter(Boolean).join(' '));}
  try{recognition.stop();}catch{/* forced below */}
  if(!forceRef.current)forceRef.current=setTimeout(()=>{forceRef.current=null;if(recognitionRef.current===recognition){try{recognition.abort?.();}catch{/* ignore */}finishRef.current?.(recognition);}},FORCE_END_MS);
 },[]);
 // Stop and wait until the last words are written into the textbox.
 const stopAndFlush=useCallback(()=>new Promise(resolve=>{
  if(!recognitionRef.current){resolve();return;}
  flushRef.current.push(resolve);
  stop();
  setTimeout(()=>{const pending=flushRef.current;flushRef.current=[];pending.forEach(fn=>fn());},FLUSH_TIMEOUT_MS+300);
 }),[stop]);
 useEffect(()=>()=>{clearTimer();recognitionRef.current?.abort?.();},[clearTimer]);
 useEffect(()=>{disabledRef.current=disabled;if(disabled)stop();},[disabled,stop]);
 // A phone call, app switch or screen lock interrupts listening; keep the words.
 useEffect(()=>{
  if(typeof document==='undefined')return undefined;
  const onHide=()=>{if(document.visibilityState==='hidden'&&recognitionRef.current)stop();};
  document.addEventListener('visibilitychange',onHide);
  return ()=>document.removeEventListener('visibilitychange',onHide);
 },[stop]);

 const begin=useCallback((Recognition,mode)=>{
  if(disabledRef.current||recognitionRef.current)return false;
  setError('');setInterim('');setElapsed(0);
  baseRef.current=draftRef.current;sessionRef.current={finalText:'',pending:''};limitRef.current=null;
  const recognition=new Recognition();
  recognition.lang=LANG;recognition.continuous=true;recognition.interimResults=true;recognition.maxAlternatives=1;
  if(mode==='on-device')recognition.processLocally=true;
  const startedAt=Date.now();
  recognition.onstart=()=>{setStatus('listening');if(timerRef.current)clearInterval(timerRef.current);timerRef.current=setInterval(()=>{const ms=Date.now()-startedAt;setElapsed(Math.floor(ms/1000));if(ms>=MAX_RECORDING_MS)stop();},500);};
  recognition.onresult=event=>{
   if(recognitionRef.current!==recognition)return;
   const session=transcriptFromResults(event.results);
   const limit=limitRef.current;
   if(limit!==null){
    // After Stop: keep revisions of the words already shown, drop new ones.
    const finalWords=countWords(session.finalText);
    session.finalText=limitWords(session.finalText,limit);
    session.pending=limitWords(session.pending,Math.max(0,limit-finalWords));
   }
   if(session.finalText!==sessionRef.current.finalText)commit(joinDictation(baseRef.current,session.finalText));
   sessionRef.current=session;
   setInterim(limit===null?session.pending:'');
  };
  recognition.onerror=event=>{
   if(event.error!=='aborted'&&event.error!=='no-speech')setError(ERROR_MESSAGES[event.error]||'Speech recognition stopped. Your words so far are kept.');
   if(['not-allowed','service-not-allowed','language-not-supported'].includes(event.error))setMode('keyboard');
  };
  const finish=ended=>{
   if(recognitionRef.current!==ended)return;
   clearTimer();setInterim('');
   // Safari can end with words still marked non-final; keep them for review.
   const {finalText,pending}=sessionRef.current;
   const heardText=[finalText,pending].filter(Boolean).join(' ');
   if(pending)commit(joinDictation(baseRef.current,heardText));
   const heard=Boolean(heardText);
   if(heard)onTakeRef.current?.({id:startedAt,before:baseRef.current,after:joinDictation(baseRef.current,heardText),heard:heardText,seconds:Math.round((Date.now()-startedAt)/1000),mode});
   sessionRef.current={finalText:'',pending:''};limitRef.current=null;
   setStatus(previous=>(previous==='listening'||previous==='starting')&&heard?'reviewing':'idle');
   recognitionRef.current=null;
   const waiting=flushRef.current;flushRef.current=[];waiting.forEach(fn=>fn());
  };
  finishRef.current=finish;
  recognition.onend=()=>finish(recognition);
  recognitionRef.current=recognition;
  setStatus('starting');
  try{recognition.start();}catch{recognitionRef.current=null;setStatus('idle');setError('Speech recognition could not start. You can type your answer below.');return false;}
  return true;
 },[clearTimer,commit,stop]);

 const start=useCallback(()=>{
  const Recognition=recognitionClass();
  if(!Recognition||!['on-device','browser-service'].includes(mode)||disabled||recognitionRef.current)return false;
  return begin(Recognition,mode);
 },[mode,disabled,begin]);
 // Resolve 'on-device-unknown' on tap. Returns true if recording started.
 const startOrProbe=useCallback(async()=>{
  if(mode!=='on-device-unknown')return start();
  setStatus('starting');
  const local=await probeOnDevice();
  setStatus('idle');
  setMode(local?'on-device':'keyboard');
  return local?begin(recognitionClass(),'on-device'):false;
 },[mode,start,begin]);
 return {mode,startOrProbe,status,listening:status==='listening'||status==='starting',interim,elapsed,error,start,stop,stopAndFlush,redetect,
  isRecording:()=>Boolean(recognitionRef.current),dismissReview:()=>setStatus('idle'),
  // Replace the answer immediately (remove/retry a take) so a new take starts from it.
  replaceDraft:text=>{commit(text);setStatus('idle');}};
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
