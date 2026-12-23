import {useEffect,useRef,useState} from 'react';
import {coachJeremiah,keepCoaching} from '../../services/askJeremiah';

// Train him the way you would train a young teacher (owner, Dec 23 2026): tell
// him what was off, hear him try again, keep the one that is right.
export default function CoachHim({question,first,history,onKept,onClose}){
 const [rounds,setRounds]=useState([]); // {answer: what he said, note: what you told him}
 const [now,setNow]=useState({text:first});
 const [note,setNote]=useState('');const [state,setState]=useState('ready');const [error,setError]=useState('');const [beyond,setBeyond]=useState('');
 const field=useRef(null),box=useRef(null);
 useEffect(()=>{field.current?.focus();},[]);
 useEffect(()=>{box.current?.scrollIntoView?.({block:'end',behavior:'smooth'});},[now,beyond,state]);
 async function tryAgain(e){
  e.preventDefault();
  const said=note.trim();if(!said||state!=='ready')return;
  const next=[...rounds,{answer:now.text,note:said}].slice(-6);
  setState('trying');setError('');setBeyond('');
  try{
   const r=await coachJeremiah(question,history,next);
   if(r.status==='beyond'){setBeyond(r.answer);}
   else{setRounds(next);setNow({text:r.answer,verses:r.verses||[],sources:r.sources||[]});setNote('');}
  }catch(x){setError(x.message);}
  setState('ready');field.current?.focus();
 }
 async function keep(){
  setState('keeping');setError('');
  try{await keepCoaching({question,rounds,kept:now.text});if(rounds.length)onKept(now);setState('kept');}
  catch(x){setError(x.message);setState('ready');}
 }
 if(state==='kept')return <div className="aj-coach" ref={box} role="status">
  <p className="aj-coach-done">Kept. He’ll have this in front of him the next time anyone asks him something.</p>
  <div className="aj-coach-row"><button type="button" onClick={onClose}>Done</button><a href="#answerCheck">What you’ve taught him</a></div>
 </div>;
 return <form className="aj-coach" ref={box} onSubmit={tryAgain} aria-label="Coach Jeremiah">
  {rounds.map((r,i)=><p className="aj-coach-said" key={i}><b>You told him</b> {r.note}</p>)}
  {rounds.length>0&&<div className="aj-coach-try" aria-live="polite">{now.text.split(/\n+/).map((p,i)=><p key={i}>{p}</p>)}</div>}
  {beyond&&<p className="aj-coach-beyond" role="status"><b>Your standards don’t cover that.</b> {beyond}</p>}
  <label htmlFor="aj-coach-note">{rounds.length?'Closer? Tell him what’s still off.':'What was off? Tell him like you’d tell a young teacher.'}</label>
  <textarea id="aj-coach-note" ref={field} rows={3} maxLength={600} value={note} onChange={e=>setNote(e.target.value)} disabled={state!=='ready'} placeholder="Too long. Start with Philip, and let them figure out what Jesus meant."/>
  {error&&<p className="aj-coach-beyond" role="alert">{error}</p>}
  <div className="aj-coach-row">
   <button type="submit" className="is-main" disabled={!note.trim()||state!=='ready'}>{state==='trying'?'He’s trying again…':'Try again'}</button>
   <button type="button" onClick={keep} disabled={state!=='ready'}>{state==='keeping'?'Keeping…':'Keep this one'}</button>
   <button type="button" onClick={onClose} disabled={state==='keeping'}>Close</button>
  </div>
 </form>;
}
