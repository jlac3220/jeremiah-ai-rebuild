import {reviewFlags} from './voiceTranscriptReview';

// Shown after a recording (owner direction, Nov 30 2026: simplify review to
// submit and Re-record). The transcript box above stays editable and the
// lesson's own Check button below is the one submit. This adds only:
//  - Re-record: a fresh attempt that REPLACES the answer (not appended). If it
//    fails or hears nothing, the previous answer comes back;
//  - quiet hints (said twice, "I mean…") that never change the answer.
// Nothing is graded here.
export default function OG1VoiceReview({speech,value,takes,onRerecord,disabled}){
 if(disabled||speech.listening||!takes.some(take=>!take.removed)||!value.trim())return null;
 const native=speech.mode==='on-device'||speech.mode==='browser-service';
 const flags=reviewFlags(value);
 return <section className="og2-voice-review" aria-label="Review your spoken answer">
  {flags.length>0&&<p className="og2-voice-flags">{flags.map(flag=>flag.message).join(' ')}</p>}
  {native&&<div className="og2-voice-review-actions"><button type="button" onClick={onRerecord}>Re-record</button></div>}
  {speech.recovered&&<p className="og2-voice-review-notice" role="status">Nothing new was recorded, so your previous answer is kept.</p>}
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
