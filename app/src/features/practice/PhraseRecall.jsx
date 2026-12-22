import {useEffect,useRef,useState} from 'react';
import WordOrder from './WordOrder.jsx';

// Only Guided practice opens a saved memory lesson. The warmups stay optional.
export default function PhraseRecall({text,onRead,onStart,warmups,onWarmup,phrasesKnown,phraseCount}){
 const [phase,setPhase]=useState('read');
 const [hints,setHints]=useState([]);
 const heading=useRef(null);
 const [previous,setPrevious]=useState(null);
 const words=text.trim().split(/\s+/);
 const hidden=phase==='recall';
 const arranging=phase==='arrange';
 const resuming=phrasesKnown>0&&phraseCount>1;
 const suggested=resuming||warmups.recall?'guided':warmups.arrange?'recall':'arrange';
 const guidedDetail=resuming
  ?'Continue at phrase '+Math.min(phrasesKnown+1,phraseCount)+' of '+phraseCount+'.'
  :'Get feedback and save progress.';
 const steps=[
  ['arrange','Arrange words',warmups.arrange?'Verse arranged. Try again.':'Put the verse in order.'],
  ['recall','Recall',warmups.recall?'Try again from memory.':'Say it from memory. Tap for hints.'],
  ['guided','Guided practice',guidedDetail],
 ];
 function change(next){
  if(next==='check')onWarmup('recall');
  setPrevious(phase);
  setHints([]);
  setPhase(next);
 }
 useEffect(()=>{
  if(previous===null)return;
  // Keep the next action in view after a long passage or a larger text size.
  const target=heading.current;
  target?.focus({preventScroll:true});
  target?.scrollIntoView({block:'nearest'});
 },[phase,previous]);
 function toggle(i){setHints(prev=>prev.includes(i)?prev.filter(x=>x!==i):prev.concat(i))}
 if(phase==='read')return <section className="phrase-recall rehearsal-home" aria-label="Verse rehearsal">
  <blockquote>{text}</blockquote>
  <p>{resuming?'Resume or try a warmup.':warmups.recall?'Ready for guided practice?':warmups.arrange?'Now try it from memory.':'Read aloud, then choose a step.'}</p>
  <ol className="rehearsal-steps" aria-label="Practice steps">
   {steps.map(([id,title,detail],i)=><li key={id}>
    <button ref={i===(previous==='arrange'?0:1)?heading:null} type="button"
     className={id===suggested?'suggested':''} onClick={id==='guided'?onStart:()=>change(id)}>
     <span className="step-number">{warmups[id]?<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Practiced"><path d="m5 12 5 5L20 7"/></svg>:i+1}</span>
     <span className="step-copy"><strong>{title}{id===suggested&&<span className="step-cue">{resuming?'Resume':id==='arrange'?'Start':'Next'}</span>}</strong><small>{detail}</small></span>
     <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
    </button>
   </li>)}
  </ol>
 </section>;
 return <section className="phrase-recall rehearsal-stage" aria-label="Verse rehearsal">
  <div className="rehearsal-head">
   <button type="button" onClick={()=>change('read')}><span aria-hidden="true">‹</span> All steps</button>
   <h3 ref={heading} tabIndex={-1}>{arranging?'1 · Arrange words':'2 · Recall'}</h3>
  </div>
  {arranging?<WordOrder text={text} onRead={onRead} onArrange={()=>onWarmup('arrange')} onRecall={()=>change('recall')}/>:<>
   {hidden?<div className="recall-slots">{words.map((word,i)=>
    <button type="button" key={i} aria-pressed={hints.includes(i)} onClick={()=>toggle(i)}
     aria-label={hints.includes(i)?'Hide '+word:'Reveal word '+(i+1)}
     style={{minWidth:Math.min(11,Math.max(3,word.length*.6+1.2))+'em'}}>
     {hints.includes(i)?word:<small>{i+1}</small>}
    </button>)}</div>:<blockquote>{text}</blockquote>}
   <p>{hidden?'Say the verse. Tap a blank for a hint.':'Compare your words, then practice with Jeremiah.'}</p>
   <button type="button" className="order-start is-ready" onClick={hidden?()=>change('check'):onStart}>
    {hidden?'Show full verse':resuming?'Continue guided practice':'Start guided practice'} <span aria-hidden="true">→</span>
   </button>
   <div className="recall-links">
    {hidden?<button type="button" className="recall-link" onClick={()=>setHints([])} disabled={!hints.length}>Hide hints</button>:
     <button type="button" className="recall-link" onClick={()=>change('recall')}>Try recall again</button>}
   </div>
  </>}
 </section>;
}
