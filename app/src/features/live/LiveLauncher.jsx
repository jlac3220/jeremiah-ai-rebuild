import {useState} from 'react';
import JeremiahFlame from './JeremiahFlame.jsx';
import {LIVE_MOCK_PREVIEW_BUILD,openLiveRoute} from './liveRoute.js';
import './LiveLauncher.css';

// The floating flame in the rest of the app (owner, Dec 13 2026: "Any way to
// see these features in the whole app now?" "Go"). Preview builds only, like
// every Live route; the server stays owner-only. Tap the flame, pick Ask or
// Practice. Voice navigation from here comes later.
const LIVE_PLACES=Object.freeze([
 {hash:'talk',title:'Talk with Jeremiah',sub:'Ask about the lessons, hands-free'},
 {hash:'talk-practice',title:'Practice with Jeremiah',sub:'Memorize Scripture out loud'},
]);

export default function LiveLauncher({enabled=LIVE_MOCK_PREVIEW_BUILD,aboveNav=false}){
 const [open,setOpen]=useState(false);
 if(!enabled)return null;
 const go=hash=>{setOpen(false);openLiveRoute(hash);};
 return <div className={'ll'+(aboveNav?' ll-above-nav':'')}>
  {open&&<>
   <button type="button" className="ll-scrim" aria-label="Close" onClick={()=>setOpen(false)}/>
   <div className="ll-sheet" role="dialog" aria-label="Jeremiah Live">
    <p className="ll-kicker">Jeremiah Live · owner preview</p>
    {LIVE_PLACES.map(p=><button key={p.hash} type="button" className="ll-option" onClick={()=>go(p.hash)}>
     <span className="ll-title">{p.title}</span><span className="ll-sub">{p.sub}</span>
    </button>)}
   </div>
  </>}
  <JeremiahFlame state="idle" onTap={()=>setOpen(v=>!v)} labels={{idle:open?'Close':'Jeremiah'}}/>
 </div>;
}
