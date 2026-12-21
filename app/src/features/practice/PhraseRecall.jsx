import {useState} from 'react';
import WordOrder from './WordOrder.jsx';

// Rehearsal has no grading or storage side effects.
export default function PhraseRecall({text,onRead,onStart,label}){
 const [phase,setPhase]=useState('read');
 const [hints,setHints]=useState([]);
 const words=text.trim().split(/\s+/);
 const hidden=phase==='recall';
 function change(next){setHints([]);setPhase(next)}
 function toggle(i){setHints(prev=>prev.includes(i)?prev.filter(x=>x!==i):prev.concat(i))}
 if(phase==='arrange')return <>
  <WordOrder {...{text,onRead,onStart,label}}/>
  <button className="recall-link" onClick={()=>change('read')}>Back to full verse</button>
 </>;
 return <section className="phrase-recall" aria-label="Verse rehearsal">
  {hidden?<div className="recall-slots">{words.map((word,i)=>
   <button type="button" key={i} aria-pressed={hints.includes(i)} onClick={()=>toggle(i)}
    aria-label={hints.includes(i)?'Hide '+word:'Reveal word '+(i+1)}
    style={{minWidth:Math.min(11,Math.max(3,word.length*.7+1.3))+'em'}}>
    {hints.includes(i)?word:<small>{i+1}</small>}
   </button>)}</div>:<blockquote>{text}</blockquote>}
  <p>{hidden?'Say it from memory. Tap any space for one word.':phase==='check'?'Compare your words with the verse.':'Read it aloud, then try it from memory.'}</p>
  <button type="button" className="order-start is-ready" onClick={()=>change(hidden?'check':'recall')}>
   {hidden?'Check my words':phase==='check'?'Try again':'Begin recall'} <span aria-hidden="true">→</span>
  </button>
  <div className="recall-links">
   {hidden?<button className="recall-link" onClick={()=>setHints([])} disabled={!hints.length}>Hide hints</button>:
    <button className="recall-link" onClick={()=>change('arrange')}>Arrange words</button>}
   <button type="button" className="recall-link" onClick={onStart}>{label}</button>
  </div>
 </section>
}
