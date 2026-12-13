import {useSyncExternalStore} from 'react';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {flameState} from './liveFlameState.js';
import {getVoice,subscribeVoice,tapVoice} from './liveVoiceStore.js';
import './NavFlame.css';

// The flame in the middle of the bottom menu (owner, Dec 13 2026: "Center of
// bottom menu"). The same Jeremiah presence as Ask and Practice. One tap: he
// says hello and you just talk; tap again (or go quiet) to end.
const VIEW=Object.freeze({
 idle:{mood:'tap',label:'Jeremiah'},
 connecting:{mood:'preparing',label:'Connecting…'},
 speaking:{mood:'speaking',label:'Tap to end'},
 listening:{mood:'listening',label:'Listening'},
 talking:{mood:'listening',label:'Listening'},
 thinking:{mood:'thinking',label:'One moment'},
 error:{mood:'error',label:'Try again'},
});

export default function NavFlame(){
 const v=useSyncExternalStore(subscribeVoice,getVoice,getVoice);
 if(!v.enabled)return null;
 const state=flameState(v.phase,v.live);
 const view=VIEW[state]||VIEW.idle;
 return <div className="nf-slot">
  {(v.live||state==='error')&&v.status&&<p className="nf-status" role="status" aria-live="polite">{v.status}</p>}
  <button type="button" className={'nf-button nf-'+state} onClick={tapVoice} disabled={state==='connecting'}
   aria-label={v.live?'End talking with Jeremiah':'Talk with Jeremiah'} aria-pressed={v.live}>
   <VoicePresence mood={view.mood} className="nf-presence"/>
  </button>
  <span className={'nf-label'+(v.live?' nf-label-on':'')}>{view.label}</span>
 </div>;
}
