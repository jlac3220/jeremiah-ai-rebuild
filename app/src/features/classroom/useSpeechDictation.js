import {useCallback,useEffect,useRef,useState} from 'react';

// Voice capture policy (owner direction, Nov 29 2026): voice-first, typing
// always available, no new paid service and no new transfer of audio off the
// device without owner approval. Modes, in order of preference:
//  - 'on-device': the browser's SpeechRecognition with processLocally, where
//    the browser confirms an installed on-device English model.
//  - 'browser-service': the browser's default SpeechRecognition, which sends
//    audio to the browser vendor (Apple or Google). Off unless
//    VITE_OG1_BROWSER_SPEECH=true, which needs owner approval.
//  - 'keyboard': the phone keyboard's own microphone (iOS/Android dictation).
//    Jeremiah guides the learner to it; the OS handles the audio, as it
//    already does today.
const LANG='en-US';

function recognitionClass(){
 if(typeof window==='undefined')return null;
 return window.SpeechRecognition||window.webkitSpeechRecognition||null;
}

export async function detectSpeechMode({allowBrowserService=import.meta.env?.VITE_OG1_BROWSER_SPEECH==='true'}={}){
 const Recognition=recognitionClass();
 if(!Recognition)return 'keyboard';
 if(typeof Recognition.available==='function'){
  try{
   if(await Recognition.available({langs:[LANG],processLocally:true})==='available')return 'on-device';
  }catch{/* fall through */}
 }
 return allowBrowserService?'browser-service':'keyboard';
}

export function joinDictation(draft,spoken){
 const text=String(spoken||'').trim();
 if(!text)return draft||'';
 const base=String(draft||'').replace(/\s+$/,'');
 return base?base+' '+text:text.charAt(0).toUpperCase()+text.slice(1);
}

const ERROR_MESSAGES={
 'not-allowed':'Microphone access is off. You can allow it in your browser settings, or type your answer below.',
 'service-not-allowed':'Speech recognition is not available here. Use the microphone on your keyboard, or type your answer below.',
 'audio-capture':'No microphone was found. You can type your answer below.',
 'network':'Speech recognition lost its connection. Your words so far are kept; you can try again or type.',
 'language-not-supported':'Speech recognition for English is not ready on this device. Use your keyboard microphone or type.'
};

export default function useSpeechDictation({value,onChange,disabled}){
 const [mode,setMode]=useState('detecting');
 const [status,setStatus]=useState('idle');
 const [interim,setInterim]=useState('');
 const [elapsed,setElapsed]=useState(0);
 const [error,setError]=useState('');
 const recognitionRef=useRef(null);
 const draftRef=useRef(value||'');
 const timerRef=useRef(null);
 useEffect(()=>{draftRef.current=value||'';},[value]);

 useEffect(()=>{let live=true;detectSpeechMode().then(next=>{if(live)setMode(next);});return ()=>{live=false;};},[]);

 const clearTimer=()=>{if(timerRef.current){clearInterval(timerRef.current);timerRef.current=null;}};
 const stop=useCallback(()=>{recognitionRef.current?.stop();},[]);
 useEffect(()=>()=>{clearTimer();recognitionRef.current?.abort?.();},[]);
 useEffect(()=>{if(disabled)recognitionRef.current?.stop();},[disabled]);

 const start=useCallback(()=>{
  const Recognition=recognitionClass();
  if(!Recognition||!['on-device','browser-service'].includes(mode)||disabled)return false;
  setError('');setInterim('');setElapsed(0);
  const recognition=new Recognition();
  recognition.lang=LANG;recognition.continuous=true;recognition.interimResults=true;recognition.maxAlternatives=1;
  if(mode==='on-device')recognition.processLocally=true;
  recognition.onstart=()=>{setStatus('listening');clearTimer();const began=Date.now();timerRef.current=setInterval(()=>setElapsed(Math.floor((Date.now()-began)/1000)),500);};
  recognition.onresult=event=>{
   let finalText='',pending='';
   for(let i=event.resultIndex;i<event.results.length;i++){
    const transcript=event.results[i][0]?.transcript||'';
    if(event.results[i].isFinal)finalText+=transcript;else pending+=transcript;
   }
   if(finalText.trim()){const next=joinDictation(draftRef.current,finalText);draftRef.current=next;onChange(next);}
   setInterim(pending.trim());
  };
  recognition.onerror=event=>{if(event.error!=='aborted'&&event.error!=='no-speech')setError(ERROR_MESSAGES[event.error]||'Speech recognition stopped. Your words so far are kept.');if(['not-allowed','service-not-allowed','language-not-supported'].includes(event.error))setMode('keyboard');};
  recognition.onend=()=>{clearTimer();setInterim('');setStatus(previous=>previous==='listening'||previous==='starting'?'reviewing':previous);recognitionRef.current=null;};
  recognitionRef.current=recognition;
  setStatus('starting');
  try{recognition.start();}catch{setStatus('idle');setError('Speech recognition could not start. You can type your answer below.');return false;}
  return true;
 },[mode,disabled,onChange]);

 return {mode,status,listening:status==='listening'||status==='starting',interim,elapsed,error,start,stop,
  dismissReview:()=>setStatus('idle')};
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
