import {useState} from 'react';
import {browserSpeechSupported,canReadAloud,deviceOptedIn,readAloud,setDeviceOptIn,stopReadAloud,testLinkRequested} from './useSpeechDictation';

const clock=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');

// Voice-first answer control. The textarea it serves stays the single source
// of the answer, so the learner always reviews and can edit the transcript
// before submitting, and typing remains a full alternative. The speech hook
// lives in OG1ResponseWorkspace so submitting can finish recording first.
export default function OG1VoiceResponse({speech,value,disabled,textareaId,recall}){
 const [keyboardTip,setKeyboardTip]=useState(false);
 const [reading,setReading]=useState(false);
 const native=['on-device','browser-service'].includes(speech.mode);
 const maybeNative=native||speech.mode==='on-device-unknown';
 const hasText=Boolean((value||'').trim());
 const offerTest=testLinkRequested()&&browserSpeechSupported()&&!native&&speech.mode!=='detecting';
 const optedIn=deviceOptedIn();

 async function speak(){
  if(speech.listening){speech.stop();return;}
  stopReadAloud();setReading(false);
  if(native&&speech.start())return;
  if(speech.mode==='on-device-unknown'&&await speech.startOrProbe())return;
  // Keyboard dictation: opening the keyboard is the most a web page can do.
  setKeyboardTip(true);
  document.getElementById(textareaId)?.focus();
 }
 function toggleRead(){
  if(reading){stopReadAloud();setReading(false);return;}
  if(readAloud(value)){setReading(true);setTimeout(()=>setReading(false),Math.max(2500,(value||'').split(/\s+/).length*450));}
 }
 function optIn(on){setDeviceOptIn(on);speech.redetect();}

 const statusText=speech.listening?`Listening… ${clock(speech.elapsed)}. Tap Stop when you finish.`:
  speech.status==='reviewing'?'Stopped. Check your words below and fix anything misheard before you submit.':'';
 return <div className="og2-voice" data-state={speech.listening?'listening':speech.status} data-mode={speech.mode}>
  <button type="button" className="og2-voice-speak" onClick={speak} disabled={disabled||speech.mode==='detecting'} aria-pressed={speech.listening} aria-describedby={textareaId+'-voice-help'}>
   <span className="og2-voice-icon" aria-hidden="true">{speech.listening?<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>:<svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" strokeWidth="2" strokeLinecap="round"/></svg>}</span>
   <span className="og2-voice-label">{speech.listening?'Stop':hasText&&maybeNative?'Keep speaking':'Speak your answer'}</span>
  </button>
  <p id={textareaId+'-voice-help'} className="og2-voice-help">{maybeNative
   ?(recall?'Say the verse from memory. Your words appear below for you to check.':'Talk it through in your own words. You can stop, edit and keep speaking.')
   :'Tap the microphone on your keyboard to speak. Your words appear below for you to check.'}</p>
  <p className="og2-voice-status" role="status" aria-live="polite">{statusText}{keyboardTip&&!native&&!speech.listening?'Your keyboard is open. Tap its microphone key to speak, or type.':''}</p>
  {speech.interim&&<p className="og2-voice-interim" aria-hidden="true">{speech.interim}</p>}
  {speech.error&&<p className="og2-voice-error" role="alert">{speech.error}</p>}
  {hasText&&canReadAloud()&&!speech.listening&&<button type="button" className="og2-voice-readback" onClick={toggleRead} disabled={disabled}>{reading?'Stop reading':'Read my answer back to me'}</button>}
  {offerTest&&<div className="og2-voice-test" role="group" aria-label="Owner voice test">
   <strong>Owner test: one-tap microphone</strong>
   <span>This uses your browser’s speech service. On iPhone, Apple processes the audio; Jeremiah does not record or upload it. It applies to this device only.</span>
   <button type="button" onClick={()=>optIn(true)}>Turn on for this device</button>
  </div>}
  {speech.mode==='browser-service'&&<small className="og2-voice-privacy">Speech is processed by your browser’s speech service (Apple on iPhone). No recording is kept by Jeremiah.{optedIn&&<> <button type="button" className="og2-voice-test-off" onClick={()=>optIn(false)}>Turn off owner test</button></>}</small>}
  {speech.mode==='on-device'&&<small className="og2-voice-privacy">Speech is processed on this device. No recording is kept.</small>}
 </div>;
}
