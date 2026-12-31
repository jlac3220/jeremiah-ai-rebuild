import {useEffect,useState,useSyncExternalStore} from 'react';
import {getVoice,subscribeVoice,setVoiceFlame} from './liveVoiceStore.js';
import {useLiveMode} from './useLiveMode.js';
import {memberHere} from '../../account/member.js';
import {openThoughts} from './thoughts.js';
import {createOwnerPasskeyClient,ownerHere} from './ownerPasskeyClient.js';
import LiveMinutes from './LiveMinutes.jsx';
import './ModeSheet.css';

// Profile: Basic or Jeremiah Live. Shown only where Live exists (preview builds). The
// microphone is only ever on after a tap that starts a call.
export default function VoiceFlameSwitch(){
 const v=useSyncExternalStore(subscribeVoice,getVoice,getVoice),live=useLiveMode();
 // For the signed-in owner only: which model he teaches with.
 const [model,setModel]=useState('');
 useEffect(()=>{let on=true;if(v.ready)createOwnerPasskeyClient().status().then(s=>{if(on)setModel(s?.models?.teaching||'');}).catch(()=>{});return()=>{on=false;};},[v.ready]);
 if(!v.ready)return null;
 const choice=(on,name,about)=><label><input type="radio" name="jeremiah-mode" checked={live===on} onChange={()=>setVoiceFlame(on)}/><strong>{name}</strong><span>{about}</span></label>;
 return <section className="vfs-modes" aria-label="Your Jeremiah">
  <fieldset className="mode-pick"><legend>Your Jeremiah</legend>
   {choice(false,'Basic','Read or listen to the lessons, practice verses, read the Bible, and type your questions.')}
   {choice(true,'Jeremiah Live','Everything in Basic, and he comes alive: talk with him on any page, take lesson one out loud, and say your verses while he coaches you.')}
  </fieldset>
  <div className="mode-more">
   {live&&<LiveMinutes live={v.live}/>}
   {(memberHere()||ownerHere())&&<p><button type="button" className="ld-link rt-link" onClick={()=>openThoughts(true)}>Record what you think while you look around</button></p>}
   <p><a className="ld-link" href="#tell-jeremiah">Tell Jeremiah what you think of the app</a></p>
   {model&&<p>Teaching model: <strong>{model}</strong><br/><a className="ld-link" href="#answerCheck">Check his answers</a></p>}
   {model&&<p><a className="ld-link" href="#people">Invite people to Jeremiah Live</a></p>}
  </div>
 </section>;
}
