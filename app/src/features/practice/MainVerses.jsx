import {useState} from 'react';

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
 const isIn=r=>r.status!=='new'&&r.status!=='learning',next=rows.find(r=>!isIn(r));
 return <details className="my-verses main-verses key-verses">
  <summary><h2>Key verses</h2><span>{learned} of {rows.length} learned</span>
   {rows.length>0&&<span className="key-bar" aria-hidden="true">{rows.map(r=><i key={name(r)} className={isIn(r)?'is-in':''}/>)}</span>}</summary>
  {next&&!edit&&<p style={{marginTop:12}}>The verses to know before any others. Next: {name(next)}.</p>}
  {!edit?<ul className="key-chips">{rows.map(r=><li key={name(r)}>
    <button type="button" className={isIn(r)?'is-in':''} onClick={()=>open(r)} disabled={busy===name(r)} aria-label={`${name(r)}. ${r.status==='mastered'?'Mastered':r.line}.`}>{busy===name(r)?'Opening…':name(r)}{r.checks>=3?' ✓':''}</button></li>)}</ul>
   :<><ul className="main-edit">{rows.map(r=><li key={name(r)}><span>{name(r)}</span><button type="button" onClick={()=>change('remove',name(r))} disabled={Boolean(busy)} aria-label={`Take off ${name(r)}`}>{busy===name(r)?'Saving…':'Take off'}</button></li>)}</ul>
    <form className="main-add" onSubmit={e=>{e.preventDefault();if(text.trim())change('add',text.trim());}}>
     <label htmlFor="main-add">Add a verse</label>
     <input id="main-add" value={text} onChange={e=>setText(e.target.value)} placeholder="Acts 2:38" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"/>
     <button type="submit" disabled={!text.trim()||Boolean(busy)}>Add</button>
    </form></>}
  {note&&<p className="main-note" role="alert">{note}</p>}
  {owner&&<button type="button" className="recall-link" onClick={()=>{setEdit(!edit);setNote('');}}>{edit?'Done':'Change this list'}</button>}
  {edit&&<p className="my-verses-key">Everyone sees this list. Only you can change it.</p>}
 </details>;
}
// On an open verse, for the owner only.
export function MainStar({on,onToggle}){
 const [busy,setBusy]=useState(false),[note,setNote]=useState('');
 return <span className="main-star"><button type="button" aria-pressed={on} disabled={busy} onClick={async()=>{setBusy(true);setNote(await onToggle());setBusy(false);}}>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z" fill={on?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>
  {on?'A key verse':'Make it a key verse'}</button>{note&&<span role="alert">{note}</span>}</span>;
}
