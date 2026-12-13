import {useEffect,useRef,useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {createOwnerPasskeyClient,passkeySupported} from './ownerPasskeyClient.js';
import './JeremiahLiveMock.css';

// Real-time "Talk with Jeremiah" (owner chose option A, Dec 12 2026). Same
// screen as the earlier Live preview (#live-voice): blue header, Jeremiah's
// presence, white cards, serif captions. Underneath it is one continuous
// GPT-Live call (realtimeTalkClient.js); doctrine comes only from the
// approved standards, and what he says is checked right after.
// Reachable at #talk in preview builds only (liveRoute.js); the server route
// is owner-only and 404 unless the trial preview is switched on.
const MOOD={connecting:'preparing',listening:'listening','user-speaking':'listening',thinking:'thinking',speaking:'speaking',muted:'paused',ended:'tap',error:'error',idle:'tap'};

export default function JeremiahRealtimeTalk(){
 const [phase,setPhase]=useState('idle');
 const [status,setStatus]=useState('Tap Start and say hello.');
 const [lines,setLines]=useState([]);
 const [muted,setMuted]=useState(false);
 const [needOwner,setNeedOwner]=useState(false);
 const [ownerBusy,setOwnerBusy]=useState(false);
 const [copied,setCopied]=useState(false);
 const talk=useRef(null);
 const endRef=useRef(null);

 useEffect(()=>{
  talk.current=createRealtimeTalk({
   onPhase:setPhase,onStatus:setStatus,onLines:setLines,
   onEnded:msg=>{setMuted(false);if(msg==='owner-only'){setNeedOwner(true);setStatus('Only the owner can talk here. Verify it’s you first.');}else if(msg)setStatus(msg);},
  });
  return ()=>talk.current?.close();
 },[]);
 useEffect(()=>{endRef.current?.scrollIntoView?.({block:'end',behavior:'smooth'});},[lines]);

 const live=!['idle','ended','error'].includes(phase);
 const start=()=>{setNeedOwner(false);talk.current.start().catch(()=>{setPhase('error');setStatus('Could not start. Try again.');});};
 async function verifyOwner(){
  setOwnerBusy(true);
  try{await createOwnerPasskeyClient().verify();setNeedOwner(false);setStatus('Verified. Tap Start and say hello.');}
  catch{setStatus('Passkey check didn’t finish. Try again.');}
  finally{setOwnerBusy(false);}
 }
 async function copy(){
  const t=talk.current?.transcript()||'';
  if(!t){setStatus('Nothing to copy yet.');return;}
  try{await navigator.clipboard.writeText(t);}
  catch{const a=document.createElement('textarea');a.value=t;a.setAttribute('readonly','');a.style.position='fixed';a.style.opacity='0';document.body.append(a);a.select();try{document.execCommand('copy');}catch{/* unsupported */}a.remove();}
  setCopied(true);setTimeout(()=>setCopied(false),1800);
 }

 return <div className="jl">
  <header className="jl-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">Owner private test</span></div>
   <a className="jl-back" href="#askJeremiah">← Ask Jeremiah</a>
   <h1>Talk with Jeremiah</h1>
   <p>A real-time spoken conversation about Jeremiah’s approved standards (KJV). Just talk: Jeremiah listens, answers, and you can interrupt him anytime. Adult owner trial; not graded; nothing is stored. <a href="#talk-practice">Practice memorizing Scripture with him →</a></p>
  </header>
  <main className="jl-body">
   <div className="jl-conversation" data-surface="ask" data-phase={phase}>
    <p className="jl-mock-note" role="note">Jeremiah is an AI Bible teaching tool. Private owner preview.</p>
    <section className={'jl-stage jl-phase-'+(phase==='speaking'?'jeremiah-speaking':phase)} aria-label="Conversation">
     <VoicePresence mood={MOOD[phase]||'tap'}/>
     <p className="jl-status" role="status" aria-live="polite">{status}</p>
     <div className="jl-controls">
      {!live&&<button type="button" className="jl-primary" onClick={start}>{phase==='idle'?'Start conversation':'Start a new conversation'}</button>}
      {live&&<button type="button" className="jl-primary" aria-pressed={muted} onClick={()=>setMuted(talk.current.toggleMute())}>{muted?'Unmute':'Mute'}</button>}
      {live&&<button type="button" className="jl-end" onClick={()=>talk.current.end()}>End</button>}
     </div>
     {needOwner&&<div className="jl-controls">
      {passkeySupported()?<button type="button" className="jl-quiet" disabled={ownerBusy} onClick={verifyOwner}>Verify it’s you (passkey)</button>
       :<p className="jl-hint">This browser can’t use passkeys. Use Safari or a current Chrome.</p>}
     </div>}
    </section>
    {lines.length>0&&<section className="jl-card jl-captions" aria-label="Captions">
     <p className="jl-eyebrow">Captions <span>(checked right after he speaks)</span></p>
     <ol>{lines.filter(l=>l.text.trim()).map((l,i)=><li key={i} className={'jl-line jl-'+l.who}>
      <span className="jl-who">{l.who==='you'?'You (as heard)':'Jeremiah'}</span>
      <span className="jl-text">{l.text.trim()}</span>
      {l.flag&&<span className="jl-source">⚠ {l.flag}</span>}
     </li>)}</ol>
     <div ref={endRef}/>
    </section>}
    <div className="jl-controls" style={{marginTop:14}}>
     <button type="button" className="jl-quiet" onClick={copy}>{copied?'Copied ✓':'Copy transcript'}</button>
    </div>
   </div>
  </main>
 </div>;
}
