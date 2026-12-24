import {Fragment,useEffect,useRef,useState} from 'react';
import {ROUND,checkSpot,spotRight,weakSpots} from '../../core/practice/weakSpots.js';
import {createUtteranceListener,practiceSpeechMode} from './practiceVoice.js';

// Only the words that slip, one phrase at a time. First with just those words missing,
// then the same phrase with nothing showing but what comes before it. A miss puts the
// phrase back on screen to read once, then asks again.
const blanks=t=>t.replace(/[A-Za-z’']+/g,w=>'_'.repeat(Math.min(7,w.length)));
export default function WeakSpots({weak,only=null,onChange,onExit,onWhole}){
 const [queue]=useState(()=>weakSpots(weak,{only}).slice(0,ROUND));
 const [at,setAt]=useState(0),[step,setStep]=useState('words'),[shown,setShown]=useState(false),[note,setNote]=useState(''),[typed,setTyped]=useState('');
 const [mode,setMode]=useState(null),[listening,setListening]=useState(false);const listener=useRef(null),live=useRef(true);
 useEffect(()=>{live.current=true;practiceSpeechMode().then(m=>{if(live.current)setMode(m);}).catch(()=>{if(live.current)setMode('typing');});return ()=>{live.current=false;};},[]);
 const spot=queue[at],done=!spot,verses=[...new Map(queue.map(s=>[s.key,s.item])).values()];
 function answer(text,opts){
  setTyped('');
  const c=checkSpot(spot,text,opts);
  if(c.status==='empty'){setNote('I didn’t catch any words. Try again.');return;}
  if(c.status==='ambiguous'){setNote('I may have misheard you. Say it once more, or type it.');return;}
  if(c.status!=='exact'){setNote('');setShown(true);return;}
  setNote('');setShown(false);
  if(step==='words'){setStep('whole');return;}
  onChange(spotRight(weak,spot));setStep('words');setAt(at+1);
 }
 async function sayIt(){
  if(listening)return;
  listener.current||=createUtteranceListener({mode});setListening(true);setNote('');
  try{
   const h=await listener.current({expectedWords:spot.text.split(/\s+/).length});if(!live.current)return;
   if(h?.transcript)answer(h.transcript,{source:'voice',confidence:h.confidence});
   else setNote(h?.error==='not-allowed'?'The microphone isn’t allowed for this site. Allow it in the browser settings, or type instead.':'I didn’t hear anything. Tap the microphone and speak, or type it.');
  }finally{if(live.current)setListening(false);}
 }
 const voiceOk=mode&&mode!=='typing';
 return <section className="ml ml-guided atelier weak" aria-label="Weak spots">
  <div className="atelier-top compact-ref"><div className="atelier-caption"><span>Weak spots</span><h2>{done?'That’s all of them':spot.item.reference}</h2></div></div>
  <div className="rehearsal-stage">
   <div className="rehearsal-head"><button type="button" onClick={onExit}><span aria-hidden="true">‹</span> Back</button><h3>{done?'Finished':`${at+1} of ${queue.length}`}</h3></div>
   {!done&&<p className="ml-verse ml-build" aria-live="polite">
    {spot.before&&<span className="weak-before">{spot.before} </span>}
    {shown?spot.parts.map((p,i)=><Fragment key={i}><span className={p.slips?'weak-word':''}>{p.text}</span> </Fragment>)
     :step==='words'?spot.parts.map((p,i)=><span key={i} className={p.slips?'ml-gap':''}>{p.slips?blanks(p.text):p.text} </span>):<span className="ml-gap">{blanks(spot.text)}</span>}
   </p>}
  </div>
  <div className="ml-coach"><p>{done?(verses.length===1?'Now put it back together and say the whole verse.':'Now say each verse whole, so those words settle back where they belong.')
   :shown?'Read this part out loud once. Then hide it and go again.':step==='words'?spot.places.length===1?'One word slips here. Say this part and put it back in.':'These words slip. Say this part and put them back in.':'That’s it. Now the same part with nothing showing.'}</p>{note&&<p className="ml-diff" role="alert">{note}</p>}</div>
  {done?<div className="ml-actions">{verses.map(v=><button key={v.reference} type="button" className="ml-go" onClick={()=>onWhole(v)}>Say {v.reference}</button>)}<button type="button" className="ml-quiet" onClick={onExit}>Back to Practice</button></div>
   :shown?<div className="ml-actions"><button type="button" className="ml-go" onClick={()=>setShown(false)}>Hide it</button></div>
   :<div className="ml-answer">
    {voiceOk&&<button type="button" className={'ml-mic'+(listening?' is-on':'')} onClick={sayIt} aria-pressed={listening}>{listening?'Listening… just talk':'Say it'}</button>}
    <form className="ml-type" onSubmit={e=>{e.preventDefault();if(typed.trim())answer(typed,{source:'typed'});}}>
     <label htmlFor="weak-typed">{voiceOk?'Or type it':'Type this part'}</label>
     <textarea id="weak-typed" rows={2} value={typed} onChange={e=>setTyped(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"/>
     <button type="submit" className="ml-check" disabled={!typed.trim()}>Check</button>
    </form></div>}
 </section>;
}
