import Limit from './Limit.jsx';
import {useEffect,useState} from 'react';
import {copyText} from '../ask-jeremiah/copyText.js';
import {verseLink} from '../notes/sermonNotes.js';
import {getNote,putNote} from '../notes/notesStore.js';
import {ask,problem} from './extractJob.js';
import {findPassages} from './scanLibrary.js';
import {money,PRICE} from './searchAll.js';
// A subject, or a standard he is thinking of writing, looked up in everything already
// scanned. Finding is free and happens on his device. Only the write-up costs.
const ID='subjects';
const make=(ideas,found,subject)=>({...ideas,id:Date.now().toString(36),subject:subject.trim(),at:Date.now(),points:ideas.points.map(p=>({...p,from:[...new Map(p.from.map(n=>[found[n-1].id,{id:found[n-1].id,title:found[n-1].title}])).values()]}))});
const store=items=>putNote({id:ID,folder:'Scan',title:'Subjects',items,createdAt:Date.now()});
const asText=g=>[`What I've collected on: ${g.subject}`,'',g.summary,...(g.statement?['','Suggested wording: '+g.statement]:[]),...g.points.flatMap(p=>['',`• ${p.side==='differs'?'(Doesn’t match your standards) ':''}${p.point}${p.verses.length?` (${p.verses.join('; ')})`:''}`,'  From: '+p.from.map(f=>f.title).join('; '),...(p.check?['  Check first: '+p.check]:[]),...(p.close?['  Too close to their words. Say it fresh.']:[])])].join('\n');
export default function Subject({list,onOpen,onRead}){
 const [subject,setSubject]=useState(''),[found,setFound]=useState(null),[busy,setBusy]=useState(''),[why,setWhy]=useState(''),[past,setPast]=useState([]),[openId,setOpenId]=useState(''),[copied,setCopied]=useState(false);
 useEffect(()=>{getNote(ID).then(n=>setPast(n?.items||[])).catch(()=>{});},[]);
 const keep=async items=>{setPast(items);await store(items);};
 async function look(e){e.preventDefault();setBusy('look');setWhy('');setOpenId('');setFound(await findPassages(list,subject));setBusy('');}
 async function gather(){
  setBusy('gather');setWhy('');
  try{const {ideas}=await ask('gather',{subject,passages:found.map(p=>p.text)});
   const g=make(ideas,found,subject);
   await keep([g,...past].slice(0,60));setOpenId(g.id);setFound(null);setSubject('');
  }catch(x){setWhy(x.reason||'storage');}
  setBusy('');
 }
 const from=found?[...new Map(found.map(p=>[p.id,p.title]))]:[],g=past.find(x=>x.id===openId);
 return <section className="ex-show"><h2>Look up one subject</h2><p>For a standard you’re thinking about. It searches the full words of everything you’ve scanned, so nothing has to be redone.</p>
  <form className="pp-form" onSubmit={e=>void look(e)}><label>Subject, verse or draft standard<textarea rows={3} value={subject} required placeholder="Baptism in Jesus’ name in Acts 2:38" onChange={e=>{setSubject(e.target.value);setFound(null);}}/></label><button className="nt-gold" disabled={!!busy||subject.trim().length<3}>{busy==='look'?'Searching…':'Search my scans, free'}</button></form>
  {why&&<p className="nt-problem" role="alert">{problem(why)}</p>}{why==='budget'&&<Limit/>}
  {found&&(found.length?<div className="ex-all ex-found"><p><strong>{from.length} of your scans talk about this.</strong></p><ul>{from.slice(0,12).map(([id,title])=><li key={id}><button type="button" onClick={()=>onOpen(id)}><strong>{title}</strong></button></li>)}</ul>{from.length>12&&<p>And {from.length-12} more.</p>}<button type="button" className="nt-gold" disabled={!!busy} onClick={()=>void gather()}>{busy==='gather'?'Gathering it. This takes a minute or so…':`Gather what they teach, about ${money(PRICE.write)}`}</button></div>:<p>{problem('nothing-saved')}</p>)}
  {past.length>0&&<><h3 className="ex-past">Subjects you’ve looked up</h3><ul>{past.map(x=><li key={x.id}><button type="button" aria-expanded={openId===x.id} onClick={()=>setOpenId(openId===x.id?'':x.id)}><strong>{x.subject}</strong><small>{x.points.length} {x.points.length===1?'point':'points'}</small></button>
   {openId===x.id&&g&&<div className="ex-group"><p>{g.summary}</p>{g.statement&&<p className="ex-draft"><strong>Suggested wording</strong><br/>{g.statement}</p>}
    <ul>{g.points.map((p,i)=><li key={i}><p className="ex-point">{p.point}</p>{p.side==='differs'&&<p className="ex-off"><strong>Doesn’t match your standards.</strong></p>}{p.check&&<p><strong>Check first: </strong>{p.check}</p>}{p.close&&<p><strong>Too close to their words.</strong> Say it fresh before you use it.</p>}
     <div className="ac-row">{p.verses.map((ref,k)=>{const v=verseLink(ref);return v?<button type="button" key={k} onClick={()=>onRead(v)}>{v.reference}</button>:<span key={k}>{ref}</span>;})}</div><div className="ac-row ex-from"><span>From</span>{p.from.map(f=><button type="button" key={f.id} onClick={()=>onOpen(f.id)}>{f.title}</button>)}</div></li>)}</ul>
    <button type="button" className="nt-gold" onClick={async()=>{if(await copyText(asText(g))){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy it for Claude'}</button><div className="ac-row"><button type="button" className="is-remove" onClick={()=>void keep(past.filter(y=>y.id!==x.id))}>Remove</button></div></div>}</li>)}</ul></>}
 </section>;
}
