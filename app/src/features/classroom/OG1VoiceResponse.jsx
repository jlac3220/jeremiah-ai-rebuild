import {useState} from 'react';
import {MIC_ISSUE_MESSAGES,NOT_READY_MESSAGE,STALLED_MESSAGE,microphoneCapability,stopReadAloud} from './useSpeechDictation';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {dictationPresenceMood} from '../../shared/voice/presenceMood.js';

// Show only the newest live words in one line; the full text lands in the box.
const tail=text=>{const words=String(text||'').trim().split(/\s+/).filter(Boolean);return words.length>7?'…'+words.slice(-7).join(' '):words.join(' ');};
const clock=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');

// Voice-first answer control. The textarea it serves stays the single source
// of the answer, so the learner always reviews and can edit the transcript
// before submitting, and typing remains a full alternative. The speech hook
// lives in OG1ResponseWorkspace so submitting can finish recording first.
// Voice-first, never voice-only: "I'd rather type" is always visible, and
// switching either way keeps the answer (the textarea is the single source).
// discussion: Communication Engine discussion turn (preview flag). Adds a
// manual Done and says that pausing will not end the answer. beforeSpeak():
// return true to handle the tap (first-use setup card) instead of starting.
export default function OG1VoiceResponse({speech,value,disabled,textareaId,inputMode='voice',noVoice=false,onChooseType,onChooseVoice,onRevealBox,discussion=false,beforeSpeak}){
 const [keyboardTip,setKeyboardTip]=useState(false);
 const native=['on-device','browser-service'].includes(speech.mode);
 const maybeNative=native||speech.mode==='on-device-unknown';
 const hasText=Boolean((value||'').trim());

 async function speak(){
  if(speech.listening){speech.stop();return;}
  speech.clearNotReady?.();speech.clearStalled?.();
  if(beforeSpeak?.())return;
  stopReadAloud();
  // A failed start reports its own reason (denied, missing, busy…).
  if(native){await speech.start();return;}
  if(speech.mode==='on-device-unknown'&&await speech.startOrProbe())return;// true = recording, 'blocked' = reason shown
  // No voice path in this browser (desktop without speech): hand over to typing.
  if(!microphoneCapability().touch){speech.reportIssue('unsupported');return;}
  // Keyboard dictation: opening the keyboard is the most a web page can do.
  setKeyboardTip(true);
  onRevealBox?.();
  setTimeout(()=>document.getElementById(textareaId)?.focus(),0);
 }

 const voicePossible=native||speech.mode==='on-device-unknown'||microphoneCapability().touch;
 if(inputMode==='type'){
  const issue=speech.issue||(noVoice?'unsupported':null);
  const retry=issue&&issue!=='unsupported'&&voicePossible;
  return <div className="og2-voice" data-input="type" data-state="typing" data-mode={speech.mode} data-issue={issue||undefined}>
   {issue?<p className="og2-voice-error" role={speech.issue?'alert':undefined}>{MIC_ISSUE_MESSAGES[issue]}</p>:<p className="og2-voice-help" role="status">You’re typing your answer. Your words are kept if you switch.</p>}
   {voicePossible&&issue!=='unsupported'&&<button type="button" className="og2-voice-switch" disabled={disabled||speech.mode==='detecting'}
    onClick={()=>{speech.clearIssue();onChooseVoice?.();if(retry)speak();}}>{retry?'Try voice again':'Use my voice instead'}</button>}
  </div>;
 }
 // Jeremiah's flame presence is the one central control (Visual Board #87
 // VB-02/03/08: the same VoicePresence as Practice, not a generic mic). Its
 // label and the single status line beneath it name the real state: idle,
 // asking permission (the browser's prompt is open; no recognizer exists yet),
 // getting ready (not yet capturing), resuming after a pause (not yet
 // capturing again), listening (audio confirmed), finishing, or ready to check.
 const state=speech.askingPermission?'permission':speech.status==='starting'?'starting':speech.resuming?'resuming':speech.status==='processing'?'processing':speech.ready?'listening':speech.status==='reviewing'?'reviewing':'idle';
 const mood=dictationPresenceMood({phase:state,issue:speech.issue,stalled:speech.stalled,notReady:speech.notReady});
 const hint=!speech.listening&&(speech.stalled?STALLED_MESSAGE:speech.notReady?NOT_READY_MESSAGE:'');
 const statusText={
  permission:'Allow the microphone when your browser asks.',
  starting:'Getting the microphone ready…',
  resuming:'Still with you · reconnecting the microphone…',
  listening:discussion?`Listening · ${clock(speech.elapsed)} · Pause to think any time, then tap Done`:`Listening · ${clock(speech.elapsed)}`,
  processing:'Finishing your words…',
  reviewing:'Check your words below, then submit.',
  idle:keyboardTip&&!native?'Tap the microphone key on your keyboard, or type.':maybeNative?(hasText?'Tap to add more':'Tap to answer'):'Tap, then use your keyboard’s microphone'
 }[state];
 const buttonLabel=state==='permission'?'Waiting for microphone permission':state==='listening'?'Stop recording':state==='resuming'?'Stop, microphone reconnecting':state==='starting'?'Cancel, microphone not ready yet':state==='processing'?'Finishing':hasText&&maybeNative?'Speak to add more':'Speak your answer';
 return <div className="og2-voice" data-state={speech.listening?'listening':speech.status} data-phase={state} data-mode={speech.mode}>
  <div className="og2-voice-stage">
   <button type="button" className="og2-voice-speak" data-mood={mood} onClick={speak} disabled={disabled||speech.mode==='detecting'||state==='processing'||state==='permission'} aria-pressed={speech.listening} aria-label={buttonLabel} aria-describedby={textareaId+'-voice-status'}>
    <VoicePresence mood={mood}/>
    <span className="og2-voice-icon" aria-hidden="true">{speech.listening?<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>:<svg viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" strokeWidth="2" strokeLinecap="round"/></svg>}</span>
   </button>
   <p id={textareaId+'-voice-status'} className="og2-voice-status" role="status" aria-live="polite">{statusText}</p>
   {/* One reserved line for live words or a hint, so the transcript box below never jumps. */}
   <p className={hint?'og2-voice-hint':'og2-voice-interim'} aria-hidden={hint?undefined:'true'}>{hint||<>{tail(speech.interim)}{speech.listening&&speech.held&&<span className="og2-voice-processing">{speech.interim?' …':'…'}</span>}</>}</p>
   {speech.error&&<p className="og2-voice-error" role="alert">{speech.error}</p>}
   {discussion&&['listening','resuming'].includes(state)&&<button type="button" className="og2-voice-done" onClick={()=>speech.stop()}>Done</button>}
  </div>
  <div className="og2-voice-links">
   <button type="button" className="og2-voice-switch" onClick={()=>onChooseType?.()} disabled={disabled}>I’d rather type</button>
  </div>
  {speech.mode==='browser-service'&&<small className="og2-voice-privacy">Your browser turns speech into text (Apple on iPhone). Jeremiah keeps no recording.</small>}
  {speech.mode==='on-device'&&<small className="og2-voice-privacy">Speech is turned into text on this device. Jeremiah keeps no recording.</small>}
 </div>;
}
