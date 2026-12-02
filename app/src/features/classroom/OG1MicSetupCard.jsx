import {micHelp,micPlatform} from '../../shared/voice/micPermission.js';
import {classroomMicSetupCopy} from './classroomVoicePolicy.js';

// First-use microphone setup for Classroom discussion answers (preview flag,
// #81 7351073609). Shown only after the learner taps the microphone, never on
// load, and at most once per browser (classroomMicSetup memory). The browser's
// own prompt is raised only by "Enable microphone", inside that tap.
export default function OG1MicSetupCard({permission,onVoice,onTyping,onCancel}){
 const copy=classroomMicSetupCopy({permission,platform:micPlatform()});
 return <section className="og2-mic-setup" role="dialog" aria-modal="false" aria-labelledby="og2-mic-setup-title" data-permission={permission}>
  <h3 id="og2-mic-setup-title">{copy.title}</h3>
  <p>{copy.why}</p>
  <p>{copy.pause}</p>
  {copy.blocked?<p className="og2-mic-setup-blocked" role="alert">{copy.blocked} {micHelp()}</p>:<p className="og2-mic-setup-note">{copy.first}</p>}
  {copy.embedded&&<p className="og2-mic-setup-note">{copy.embedded}</p>}
  <div className="og2-voice-review-actions">
   <button type="button" className="og2-mic-setup-enable" onClick={onVoice} autoFocus>Enable microphone</button>
   <button type="button" onClick={onTyping}>Type instead</button>
  </div>
  <button type="button" className="og2-voice-switch og2-mic-setup-later" onClick={onCancel}>Not now</button>
  <small className="og2-voice-privacy">{copy.typing}</small>
 </section>;
}
