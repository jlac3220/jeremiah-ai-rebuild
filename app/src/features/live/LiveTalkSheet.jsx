import {Suspense,lazy,useEffect,useRef,useState} from 'react';
import {LIVE_MOCK_PREVIEW_BUILD} from './liveRoute.js';
import './JeremiahLiveMock.css';

// Live Jeremiah inside Lessons and Scripture Practice (assignment #81
// 7412625248; brief #91 7412509786). The learner CHOOSES voice with this
// button; the sheet opens the same gated, server-authorized conversation as
// Ask's "Talk with Jeremiah" (LiveConversation.jsx) with an explicit surface
// context. Preview builds only (the same flag as #live-voice); the server
// route itself stays closed (404/403/503) until the owner's preview
// configuration and approvals are in place, and the sheet then says so.
const LiveConversation=lazy(()=>import('./LiveConversation.jsx'));

export function LiveTalkButton({surface,context,label='Talk with Jeremiah',className='',onOpen,onHandoff=null,enabled=LIVE_MOCK_PREVIEW_BUILD}){
 const [open,setOpen]=useState(false);
 if(!enabled)return null;
 return <>
  <button type="button" className={'jl-talk-entry '+className} data-live-surface={surface?.kind} onClick={()=>{onOpen?.();setOpen(true);}} aria-haspopup="dialog">
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>
   <span>{label}</span><small>Owner preview</small>
  </button>
  {open&&<LiveTalkSheet surface={surface} context={context} onHandoff={onHandoff} onClose={()=>setOpen(false)}/>}
 </>;
}

export default function LiveTalkSheet({surface,context,onClose,onHandoff=null}){
 const close=useRef(null);
 useEffect(()=>{
  const prev=document.activeElement;close.current?.focus();
  const onKey=e=>{if(e.key==='Escape')onClose();};
  document.addEventListener('keydown',onKey);
  const overflow=document.body.style.overflow;document.body.style.overflow='hidden';
  return ()=>{document.removeEventListener('keydown',onKey);document.body.style.overflow=overflow;prev?.focus?.();};
 },[onClose]);
 return <div className="jl jl-sheet-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="jl-sheet" role="dialog" aria-modal="true" aria-labelledby="jl-sheet-title">
   <header className="jl-sheet-head">
    <div>
     <p className="jl-eyebrow">Owner voice preview</p>
     <h2 id="jl-sheet-title">Talk with Jeremiah</h2>
     {context&&<p className="jl-sheet-context" data-testid="live-context">{context}</p>}
    </div>
    <button type="button" ref={close} className="jl-quiet jl-sheet-close" onClick={onClose}>Done</button>
   </header>
   <div className="jl-sheet-body">
    <Suspense fallback={<p className="jl-hint" role="status">Opening…</p>}>
     <LiveConversation surface={surface} compact onHandoff={onHandoff?q=>{onClose();onHandoff(q);}:null}/>
    </Suspense>
   </div>
  </section>
 </div>;
}
