import {useState,useSyncExternalStore} from 'react';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {flameState} from './liveFlameState.js';
import {getVoice,subscribeVoice,tapVoice,copyVoiceTranscript,setVoice} from './liveVoiceStore.js';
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

export default function NavFlame({onAsk,askCurrent=false}){
 const v=useSyncExternalStore(subscribeVoice,getVoice,getVoice);
 const [copied,setCopied]=useState(false);
 // Voice off (or not available): the same flame, grayed, opens typed Ask.
 if(!v.enabled)return <div className="nf-slot">
  <button type="button" className="nf-button nf-off" onClick={onAsk} aria-label="Ask Jeremiah" aria-current={askCurrent?'page':undefined}>
   <VoicePresence mood="idle" className="nf-presence"/>
  </button>
  <span className={'nf-label nf-label-off'+(askCurrent?' nf-label-current':'')}>Ask Jeremiah</span>
 </div>;
 async function copy(){if(await copyVoiceTranscript()){setCopied(true);setTimeout(()=>setCopied(false),1800);}}
 const state=flameState(v.phase,v.live);
 const view=VIEW[state]||VIEW.idle;
 return <div className="nf-slot">
  {(state!=='idle'&&v.status||v.hasTranscript)&&<div className="nf-status" role="status" aria-live="polite">
   {state!=='idle'&&v.status&&<p>{v.status}</p>}
   {v.hasTranscript&&<p className="nf-copy-row">
    <button type="button" className="nf-copy" onClick={copy}>{copied?'Copied ✓':'Copy transcript'}</button>
    {!v.live&&<button type="button" className="nf-copy nf-dismiss" aria-label="Dismiss" onClick={()=>setVoice({hasTranscript:false})}>✕</button>}
   </p>}
  </div>}
  <button type="button" className={'nf-button nf-'+state} onClick={tapVoice} disabled={state==='connecting'}
   aria-label={v.live?'End talking with Jeremiah':'Talk with Jeremiah'} aria-pressed={v.live}>
   <VoicePresence mood={view.mood} className="nf-presence"/>
  </button>
  <span className={'nf-label'+(v.live?' nf-label-on':'')}>{view.label}</span>
 </div>;
}
