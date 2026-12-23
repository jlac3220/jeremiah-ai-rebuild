import {useSyncExternalStore} from 'react';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {flameState} from './liveFlameState.js';
import {getVoice,subscribeVoice,tapVoice,setVoice,setVoiceFlame} from './liveVoiceStore.js';
import {isMicBlocked,micSteps} from './micHelp.js';
import './NavFlame.css';

// The flame in the middle of the bottom menu (owner, Dec 13 2026: "Center of
// bottom menu"). The same Jeremiah presence as Ask and Practice. One tap: he
// says hello and you just talk; tap again (or go quiet) to end.
const VIEW=Object.freeze({
 idle:{mood:'tap',label:'Jeremiah'},
 connecting:{mood:'preparing',label:'Connecting…'},
 speaking:{mood:'speaking',label:'Speaking'},
 listening:{mood:'listening',label:'Listening'},
 talking:{mood:'listening',label:'Listening'},
 thinking:{mood:'thinking',label:'Thinking'},
 error:{mood:'error',label:'Try again'},
});

const quiet=()=>setVoice({phase:'idle',status:''});

export default function NavFlame({onAsk,askCurrent=false}){
 const v=useSyncExternalStore(subscribeVoice,getVoice,getVoice);
 const blocked=!v.live&&isMicBlocked(v.status);
 // Off is the still flame in color (owner, Dec 22 2026, replacing the gray).
 // The earlier rule: grayed means he isn't doing anything (Dec 14: "grayed out
 // means he isn't doing anything… he is your assistant"; "hitting it turns him
 // on"). Switched off in Profile: one tap switches him back on and starts the
 // talk. Typed chat is Chat in the menu. Only where voice doesn't exist in
 // this build does the grayed flame open typed Ask.
 if(!v.enabled)return <div className="nf-slot">
  <button type="button" className="nf-button nf-off" onClick={v.ready?()=>{setVoiceFlame(true);tapVoice();}:onAsk}
   aria-label={v.ready?'Talk with Jeremiah':'Ask Jeremiah'} aria-current={!v.ready&&askCurrent?'page':undefined}>
   <VoicePresence mood="idle" className="nf-presence"/>
  </button>
  <span className={'nf-label nf-label-off'+(!v.ready&&askCurrent?' nf-label-current':'')}>{v.ready?'Jeremiah':'Ask Jeremiah'}</span>
 </div>;
 // What was said is in Ask, to read again or copy; no need to offer it there.
 const offer=v.hasTranscript&&!v.live&&!askCurrent;
 const state=flameState(v.phase,v.live);
 const view=VIEW[state]||VIEW.idle;
 const resting=state==='idle'; // not talking: the grayed flame
 return <div className="nf-slot">
  {/* During a call it stays out of the page's way unless there is something to say. */}
  {blocked&&<div className="nf-status nf-mic" role="status">
   <strong>{v.status}</strong>
   <ol>{micSteps(v.status).map(s=><li key={s}>{s}</li>)}</ol>
   <p className="nf-copy-row">
    <button type="button" className="nf-copy" onClick={()=>{quiet();onAsk?.();}}>Type instead</button>
    <button type="button" className="nf-copy nf-dismiss" onClick={quiet}>Close</button>
   </p>
  </div>}
  {!blocked&&(state!=='idle'&&v.status||offer)&&<div className="nf-status" role="status" aria-live="polite">
   {state!=='idle'&&v.status&&<p>{v.status}</p>}
   {offer&&<p className="nf-copy-row">
    <button type="button" className="nf-copy" onClick={()=>{setVoice({hasTranscript:false});onAsk?.();}}>See what we said</button>
    <button type="button" className="nf-copy nf-dismiss" aria-label="Dismiss" onClick={()=>setVoice({hasTranscript:false})}>✕</button>
   </p>}
  </div>}
  <button type="button" className={'nf-button nf-'+state+(resting?' nf-off':'')} onClick={tapVoice} disabled={state==='connecting'}
   aria-label={v.live?'End talking with Jeremiah':'Talk with Jeremiah'} aria-pressed={v.live}>
   <VoicePresence mood={resting?'idle':view.mood} className="nf-presence"/>
  </button>
  <span className={'nf-label'+(v.live?' nf-label-on':'')+(resting?' nf-label-off':'')}>{view.label}</span>
 </div>;
}
