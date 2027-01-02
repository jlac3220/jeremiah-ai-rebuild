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
  <header className="sn-top" style={n?.scene?{'--scene':`url(/images/discovery/${n.scene}.webp)`}:undefined}><div><h1>{n?.title||'Notes'}</h1>{n?.person&&<p className="sn-who">{n.person}</p>}{n&&<p className="sn-at">{[n.place,n.date].filter(Boolean).join(' • ')}</p>}</div></header>
  <div className="sn-body">
   {n?.link&&<a className="sn-watch" href={n.link} target="_blank" rel="noreferrer">{/youtu/.test(n.link)?'Watch the message':'Hear the message'}</a>}
   {n?n.outlines.length>0&&<Outline list={n.outlines}/>:why?<div role="alert"><p>{why==='gone'?'These notes aren’t shared any more. Ask the person who sent them for a new link.':'The notes didn’t open. Check your connection and try again.'}</p>{why!=='gone'&&<button type="button" className="sn-watch" onClick={()=>setGo(go+1)}>Try again</button>}</div>:<p role="status">Opening the notes…</p>}
   {n?.outlines.length>0&&<footer><img src="/brand/jeremiah-glass.svg" alt="" width="36" height="48"/><p><strong>Jeremiah</strong>These are our own notes on this message, written with AI. They aren’t the preacher’s words, and they can miss something. Search the Scriptures for yourself. Bible text is King James.</p></footer>}
  </div></main>;
}
