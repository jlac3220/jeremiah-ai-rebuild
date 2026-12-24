import {useState} from 'react';
import LessonStudy from '../live/LessonStudy.jsx';

// From the lesson into memory: each finished chapter's verse, and the verse behind a
// question they missed, until it is learned. The questions themselves open What to study.
export default function LessonVerses({rows,questions,state,onOpen,onStudied}){
 const [note,setNote]=useState('');
 if(!rows.length&&!questions)return null;
 const name=r=>r.item?.reference||r.reference;
 async function open(r){setNote('');if(!await onOpen(r))setNote(`${name(r)} didn’t open. Check your connection and try again.`);}
 return <section className="my-verses" aria-labelledby="lesson-verses-title">
  <div className="my-verses-head"><h2 id="lesson-verses-title">From your lesson</h2></div>
  <ul className="recall-rows">
   {rows.map(r=><li key={name(r)}><button type="button" onClick={()=>open(r)}><strong>{name(r)}</strong><small>{r.why}</small><i>{r.status==='learning'?'Keep going':'Learn it'}</i></button></li>)}
   {questions>0&&<li><LessonStudy state={state} className="" onChange={onStudied}><strong>{questions===1?'One question to answer again':`${questions} questions to answer again`}</strong><small>What you missed in the lesson, and why</small><i>Open</i></LessonStudy></li>}
  </ul>
  {note&&<p className="main-note" role="alert">{note}</p>}
 </section>;
}
