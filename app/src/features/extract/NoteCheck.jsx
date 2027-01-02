import Limit from './Limit.jsx';
import {useEffect,useRef,useState} from 'react';
import {getNote,putNote} from '../notes/notesStore.js';
import {ask,ideasAsText,outlineText,problem} from './extractJob.js';
import {pdfPages} from './pdfPages.js';
import {money,PRICE} from './searchAll.js';
// "I'd like to compare to someone's actual notes" (owner, Jan 2 2027). His real notes go in,
// and it says plainly what ours missed. If he likes how they're written, later notes follow.
export default function NoteCheck({n,reload}){
 const [open,setOpen]=useState(false),[who,setWho]=useState(''),[real,setReal]=useState(''),[busy,setBusy]=useState(''),[why,setWhy]=useState(''),[style,setStyle]=useState(null),file=useRef(null),c=n.check;
 useEffect(()=>{if(open||c)ask('style',{}).then(r=>setStyle(r.style)).catch(()=>{});},[open,c]);
 async function pick(e){const f=e.target.files?.[0];e.target.value='';if(!f)return;setWhy('');setBusy('read');try{const {pages}=await pdfPages(await f.arrayBuffer()),t=pages.join('\n\n').trim();if(t.length<200)throw Object.assign(new Error('scan'),{reason:'pdf-scan'});setReal(t.slice(0,60_000));if(!who)setWho(f.name.replace(/\.pdf$/i,''));}catch(x){setWhy(x.reason||'pdf-bad');}setBusy('');}
 async function check(e){
  e.preventDefault();setBusy('check');setWhy('');
  try{const {ideas}=await ask('check',{ours:n.ideas.outlines?.length?outlineText(n.ideas.outlines).join('\n'):ideasAsText(n),real});const now=await getNote(n.id);await putNote({...now,check:{...ideas,from:who.trim()||'Someone’s notes'}});setOpen(false);setReal('');await reload();}
  catch(x){setWhy(x.reason||'storage');}
  setBusy('');
 }
 const use=async s=>{setBusy('style');setWhy('');try{setStyle((await ask('style',{op:'set',style:s})).style);}catch(x){setWhy(x.reason||'list');}setBusy('');};
 const mine=style&&c&&style.from===c.from;
 return <section className="nc">{c&&<div className="ex-all"><h3>Beside {c.from}</h3><p>{c.verdict}</p>
   {c.missed.length>0&&<><h4>What ours missed</h4><ul>{c.missed.map((t,i)=><li key={i}>{t}</li>)}</ul></>}
   {c.better.length>0&&<><h4>What theirs does better</h4><ul>{c.better.map((t,i)=><li key={i}>{t}</li>)}</ul></>}
   {c.guide.length>0&&(mine?<p><strong>Your notes are now written this way.</strong> Write these again to see it.</p>:<button type="button" className="nt-gold" disabled={!!busy} onClick={()=>void use({from:c.from,guide:c.guide})}>{busy==='style'?'Saving…':'Write my notes this way from now on'}</button>)}</div>}
  {style&&<p className="ex-tip">New notes follow the style of {style.from}. <button type="button" className="nc-link" disabled={!!busy} onClick={()=>void use(null)}>Go back to the usual style</button></p>}
  {open?<form className="pp-form" onSubmit={e=>void check(e)}><label>Whose notes?<input value={who} placeholder="Pastor Lovelace, One God" onChange={e=>setWho(e.target.value)}/></label>
    <label>Their notes<textarea rows={8} required value={real} onChange={e=>setReal(e.target.value)}/></label><p className="ex-tip">Paste them, choose a PDF, or tap inside the box and use Scan Text on the paper. The same message is best, but any good notes will do for style.</p>
    <input ref={file} type="file" accept=".pdf,application/pdf" hidden onChange={e=>void pick(e)}/><button type="button" className="ex-pick" disabled={!!busy} onClick={()=>file.current?.click()}>{busy==='read'?'Reading it…':'Choose a PDF'}</button>
    <button className="nt-gold" disabled={!!busy||real.trim().length<200}>{busy==='check'?'Comparing. This takes a minute or so…':`Compare them, about ${money(PRICE.write)}`}</button><div className="ac-row"><button type="button" onClick={()=>setOpen(false)}>Cancel</button></div></form>
   :<button type="button" className="ex-pick" onClick={()=>setOpen(true)}>Compare with someone’s real notes</button>}
  {why&&<p className="nt-problem" role="alert">{problem(why)}</p>}{why==='budget'&&<Limit/>}</section>;
}
