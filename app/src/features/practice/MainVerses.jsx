import {useState} from 'react';

const Check=()=><svg className="main-check" viewBox="0 0 24 24" width="20" height="20" role="img" aria-label="Mastered"><circle cx="12" cy="12" r="11" fill="#6b2b10"/><path d="M7 12.5l3.4 3.4L17 9" fill="none" stroke="#ffdf98" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg>;

// The verses to know before any others. Gold once it has been said from memory,
// a check once it has been said on three different days.
export default function MainVerses({rows,owner,onOpen,onChange}){
 const [edit,setEdit]=useState(false),[text,setText]=useState(''),[busy,setBusy]=useState(''),[note,setNote]=useState('');
 const learned=rows.filter(r=>r.status!=='new'&&r.status!=='learning').length;
 const name=r=>r.item?.reference||r.reference;
 async function open(r){
  if(busy)return;
  setBusy(name(r));setNote('');
  const ok=await onOpen(r);
  setBusy('');if(!ok)setNote(`${name(r)} didn’t open. Check your connection and try again.`);
 }
 async function change(action,reference){
  if(busy)return;
  setBusy(reference);setNote('');
  const problem=await onChange(action,reference);
  setBusy('');setNote(problem);if(!problem&&action==='add')setText('');
 }
 if(!rows.length&&!owner)return null;
 return <section className="my-verses main-verses" aria-labelledby="main-verses-title">
  <div className="my-verses-head"><h2 id="main-verses-title">The big ones</h2>{rows.length>0&&<span>{learned} of {rows.length} learned</span>}</div>
  {!edit?<ul className="verse-tiles">{rows.map(r=><li key={name(r)}>
    <button type="button" className={'is-'+(r.status==='new'?'learning is-new':r.status)} onClick={()=>open(r)} disabled={busy===name(r)}
     aria-label={`${name(r)}. ${r.status==='mastered'?'Mastered':r.line}.`}>
     <strong>{name(r)}</strong><small>{busy===name(r)?'Opening…':r.line}</small>
     {r.checks>=3?<Check/>:r.checks>0&&<span className="verse-dots" aria-hidden="true">{[0,1,2].map(i=><i key={i} className={i<r.checks?'on':''}/>)}</span>}
    </button></li>)}</ul>
   :<><ul className="main-edit">{rows.map(r=><li key={name(r)}><span>{name(r)}</span><button type="button" onClick={()=>change('remove',name(r))} disabled={Boolean(busy)} aria-label={`Take off ${name(r)}`}>{busy===name(r)?'Saving…':'Take off'}</button></li>)}</ul>
    <form className="main-add" onSubmit={e=>{e.preventDefault();if(text.trim())change('add',text.trim());}}>
     <label htmlFor="main-add">Add a verse</label>
     <input id="main-add" value={text} onChange={e=>setText(e.target.value)} placeholder="Acts 2:38" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"/>
     <button type="submit" disabled={!text.trim()||Boolean(busy)}>Add</button>
    </form></>}
  {note&&<p className="main-note" role="alert">{note}</p>}
  {owner&&<button type="button" className="recall-link" onClick={()=>{setEdit(!edit);setNote('');}}>{edit?'Done':'Choose the big ones'}</button>}
  {edit&&<p className="my-verses-key">Everyone sees this list. Only you can change it.</p>}
 </section>;
}
// On an open verse, for the owner only.
export function MainStar({on,onToggle}){
 const [busy,setBusy]=useState(false),[note,setNote]=useState('');
 return <span className="main-star"><button type="button" aria-pressed={on} disabled={busy} onClick={async()=>{setBusy(true);setNote(await onToggle());setBusy(false);}}>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z" fill={on?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>
  {on?'A big one':'Make it a big one'}</button>{note&&<span role="alert">{note}</span>}</span>;
}
