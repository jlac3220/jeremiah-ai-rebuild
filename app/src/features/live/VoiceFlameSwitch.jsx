import {useSyncExternalStore} from 'react';
import {getVoice,subscribeVoice,setVoiceFlame} from './liveVoiceStore.js';
import './VoiceFlameSwitch.css';

// Profile's on/off for the flame in the bottom menu (owner, Dec 13 2026:
// "Switch in Profile"). Shown only where the flame exists (preview builds).
// The microphone is only ever on after the flame is tapped.
export default function VoiceFlameSwitch(){
 const v=useSyncExternalStore(subscribeVoice,getVoice,getVoice);
 if(!v.ready)return null;
 return <section className="vfs" aria-label="Jeremiah voice">
  <div className="vfs-text">
   <p className="ld-eyebrow">Jeremiah voice · preview</p>
   <h3>Talk to Jeremiah anywhere</h3>
   <p>The flame in the menu. Tap it and say where to go or what to ask. The microphone is only on after you tap.</p>
  </div>
  <label className="vfs-toggle">
   <input type="checkbox" role="switch" checked={v.enabled} onChange={e=>setVoiceFlame(e.target.checked)}/>
   <span className="vfs-track" aria-hidden="true"><span className="vfs-thumb"/></span>
   <span className="vfs-state">{v.enabled?'On':'Off'}</span>
  </label>
 </section>;
}
