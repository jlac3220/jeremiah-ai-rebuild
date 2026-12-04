import {useId,useState} from 'react';
import {createHandoff,HANDOFF_MAX_CHARS} from './askHandoff.js';
import './ContinueInAsk.css';

// "Continue in Ask Jeremiah" (#127; owner direction #91 7422538188). Typed,
// so it works whether or not voice is available. The learner writes the one
// question they want to take to Ask and chooses to go; only that question
// and where to come back to are kept (askHandoff.js). While an assessment is
// active it is withheld and says why, and nothing is handed off.
//   from:       return target ({kind:'lesson',…} | {kind:'practice',…}),
//               or a function returning it at the moment of choosing;
//   assessment: true during a lesson assessment, Practice recall or Blind Test;
//   onGo:       navigates to Ask Jeremiah once the handoff is saved.
export default function ContinueInAsk({from,assessment=false,onGo,scopeLabel='this lesson',className=''}){
 const [open,setOpen]=useState(false);
 const [question,setQuestion]=useState('');
 const [error,setError]=useState('');
 const id=useId();
 if(assessment)return <p className={'cia cia-held '+className} data-testid="ask-handoff-held">Questions for Ask Jeremiah can wait until you finish this {scopeLabel==='this passage'?'recall':'assessment'}. Nothing you answer here is shared.</p>;
 function go(e){
  e.preventDefault();
  const record=createHandoff({question,from:typeof from==='function'?from():from,assessment});
  if(!record){setError(question.trim()?'That question couldn’t be carried over. Keep it under 500 characters and try again.':'Type your question first.');return;}
  onGo?.(record);
 }
 if(!open)return <div className={'cia '+className}>
  <button type="button" className="cia-toggle" aria-expanded="false" onClick={()=>setOpen(true)}>Have a broader question? <span>Continue in Ask Jeremiah</span></button>
 </div>;
 return <form className={'cia cia-open '+className} onSubmit={go} aria-label="Continue in Ask Jeremiah">
  <label htmlFor={id}>Your question for Ask Jeremiah</label>
  <p className="cia-note">Ask Jeremiah can discuss it across the approved teaching standards. Only this question goes with you, and your place in {scopeLabel} is saved.</p>
  <textarea id={id} rows={2} maxLength={HANDOFF_MAX_CHARS} value={question} onChange={e=>{setQuestion(e.target.value);setError('');}} autoComplete="off"/>
  {error&&<p className="cia-error" role="alert">{error}</p>}
  <div className="cia-row">
   <button type="submit" className="cia-go" disabled={!question.trim()}>Continue in Ask Jeremiah</button>
   <button type="button" className="cia-cancel" onClick={()=>{setOpen(false);setQuestion('');setError('');}}>Stay here</button>
  </div>
 </form>;
}

// Shown on Ask Jeremiah after a handoff: where the question came from and
// the way back. Plain text only.
export function AskReturnBar({from,onBack,onDismiss}){
 if(!from)return null;
 const label=from.kind==='practice'?'Back to Practice':'Back to your lesson';
 const context=from.kind==='practice'?`From Practice · ${from.passage}`:`From your lesson · ${from.title}`;
 return <div className="cia-return" role="region" aria-label="Your place" data-testid="ask-return">
  <span>{context}</span>
  <button type="button" className="cia-back" onClick={onBack}>← {label}</button>
  <button type="button" className="cia-dismiss" onClick={onDismiss} aria-label="Hide the way back">×</button>
 </div>;
}
