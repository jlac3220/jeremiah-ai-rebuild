import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {memberHere} from '../../account/member.js';
import {getRecorder,subscribeRecorder} from '../notes/sermonRecorder.js';
import {getVoice,subscribeVoice} from './liveVoiceStore.js';
import {ownerHere} from './ownerPasskeyClient.js';
import {editNote,getThoughts,openThoughts,sendThoughts,startThoughts,stopThoughts,subscribeThoughts,throwAway,writeOut} from './thoughts.js';
import './RecordThoughts.css';

const clock=ms=>`${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}`;
const AWAY=/^#\/?(tell-jeremiah|answerCheck|people|lesson-aloud|notes|talk)/;
// It says its name when they arrive, then tucks into the edge. Tap it or swipe it out.
let introduced=false;
function Tab({has}){
 const [out,setOut]=useState(!introduced),from=useRef(-1e4),open=()=>{from.current=-1e4;openThoughts(true);};
 useEffect(()=>{if(introduced)return undefined;const id=setTimeout(()=>{introduced=true;setOut(false);},7000);return()=>clearTimeout(id);},[]);
 return <button type="button" className={'rt-tab'+(out||has?' is-out':'')} aria-label={has?'Finish and send what you recorded':'Record what you think of the app'}
  onPointerDown={e=>{from.current=e.clientX;}} onPointerMove={e=>{if(from.current-e.clientX>14)open();}} onPointerUp={()=>{from.current=-1e4;}} onClick={open}><span><i aria-hidden="true"/><b>{has?'Finish and send':'Record what you think'}</b></span></button>;
}
// On every screen, for the people he invited: tap, look around, and say what you think.
export default function RecordThoughts(){
 const t=useSyncExternalStore(subscribeThoughts,getThoughts,getThoughts),voice=useSyncExternalStore(subscribeVoice,getVoice,getVoice),sermon=useSyncExternalStore(subscribeRecorder,getRecorder,getRecorder);
 const [hash,setHash]=useState(()=>window.location.hash),[typed,setTyped]=useState(''),[sending,setSending]=useState(false),[note,setNote]=useState(''),[sent,setSent]=useState(false);
 const sheet=useRef(null);
 useEffect(()=>{const f=()=>setHash(window.location.hash);window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f);},[]);
 useEffect(()=>{const d=sheet.current;if(!d)return;if(t.open&&!d.open)d.showModal();if(!t.open&&d.open)d.close();},[t.open]);
 const allowed=memberHere()||ownerHere();
 if(!allowed||!voice.ready)return null;
 const has=t.notes.length>0||t.writing>0,recording=t.phase==='recording';
 const close=()=>{openThoughts(false);setNote('');setSent(false);};
 async function send(){
  setSending(true);setNote('');
  try{await sendThoughts(typed);setTyped('');setSent(true);}catch(e){setNote(e.message);}
  setSending(false);
 }
 const start=()=>{setSent(false);setNote('');void startThoughts();};
 return <>
  {recording?<div className="rt-bar" role="status"><i aria-hidden="true"/><span>Recording {clock(t.ms)}</span><button type="button" onClick={()=>{void stopThoughts();}}>Stop</button></div>
   :!voice.live&&!sermon.recording&&!AWAY.test(hash)&&<Tab has={has}/>}
  <dialog ref={sheet} className="mode-sheet rt-sheet" aria-labelledby="rt-title" onClose={close} onClick={e=>{if(e.target===sheet.current)close();}}>
   <div className="mode-inside">
    <button type="button" className="mode-close" aria-label="Close" onClick={close}>×</button>
    {sent?<><h2 id="rt-title">Thank you</h2><p>It’s been sent, just as you said it.</p><button type="button" className="mode-go" onClick={close}>Keep looking around</button><button type="button" className="mode-quiet" onClick={start}>Record more</button></>
    :!has?<><h2 id="rt-title">Tell us what you think</h2>
      <p>Tap Record, then look around the app and talk. Say what you like, what’s confusing and what doesn’t work. You can stop anytime.</p>
      <p className="rt-small">You’ll always find this at the red dot on the right edge. Tap it or swipe it out.</p>
      <p className="rt-small">OpenAI turns your voice into words, and the app doesn’t keep the sound. You read it before it’s sent. Your words, the screen you were on and your name go to the person who invited you.</p>
      {t.problem&&<p className="rt-problem" role="alert">{t.problem}</p>}
      <button type="button" className="mode-go" disabled={t.phase==='starting'} onClick={start}>{t.phase==='starting'?'One moment…':'Record'}</button>
      <label className="rt-type">Or type it<textarea rows={3} maxLength={3000} value={typed} onChange={e=>setTyped(e.target.value)}/></label>
      {typed.trim()&&<button type="button" className="mode-go" disabled={sending} onClick={send}>{sending?'Sending…':'Send it'}</button>}{note&&<p className="rt-problem" role="alert">{note}</p>}</>
    :<><h2 id="rt-title">Look it over, then send it</h2>
      <p>Fix anything that came out wrong. Nothing has been sent yet.</p>
      <div className="rt-notes">{t.notes.map((n,i)=><label key={i}>{n.page}<textarea rows={Math.min(8,Math.max(2,Math.ceil(n.text.length/38)))} maxLength={3000} value={n.text} onChange={e=>editNote(i,e.target.value)}/></label>)}
       <label>Anything else?<textarea rows={2} maxLength={3000} value={typed} onChange={e=>setTyped(e.target.value)}/></label></div>
      {t.writing>0&&!t.problem&&<p role="status">Writing out what you said…</p>}
      {t.problem&&<><p className="rt-problem" role="alert">{t.problem}</p>{t.writing>0&&<button type="button" className="mode-quiet" onClick={()=>{void writeOut();}}>Write it out</button>}</>}
      {note&&<p className="rt-problem" role="alert">{note}</p>}
      <button type="button" className="mode-go" disabled={sending||(t.writing>0&&!t.problem)||!(typed.trim()||t.notes.some(n=>n.text.trim()))} onClick={send}>{sending?'Sending…':'Send it'}</button>
      <button type="button" className="mode-quiet" disabled={sending} onClick={start}>Record more</button>
      <button type="button" className="mode-quiet" disabled={sending} onClick={()=>{setTyped('');throwAway();}}>Throw it away</button></>}
   </div>
  </dialog>
 </>;
}
