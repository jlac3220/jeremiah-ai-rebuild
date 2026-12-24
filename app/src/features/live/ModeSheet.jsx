import {useEffect,useRef,useState} from 'react';
import {OFFER_LIVE_EVENT,setVoiceFlame} from './liveVoiceStore.js';
import {useLiveMode} from './useLiveMode.js';
import './ModeSheet.css';

// Turning Jeremiah Live on (owner, Dec 24 2026: "app comes alive"). The flame lights, and
// only a second tap starts a call, so nothing listens or costs before they say so.
export default function ModeSheet(){
 const sheet=useRef(null),then=useRef(null);const live=useLiveMode();const [label,setLabel]=useState('Say hello');
 useEffect(()=>{
  const open=e=>{then.current=e.detail;setLabel(e.detail?.label||'Say hello');if(!sheet.current.open)sheet.current.showModal();};
  window.addEventListener(OFFER_LIVE_EVENT,open);return ()=>window.removeEventListener(OFFER_LIVE_EVENT,open);
 },[]);
 // The whole app knows which mode it is in, for how it looks.
 useEffect(()=>{document.documentElement.dataset.mode=live?'live':'basic';return ()=>{delete document.documentElement.dataset.mode;};},[live]);
 const close=()=>sheet.current?.close();
 return <dialog ref={sheet} className={'mode-sheet'+(live?' is-live':'')} aria-labelledby="mode-title" onClick={e=>{if(e.target===sheet.current)close();}}>
  <div className="mode-inside">
   <button type="button" className="mode-close" aria-label="Close" onClick={close}>×</button>
   <img src="/brand/ask-glass.webp" alt=""/>
   <div aria-live="polite">
    <h2 id="mode-title">{live?'Jeremiah is live':'Turn on Jeremiah Live'}</h2>
    {live?<p>Tap when you’re ready to talk. The microphone stays off until you do.</p>
     :<><p>The app comes alive. He talks with you, listens, and teaches out loud.</p>
      <ul><li>Talk with him on any page</li><li>Take lesson one out loud</li><li>Say your verses while he coaches you</li></ul></>}
   </div>
   {live?<><button type="button" className="mode-go" onClick={()=>{close();then.current?.run?.();}}>{label}</button><button type="button" className="mode-quiet" onClick={close}>Not right now</button></>
    :<><button type="button" className="mode-go" onClick={()=>setVoiceFlame(true)}>Turn on Live</button><button type="button" className="mode-quiet" onClick={()=>{close();window.location.hash='askJeremiah';}}>Type a question instead</button></>}
  </div>
 </dialog>;
}
