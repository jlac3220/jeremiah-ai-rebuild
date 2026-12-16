import {BrandFlame} from '../brand/BrandLogo.jsx';
import './VoicePresence.css';

// Jeremiah's voice presence (Visual Board #87, VB-02/VB-03): the original
// flame in a deep-blue orb, with rings whose motion names the live state.
// One component for every voice surface. Practice is the reference the owner
// praised; its markup, sizes, colours, keyframes and timings live here
// unchanged, so Classroom recall and discussion show the same presence.
// Presentation only: the caller passes the mood its own state machine is in
// (Practice: its session phase; Classroom: classroomPresenceMood()). Nothing
// here listens, records, grades or decides turns.
// Moods (shared/voice/presenceMood.js PRESENCE_MOODS): Practice's own (speaking, preparing, reading, listening, tap,
// thinking, typing, paused, studying) plus 'review' (words on screen to
// check) and 'error' (voice stopped; typing offered).
export default function VoicePresence({mood='preparing',className=''}){
 return <div className={('jv-presence '+className).trim()} data-mood={mood} aria-hidden="true">
  <span className="jv-orb"><BrandFlame/></span><span className="jv-ring"/><span className="jv-ring jv-ring-2"/>
 </div>;
}
