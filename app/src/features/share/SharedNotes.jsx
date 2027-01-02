import {useEffect,useState} from 'react';
import Outline from '../extract/Outline.jsx';
import './SharedNotes.css';
// What someone sees when they open the notes he sent. No account, nothing else of his.
export default function SharedNotes({id}){
 const [n,setN]=useState(null),[why,setWhy]=useState(''),[go,setGo]=useState(0);
 useEffect(()=>{
  let on=true;fetch('/api/jeremiah/live-voice?action=shared-notes&id='+encodeURIComponent(id)).then(async r=>{const j=await r.json().catch(()=>({}));if(!on)return;if(j.ok){setN(j.notes);setWhy('');document.title=j.notes.title+' · Notes';}else setWhy(r.status===404?'gone':'busy');}).catch(()=>{if(on)setWhy('busy');});
  return()=>{on=false;};
 },[id,go]);
 return <main className="sn nt-page">
  <header className="sn-top"><img className="sn-flame" src="/brand/ask-glass.webp" alt="" width="1536" height="1024"/>
   <div><p className="sn-name">Jeremiah</p><h1>{n?.title||'Notes'}</h1>{n?.person&&<p className="sn-who">{n.person}</p>}{n&&<p className="sn-at">{[n.place,n.date].filter(Boolean).join(' • ')}</p>}
    {n&&<div className="sn-two">{n.link&&<a href={n.link} target="_blank" rel="noreferrer"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>{/youtu/.test(n.link)?'Watch':'Listen'}</a>}
     <button type="button" onClick={()=>document.getElementById('notes')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}>Read the notes</button></div>}</div></header>
  <div className="sn-body">
   {n?n.outlines.length>0&&<div id="notes"><h2>The notes</h2><Outline list={n.outlines}/></div>:why?<div role="alert"><p>{why==='gone'?'These notes aren’t shared any more. Ask the person who sent them for a new link.':'The notes didn’t open. Check your connection and try again.'}</p>{why!=='gone'&&<button type="button" className="sn-watch" onClick={()=>setGo(go+1)}>Try again</button>}</div>:<p role="status">Opening the notes…</p>}
   {n?.outlines.length>0&&<footer><img src="/brand/jeremiah-glass.svg" alt="" width="36" height="48"/><p><strong>Jeremiah</strong>These are our own notes on this message, written with AI. They aren’t the preacher’s words, and they can miss something. Search the Scriptures for yourself. Bible text is King James.</p></footer>}
  </div></main>;
}
