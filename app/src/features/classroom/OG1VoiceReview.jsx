import {useState} from 'react';
import {removeRepeatedRun,removeTake,reviewFlags} from './voiceTranscriptReview';

// Shown after a recording: remove or redo it, see what to check, compare with
// what the microphone originally heard. Nothing here changes the answer
// unless the learner taps a button that says what it will do.
export default function OG1VoiceReview({speech,value,takes,onRemoved,onRetry,textareaId,disabled}){
 const [notice,setNotice]=useState('');
 const [clearArmed,setClearArmed]=useState(false);
 const last=takes.filter(take=>!take.removed).at(-1);
 if(disabled||speech.listening||!takes.length)return null;
 const flags=reviewFlags(value);
 function remove(retry){
  const next=removeTake(value,last);
  if(next===null){setNotice('You have edited since that recording, so Jeremiah won’t guess what to remove. Delete the unwanted words in the box, or clear the answer and start again.');document.getElementById(textareaId)?.focus();return;}
  setNotice(retry?'':'Last recording removed. Your earlier words are unchanged.');
  speech.replaceDraft(next);onRemoved(last.id);
  if(retry)onRetry();
 }
 function clearAll(){
  if(!clearArmed){setClearArmed(true);return;}
  setClearArmed(false);speech.replaceDraft('');takes.filter(t=>!t.removed).forEach(t=>onRemoved(t.id));setNotice('Answer cleared. You can speak or type again.');
 }
 return <section className="og2-voice-review" aria-label="Review your spoken answer">
  <h3>Check your answer before Jeremiah reads it</h3>
  <p>Only the words in the box are checked. Edit or delete anything you didn’t mean to say, such as background speech or words after you finished.</p>
  <div className="og2-voice-review-actions">
   {last&&<button type="button" onClick={()=>remove(false)}>Remove last recording</button>}
   {last&&(speech.mode==='on-device'||speech.mode==='browser-service')&&<button type="button" onClick={()=>remove(true)}>Record it again</button>}
   <button type="button" onClick={clearAll} aria-live="polite">{clearArmed?'Tap again to clear the whole answer':'Clear my answer'}</button>
  </div>
  {notice&&<p className="og2-voice-review-notice" role="status">{notice}</p>}
  {flags.length>0&&<div className="og2-voice-flags"><strong>Things to check</strong><ul>{flags.map((flag,index)=><li key={index}>{flag.message}
   {flag.type==='repeat'&&<> <button type="button" onClick={()=>{speech.replaceDraft(removeRepeatedRun(value,flag.run));setNotice('Removed one copy of “'+flag.run.text+'”.');}}>Keep one copy</button></>}
  </li>)}</ul><small>Jeremiah only points these out. It never changes your words unless you tap a button.</small></div>}
  <details className="og2-voice-original"><summary>Compare with what the microphone heard</summary>
   <ol>{takes.map(take=><li key={take.id} data-removed={take.removed||undefined}><span>{take.removed?'Removed · ':''}Recording {takes.indexOf(take)+1} · {take.seconds}s</span><q>{take.heard}</q></li>)}</ol>
   <small>Kept in this browser tab only, for your comparison. It is not sent or graded.</small>
  </details>
 </section>;
}

export function OG1VoiceConfirm({value,onConfirm,onCancel}){
 return <section className="og2-voice-confirm" role="alertdialog" aria-modal="false" aria-labelledby="og2-voice-confirm-title" aria-describedby="og2-voice-confirm-text">
  <h3 id="og2-voice-confirm-title">Is this your answer?</h3>
  {value.trim()?<><p>Jeremiah will check exactly these words:</p>
  <blockquote id="og2-voice-confirm-text">{value}</blockquote></>:<p id="og2-voice-confirm-text">No words were heard yet. Speak again or type your answer.</p>}
  <div className="og2-voice-review-actions">
   {value.trim()&&<button type="button" className="og2-voice-confirm-yes" onClick={onConfirm} autoFocus>Yes, check this answer</button>}
   <button type="button" onClick={onCancel}>Keep editing</button>
  </div>
 </section>;
}
