import {useState} from 'react';
import {checkPlace,notePlace,whereRound} from '../../core/practice/whereIsIt.js';

// The verse is on the screen; you name the reference.
export default function WhereIsIt({items,where,onChange,onExit,onLearn}){
 const [queue,setQueue]=useState(()=>whereRound(items,where)),[at,setAt]=useState(0),[picked,setPicked]=useState(null),[typed,setTyped]=useState(''),[note,setNote]=useState(''),[missed,setMissed]=useState([]);
 const [total]=useState(queue.length);
 const card=queue[at],done=!card,ref=card?.item.reference;
 function settle(ok,answer){
  setPicked({ok,answer});setNote('');
  if(!card.again)onChange(notePlace(where,ref,ok));
  if(!ok){setMissed(m=>[...new Set([...m,ref])]);if(!card.again)setQueue(q=>[...q,{...card,type:false,again:true}]);}
 }
 function type(e){
  e.preventDefault();const r=checkPlace(ref,typed);
  if(r==='unclear'){setNote('Type it like Acts 2:38.');return;}
  if(r==='near'&&!note.startsWith('Right')){setNote('Right chapter. Which verse?');return;}
  settle(r==='right',typed);
 }
 const next=()=>{setPicked(null);setTyped('');setNote('');setAt(at+1);};
 const got=total-missed.length;
 return <section className="ml ml-guided atelier weak where" aria-label="Name the reference">
  <div className="atelier-top compact-ref"><div className="atelier-caption"><span>Quiz</span><h2>{done?`${got} of ${total} on the first try`:'Where is this?'}</h2></div></div>
  <div className="rehearsal-stage">
   <div className="rehearsal-head"><button type="button" onClick={onExit}><span aria-hidden="true">‹</span> Back</button><h3>{done?'Finished':card.again?'Once more':`${at+1} of ${total}`}</h3></div>
   {!done&&<p className="ml-verse">{card.item.kjvText}</p>}
  </div>
  <div className="ml-coach"><p role="status">{done?(missed.length?'These are the ones to look at again.':'You knew where every one of them is.')
   :picked?(picked.ok?`Yes. ${ref}.`:`This one is ${ref}.`):note||(card.type?'You’ve placed this one before. Type the reference this time.':'Pick the reference.')}</p></div>
  {done?<div className="ml-actions">{missed.map(r=><button key={r} type="button" className="ml-go" onClick={()=>onLearn(items.find(i=>i.reference===r))}>Go over {r}</button>)}<button type="button" className="ml-quiet" onClick={onExit}>Back to Practice</button></div>
   :card.type?(picked?null:<form className="ml-type" onSubmit={type}><label htmlFor="where-typed">The reference</label><input id="where-typed" value={typed} onChange={e=>setTyped(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"/><button type="submit" className="ml-check" disabled={!typed.trim()}>Check</button></form>)
   :<div className="where-choices">{card.choices.map(r=><button key={r} type="button" disabled={Boolean(picked)} className={picked?(r===ref?'is-right':r===picked.answer?'is-wrong':''):''} onClick={()=>settle(r===ref,r)}>{r}</button>)}</div>}
  {picked&&<div className="ml-actions"><button type="button" className="ml-go" autoFocus onClick={next}>{at+1<queue.length?'Next':'Finish'}</button></div>}
 </section>;
}
