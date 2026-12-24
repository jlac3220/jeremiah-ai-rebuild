import {useState} from 'react';

// The verse from each chapter they have finished, until it is learned.
export default function LessonVerses({rows,onOpen}){
 const [note,setNote]=useState('');
 if(!rows.length)return null;
 const name=r=>r.item?.reference||r.reference;
 async function open(r){setNote('');if(!await onOpen(r))setNote(`${name(r)} didn’t open. Check your connection and try again.`);}
 return <section className="my-verses main-verses" aria-labelledby="lesson-verses-title">
  <div className="my-verses-head"><h2 id="lesson-verses-title">From your lesson</h2><span>{rows.length} to learn</span></div>
  <ul className="verse-tiles">{rows.map(r=><li key={name(r)}><button type="button" className={'is-learning'+(r.status==='new'?' is-new':'')} onClick={()=>open(r)}><strong>{name(r)}</strong><small>{r.line}</small></button></li>)}</ul>
  {note&&<p className="main-note" role="alert">{note}</p>}
 </section>;
}
