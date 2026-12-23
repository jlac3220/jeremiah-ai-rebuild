import {useCallback,useEffect,useRef,useState} from 'react';
import {HANDOVER_EVENT,VOICE_START_EVENT} from '../live/liveVoiceStore.js';
import {getRecorder} from '../notes/sermonRecorder.js';
import {micProblem} from '../live/micHelp.js';

// Say it instead of typing it (owner, Dec 23 2026: "really wished I could talk
// my coaching"). Nothing is kept: the sound is sent once to be written out.
const TYPES=['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/webm'];
export const MOST_MS=115_000; // the server takes up to 3 minutes; stop well before
export const addWords=(text,said)=>[text.trim(),said.trim()].filter(Boolean).join(' ');

export async function writeOut(blob,fetcher=fetch){
 let r,j={};
 try{r=await fetcher('/api/jeremiah/live-voice?action=sermon-transcribe&for=coaching',{method:'POST',credentials:'same-origin',headers:{'Content-Type':blob.type.split(';')[0]},body:blob});}
 catch{throw new Error('No connection. Your words weren’t written down. Try again.');}
 try{j=await r.json();}catch{/* not JSON */}
 if(!r.ok||!j.ok)throw new Error(r.status===403?'Sign in again from Profile, then try again.':j.reason==='budget'?'Today’s talking limit is used up. You can still type it.':'That couldn’t be written down. Try again, or type it.');
 if(!j.text?.trim())throw new Error('I didn’t catch any words. Try again, a little closer to the microphone.');
 return j.text.trim();
}

// state: '' | 'starting' | 'listening' | 'writing'
export function useTalkToType(onWords){
 const [state,setState]=useState('');const [error,setError]=useState('');const [seconds,setSeconds]=useState(0);
 const now=useRef(null),words=useRef(onWords),gone=useRef(false),opening=useRef(false);
 useEffect(()=>{words.current=onWords;});
 const stop=useCallback(()=>{const r=now.current?.recorder;if(r&&r.state!=='inactive')r.stop();},[]);
 const drop=useCallback(()=>{const n=now.current;now.current=null;if(!n)return;clearInterval(n.beat);window.removeEventListener(VOICE_START_EVENT,stop);n.stream.getTracks().forEach(t=>{t.onended=null;t.stop();});},[stop]);
 useEffect(()=>{gone.current=false;return()=>{gone.current=true;const r=now.current?.recorder;drop();if(r&&r.state!=='inactive'){r.onstop=null;r.stop();}};},[drop]);
 async function start(){
  if(opening.current||now.current)return;
  setError('');
  if(getRecorder().recording){setError('A sermon is still recording. Finish it first.');return;}
  if(typeof MediaRecorder==='undefined'||!navigator.mediaDevices?.getUserMedia){setError('This browser can’t record. You can type it instead.');return;}
  opening.current=true;setState('starting');
  window.dispatchEvent(new Event(HANDOVER_EVENT)); // a call lets go of the microphone
  let stream=null;
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
   if(gone.current){stream.getTracks().forEach(t=>t.stop());return;}
   const type=TYPES.find(t=>MediaRecorder.isTypeSupported(t)),recorder=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:48_000}),parts=[],began=Date.now();
   recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
   recorder.onstop=async()=>{
    drop();setState('writing');
    try{const said=await writeOut(new Blob(parts,{type:recorder.mimeType||type||'audio/mp4'}));if(!gone.current)words.current(said);}
    catch(e){if(!gone.current)setError(e.message);}
    if(!gone.current)setState('');
   };
   stream.getAudioTracks()[0].onended=stop; // the phone took the microphone: keep what was said
   window.addEventListener(VOICE_START_EVENT,stop);
   recorder.start();
   now.current={stream,recorder,beat:setInterval(()=>{const ms=Date.now()-began;setSeconds(Math.floor(ms/1000));if(ms>=MOST_MS)stop();},250)};
   setSeconds(0);setState('listening');
  }catch(e){stream?.getTracks().forEach(t=>t.stop());if(!gone.current){setState('');setError(micProblem(e));}}
  finally{opening.current=false;}
 }
 return {state,error,seconds,start,stop};
}
