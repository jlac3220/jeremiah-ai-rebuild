import {useEffect,useRef,useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import JeremiahFlame from './JeremiahFlame.jsx';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {createOwnerPasskeyClient,passkeySupported} from './ownerPasskeyClient.js';
import {parseGoTo,goToResult,savePendingGo,takePendingGo,openAppPlace} from './liveNavigation.js';
import {flameState} from './liveFlameState.js';
import './JeremiahLiveMock.css';
import './JeremiahLivePractice.css';

// Real-time "Talk with Jeremiah" (Ask, live). One continuous GPT-Live call
// (realtimeTalkClient.js); doctrine comes only from the approved standards,
// and what he says is checked right after.
// Owner, Dec 13 2026: the floating flame (the same flame as Practice) is how
// you talk to him: tap to talk, tap when done; "always listening" is an
// advanced switch. He can move you around by voice ("start my review"), and a
// question asked during Practice arrives here (liveNavigation.js).
// Reachable at #talk in preview builds only (liveRoute.js); the server route
// is owner-only and 404 unless the trial preview is switched on.
const storage=()=>{try{return window.localStorage;}catch{return null;}};
const session=()=>{try{return window.sessionStorage;}catch{return null;}};
// Ask's own advanced switch: keep the conversation open until the flame is tapped.
const NO_IDLE_KEY='jeremiah.live.askNoIdleEnd.v1';
const noIdleOn=st=>{try{return st?.getItem(NO_IDLE_KEY)==='on';}catch{return false;}};
const setNoIdle=(st,on)=>{try{if(on)st?.setItem(NO_IDLE_KEY,'on');else st?.removeItem(NO_IDLE_KEY);}catch{/* optional */}};
const READY='Tap the flame to start a conversation. Tap it again, or go quiet, to end.';

export default function JeremiahRealtimeTalk(){
 const [phase,setPhase]=useState('idle');
 const [status,setStatus]=useState(READY);
 const [lines,setLines]=useState([]);
 const [muted,setMuted]=useState(false);
 const [needOwner,setNeedOwner]=useState(false);
 const [ownerBusy,setOwnerBusy]=useState(false);
 const [copied,setCopied]=useState(false);
 const [always,setAlways]=useState(()=>noIdleOn(storage()));
 // A question asked during Practice ("I have a question about the Shema").
 const [question]=useState(()=>{const g=takePendingGo(session());return g?.route==='talk'?g.question:'';});
 const talk=useRef(null);
 const endRef=useRef(null);

 // Moving around by voice: from here, only the Practice places.
 const tools=useRef({names:['go_to'],run:async(_name,args)=>{
  const go=parseGoTo(args);
  if(go?.hash){setTimeout(()=>openAppPlace(go),2600);return JSON.stringify(goToResult(go));} // the rest of the app
  if(!go||go.route!=='talk-practice')return JSON.stringify(go?{opened:'ask_jeremiah',then:'You are already in Ask Jeremiah. Just answer.'}:goToResult(null));
  savePendingGo(session(),go);
  setTimeout(()=>{window.location.hash='talk-practice';},2600); // after he confirms
  return JSON.stringify(goToResult(go));
 }});

 useEffect(()=>()=>talk.current?.close(),[]);
 useEffect(()=>{endRef.current?.scrollIntoView?.({block:'nearest',behavior:'smooth'});},[lines]);

 const live=!['idle','ended','error'].includes(phase);
 function connect(){
  setNeedOwner(false);
  talk.current?.close();
  talk.current=createRealtimeTalk({
   // Ask is a conversation (owner, Dec 13): one tap starts it, then it is
   // hands-free until a quiet minute ends it or the flame is tapped again.
   // He greets first, so you hear right away that it is on (Dec 13: tapped
   // again thinking nothing happened, which ended the call).
   mode:'talk',localTools:tools.current,tapToTalk:false,speakFirst:true,idleEndMs:always?0:45000,
   startedStatus:'Connected. Jeremiah will say hello; then just talk. Tap the flame to end.',
   onPhase:setPhase,onStatus:setStatus,onLines:setLines,
   onEnded:msg=>{setMuted(false);if(msg==='owner-only'){setNeedOwner(true);setStatus('Only the owner can talk here. Verify it’s you first.');}else if(msg)setStatus(msg);},
  });
  talk.current.start().catch(()=>{setPhase('error');setStatus('Could not start. Try again.');});
 }
 function tapFlame(){
  const t=talk.current;
  if(!live||!t?.isLive()){connect();return;}
  t.end();
 }
 async function verifyOwner(){
  setOwnerBusy(true);
  try{await createOwnerPasskeyClient().verify();setNeedOwner(false);setStatus('Verified. '+READY);}
  catch{setStatus('Passkey check didn’t finish. Try again.');}
  finally{setOwnerBusy(false);}
 }
 function toggleAlways(){const next=!always;setAlways(next);setNoIdle(storage(),next);setStatus(next?'Conversations stay open until you tap the flame. Starts next time.':'A quiet 45 seconds ends the conversation. Starts next time.');}
 async function copy(){
  const t=talk.current?.transcript()||'';
  if(!t){setStatus('Nothing to copy yet.');return;}
  try{await navigator.clipboard.writeText(t);}
  catch{const a=document.createElement('textarea');a.value=t;a.setAttribute('readonly','');a.style.position='fixed';a.style.opacity='0';document.body.append(a);a.select();try{document.execCommand('copy');}catch{/* unsupported */}a.remove();}
  setCopied(true);setTimeout(()=>setCopied(false),1800);
 }

 return <div className="jl lp-page">
  <header className="jl-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">Owner private test</span></div>
   <a className="jl-back" href="#askJeremiah">← Ask Jeremiah</a>
   <h1>Talk with Jeremiah</h1>
   <p>A real-time spoken conversation about Jeremiah’s approved standards (KJV). Adult owner trial; not graded; nothing is stored. <a href="#talk-practice" style={{color:"#FFD9A0"}}>Practice memorizing Scripture with him →</a></p>
  </header>
  <main className="jl-body">
   <div className="jl-conversation" data-surface="ask" data-phase={phase}>
    <p className="jl-mock-note" role="note">Jeremiah is an AI Bible teaching tool. Private owner preview.</p>
    {question&&!lines.length&&<section className="jl-card" aria-label="Your question">
     <p className="jl-eyebrow">Your question from Practice</p>
     <p className="lp-screen">“{question}”</p>
     <p className="jl-hint">Tap the flame and ask it.</p>
    </section>}
    <p className="lp-status" role="status" aria-live="polite">{muted?'Muted. Tap the flame to unmute.':status}</p>
    {needOwner&&<div className="jl-controls">
     {passkeySupported()?<button type="button" className="jl-quiet" disabled={ownerBusy} onClick={verifyOwner}>Verify it’s you (passkey)</button>
      :<p className="jl-hint">This browser can’t use passkeys. Use Safari or a current Chrome.</p>}
    </div>}
    {live&&<div className="jl-controls lp-call"><button type="button" className="jl-end" onClick={()=>talk.current?.end()}>End call</button></div>}
    {lines.length>0&&<section className="jl-card jl-captions" aria-label="Captions">
     <p className="jl-eyebrow">Captions <span>(checked right after he speaks)</span></p>
     <ol className="lp-captions">{lines.filter(l=>l.text.trim()).map((l,i)=><li key={i} className={'jl-line jl-'+l.who}>
      <span className="jl-who">{l.who==='you'?'You (as heard)':'Jeremiah'}</span>
      <span className="jl-text">{l.text.trim()}</span>
      {l.flag&&<span className="jl-source">⚠ {l.flag}</span>}
     </li>)}<li ref={endRef} aria-hidden="true"/></ol>
    </section>}
    <div className="jl-controls" style={{marginTop:14}}>
     <button type="button" className="jl-quiet" onClick={copy}>{copied?'Copied ✓':'Copy transcript'}</button>
    </div>
    <label className="lp-switch"><input type="checkbox" checked={always} onChange={toggleAlways}/> Keep talking until I end it (advanced). Off: a quiet 45 seconds ends the conversation.</label>
   </div>
  </main>
  <JeremiahFlame state={flameState(phase,live)} onTap={tapFlame} labels={{idle:'Tap to talk',listening:'Listening · tap to end',talking:'Listening · tap to end',speaking:'Tap to end',thinking:'Tap to end'}}/>
 </div>;
}
