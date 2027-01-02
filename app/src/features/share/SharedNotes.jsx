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
 // The notes stay closed until they're asked for (owner, Jan 2 2027: "Why are the notes here?").
 // The address changes with them, so the phone's own Back button closes them again.
 const [reading,setReading]=useState(()=>location.hash==='#notes');
 useEffect(()=>{const f=()=>{setReading(location.hash==='#notes');window.scrollTo(0,0);};window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f);},[]);
 const back=()=>{history.replaceState(null,'',location.pathname+location.search);setReading(false);window.scrollTo(0,0);};
 const play=n?.link&&<a href={n.link} target="_blank" rel="noreferrer"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>{/youtu/.test(n.link)?'Watch':'Listen'}</a>;
 if(n&&reading)return <main className="sn nt-page">
  <header className="sn-bar"><div><button type="button" onClick={back}>‹ Back</button>{play}</div></header>
  <div className="sn-body"><h1>{n.title}</h1><p className="sn-by">{[n.person,n.place,n.date].filter(Boolean).join(' • ')}</p>
   <Outline list={n.outlines}/>
   <footer><img src="/brand/jeremiah-glass.svg" alt="" width="36" height="48"/><p><strong>Jeremiah</strong>These are our own notes on this message, written with AI. They aren’t the preacher’s words, and they can miss something. Search the Scriptures for yourself. Bible text is King James.</p></footer>
  </div></main>;
 return <main className="sn sn-cover nt-page"><div className="sn-top"><img className="sn-flame" src="/brand/ask-glass.webp" alt="" width="1536" height="1024"/>
  <div><p className="sn-name">Jeremiah</p>{n?<><h1>{n.title}</h1>{n.person&&<p className="sn-who">{n.person}</p>}<p className="sn-at">{[n.place,n.date].filter(Boolean).join(' • ')}</p>
    <div className="sn-two">{play}<button type="button" onClick={()=>{location.hash='notes';}}>Read the notes</button></div></>
   :why?<div role="alert"><p>{why==='gone'?'These notes aren’t shared any more. Ask the person who sent them for a new link.':'The notes didn’t open. Check your connection and try again.'}</p>{why!=='gone'&&<div className="sn-two"><button type="button" onClick={()=>{setWhy('');setGo(go+1);}}>Try again</button></div>}</div>:<p role="status">Opening…</p>}</div></div></main>;
}
