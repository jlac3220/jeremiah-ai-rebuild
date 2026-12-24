import {useId,useState} from 'react';
import {gradeAgain} from './gradeLesson.js';

// One lesson question, answered again on the spot. onSaved gets the checked answer.
export default function AnswerAgain({move,state,first=false,onSaved}){
 const [open,setOpen]=useState(false),[text,setText]=useState(''),[picks,setPicks]=useState({}),[busy,setBusy]=useState(false),[found,setFound]=useState(null);
 const id=useId(),i=move.interaction;
 const parts=i?.type==='match'?i.items.map(x=>({id:x.id,label:x.label,options:i.options})):i?.type==='reasoning'?[{id:'claim',label:i.claimPrompt,options:i.claims},{id:'reason',label:i.reasonPrompt,options:i.reasons}]:move.choices?.length?[{id:'choice',label:'Choose one',options:move.choices}]:null;
 const ready=parts?parts.every(p=>picks[p.id]):text.trim().length>2;
 async function check(){
  setBusy(true);setFound(null);
  const answer=!parts?{text:text.trim()}:i?.type==='match'?{placements:picks}:i?.type==='reasoning'?{claimId:picks.claim,reasonId:picks.reason}:{choiceIds:[picks.choice]};
  const d=await gradeAgain(move,answer,state);setBusy(false);
  if(!d||d.verdict==='unscored'){setFound({problem:'He couldn’t check it just now. Your answer is still here, so try again in a minute.'});return;}
  // A good answer closes the question once they have read what he said.
  setFound(d);if(d.verdict!=='strong')onSaved(move,d,answer);
 }
 if(!open)return <button type="button" className="aa-open" onClick={()=>setOpen(true)}>{first?'Answer it':'Answer it again'}</button>;
 const missed=(found?.itemResults||[]).filter(r=>!r.correct);
 return <div className="aa">
  {parts?parts.map(p=><div key={p.id}><label htmlFor={id+p.id}>{p.label}</label><select id={id+p.id} value={picks[p.id]||''} onChange={e=>setPicks(x=>({...x,[p.id]:e.target.value}))}><option value="" disabled>Choose…</option>{p.options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></div>)
   :<><label htmlFor={id}>Your answer</label><textarea id={id} rows={4} maxLength={4000} value={text} onChange={e=>setText(e.target.value)} placeholder="Type it, or use the microphone on your keyboard"/></>}
  {found&&<div className={'aa-found'+(found.verdict==='strong'?' is-good':'')} role="status">{found.problem?<p>{found.problem}</p>:<><strong>{found.verdict==='strong'?'You have it.':'Closer. Keep going.'}</strong>{missed.length?missed.map(r=><p key={r.id}>{r.message}</p>):<p>{found.teacherMessage}</p>}</>}</div>}
  {found?.verdict==='strong'?<button type="button" className="aa-check" onClick={()=>onSaved(move,found,{text})}>Done</button>
   :<button type="button" className="aa-check" onClick={check} disabled={busy||!ready}>{busy?'Checking…':found?'Check it again':'Check my answer'}</button>}
 </div>;
}
