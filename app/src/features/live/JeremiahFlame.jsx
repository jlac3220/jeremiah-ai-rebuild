import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import './JeremiahFlame.css';

// The floating flame (owner, Dec 13 2026): the same flame as Ask and Practice
// (shared VoicePresence), small, always in the corner. Tap to talk to
// Jeremiah; it stops listening by itself when you finish (a second tap
// stops it early). The microphone is off otherwise.
//
// state: idle | connecting | speaking | listening (your turn) | talking | thinking | error
const VIEW=Object.freeze({
 idle:{mood:'tap',label:'Tap to start'},
 connecting:{mood:'preparing',label:'Connecting…'},
 speaking:{mood:'speaking',label:'Tap to talk'},
 listening:{mood:'tap',label:'Tap to talk'},
 talking:{mood:'listening',label:'Listening…'},
 thinking:{mood:'thinking',label:'One moment'},
 error:{mood:'error',label:'Tap to try again'},
});

// labels: per-page wording, e.g. Ask's "Listening · tap to end".
export default function JeremiahFlame({state='idle',onTap,disabled=false,labels={}}){
 const v={...(VIEW[state]||VIEW.idle),...(labels[state]?{label:labels[state]}:{})};
 return <div className="jf-wrap">
  <span className={'jf-label'+(state==='talking'?' jf-label-on':'')} aria-hidden="true">{v.label}</span>
  <button type="button" className={'jf-button jf-'+state} onClick={onTap} disabled={disabled||state==='connecting'}
   aria-label={'Jeremiah: '+v.label} aria-pressed={state==='talking'}>
   <VoicePresence mood={v.mood} className="jf-presence"/>
  </button>
 </div>;
}
