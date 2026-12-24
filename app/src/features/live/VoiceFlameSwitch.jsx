import {useEffect,useState,useSyncExternalStore} from 'react';
import {getVoice,subscribeVoice,setVoiceFlame} from './liveVoiceStore.js';
import {createOwnerPasskeyClient} from './ownerPasskeyClient.js';
import LiveMinutes from './LiveMinutes.jsx';
import './VoiceFlameSwitch.css';

// Profile's on/off for the flame in the bottom menu (owner, Dec 13 2026:
// "Switch in Profile"). Shown only where the flame exists (preview builds).
// The microphone is only ever on after the flame is tapped.
export default function VoiceFlameSwitch(){
 const v=useSyncExternalStore(subscribeVoice,getVoice,getVoice);
 // For the signed-in owner only: which model he teaches with.
 const [model,setModel]=useState('');
 useEffect(()=>{let on=true;if(v.ready)createOwnerPasskeyClient().status().then(s=>{if(on)setModel(s?.models?.teaching||'');}).catch(()=>{});return()=>{on=false;};},[v.ready]);
 if(!v.ready)return null;
 return <section className="vfs" aria-label="Jeremiah voice">
  <div className="vfs-text">
   <p className="ld-eyebrow">Jeremiah voice · preview</p>
   <h3>Talk to Jeremiah anywhere</h3>
   <p>The flame in the menu. Tap it and say where to go or what to ask. The microphone is only on after you tap.</p>
   <LiveMinutes live={v.live}/>
   <p><a className="ld-link" href="#tell-jeremiah">Tell Jeremiah what you think of the app</a></p>
   {model&&<p>Teaching model: <strong>{model}</strong><br/><a className="ld-link" href="#answerCheck">Check his answers</a></p>}
  </div>
  <label className="vfs-toggle">
   <input type="checkbox" role="switch" checked={v.enabled} onChange={e=>setVoiceFlame(e.target.checked)}/>
   <span className="vfs-track" aria-hidden="true"><span className="vfs-thumb"/></span>
   <span className="vfs-state">{v.enabled?'On':'Off'}</span>
  </label>
 </section>;
}
