import {useState} from 'react';
import {canReadAloud,readAloud,stopReadAloud} from './useSpeechDictation';
import {removeRepeatedRun,removeTake,reviewFlags,untidyTake} from './voiceTranscriptReview';

// Shown after a recording: remove or redo it, see what to check, compare with
// what the microphone originally heard. Nothing here changes the answer
// unless the learner taps a button that says what it will do.
export default function OG1VoiceReview({speech,value,takes,onRemoved,onUntidied,onRetry,textareaId,disabled}){
 const [notice,setNotice]=useState('');
 const [clearArmed,setClearArmed]=useState(false);
 const [reading,setReading]=useState(false);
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
 const soundFixes=last&&!last.untidied?(last.changes||[]).filter(c=>c.reason==='sound'||c.reason==='spelling'):[];
 const tidied=last&&!last.untidied&&(last.changes||[]).length>0;
 function untidy(){
  const next=untidyTake(value,last);
  if(next===null){setNotice('You have edited since that recording, so Jeremiah won’t guess. Change the words in the box directly.');document.getElementById(textareaId)?.focus();return;}
  speech.replaceDraft(next);onUntidied?.(last.id);setNotice('Exact words the microphone heard are back in the box.');
 }
 function toggleRead(){
  if(reading){stopReadAloud();setReading(false);return;}
  if(readAloud(value)){setReading(true);setTimeout(()=>setReading(false),Math.max(2500,value.split(/\s+/).length*450));}
 }
 function clearAll(){
  if(!clearArmed){setClearArmed(true);return;}
  setClearArmed(false);speech.replaceDraft('');takes.filter(t=>!t.removed).forEach(t=>onRemoved(t.id));setNotice('Answer cleared. You can speak or type again.');
 }
 // Quiet by default: two small actions for the last recording. Spelling
 // changes, things to check and the raw transcript appear only when useful
 // or when asked for.
 return <section className="og2-voice-review" aria-label="Review your spoken answer">
  {tidied&&<div className="og2-voice-tidy"><p>{soundFixes.length>0?<>Spelled to fit the question: {soundFixes.map((c,i)=><span key={i}>{i?', ':''}“{c.from.replace(/[^\p{L}\p{N}']/gu,'')}” → “{c.to.replace(/[^\p{L}\p{N}']/gu,'')}”</span>)}. </>:'Punctuation tidied. '}<span className="og2-voice-quiet">No words added, removed or reordered.</span></p>
   <button type="button" onClick={untidy}>Use the exact words heard</button></div>}
  {flags.length>0&&<div className="og2-voice-flags"><strong>Worth a look</strong><ul>{flags.map((flag,index)=><li key={index}>{flag.message}
   {flag.type==='repeat'&&<> <button type="button" onClick={()=>{speech.replaceDraft(removeRepeatedRun(value,flag.run));setNotice('Removed one copy of “'+flag.run.text+'”.');}}>Keep one copy</button></>}
  </li>)}</ul></div>}
  <div className="og2-voice-review-actions">
   {last&&(speech.mode==='on-device'||speech.mode==='browser-service')&&<button type="button" onClick={()=>remove(true)}>Record it again</button>}
   {last&&<button type="button" onClick={()=>remove(false)}>Remove last recording</button>}
  </div>
  {notice&&<p className="og2-voice-review-notice" role="status">{notice}</p>}
  <details className="og2-voice-more"><summary>More options</summary>
   <div className="og2-voice-review-actions">{value.trim()&&canReadAloud()&&<button type="button" onClick={toggleRead}>{reading?'Stop reading':'Read my answer back to me'}</button>}<button type="button" onClick={clearAll} aria-live="polite">{clearArmed?'Tap again to clear the whole answer':'Clear my answer'}</button></div>
   <details className="og2-voice-original"><summary>Compare with what the microphone heard</summary>
    <ol>{takes.map(take=><li key={take.id} data-removed={take.removed||undefined}><span>{take.removed?'Removed · ':''}Recording {takes.indexOf(take)+1} · {take.seconds}s</span><q>{take.heard}</q>{take.shown&&take.shown!==take.heard&&!take.untidied&&<small> Shown as: {take.shown}</small>}</li>)}</ol>
    <small>Kept in this browser tab only, for your comparison. It is not sent or graded.</small>
   </details>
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
