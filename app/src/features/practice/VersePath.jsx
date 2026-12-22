import {useRef,useState,useEffect} from 'react';
import {VOICE_START_EVENT} from '../live/liveVoiceStore.js';
import {nextPathStep,pathSteps,phrasesFor} from '../../core/practice/memoryLesson.js';

// The four steps, drawn the same way on the verse card and inside the lesson.
export function PathSteps({item,now}){
 const steps=pathSteps(item);
 const at=now==='done'?steps.length:steps.findIndex(([id])=>id===now);
 return <ol className="path-steps" aria-label="Practice steps">{steps.map(([id,label],i)=>
  <li key={id} className={i<at?'is-done':i===at?'is-now':''} aria-current={i===at?'step':undefined}><span aria-hidden="true"/><em>{label}</em>{i<at&&<span className="path-sr"> done</span>}</li>)}</ol>;
}

// The verse card is step 1: read it. One button then leads through every
// step in order, so the learner never has to choose what comes next.
export default function VersePath({item,phrasesKnown=0,ordered=false,clipUrl=null,onStart,onSayIt,flameHint=null}){
 const audio=useRef(null);
 const [playing,setPlaying]=useState(false);
 useEffect(()=>{
  const quiet=()=>{try{audio.current?.pause();}catch{/* ignore */}};
  const onVoice=()=>{quiet();setPlaying(false);};
  window.addEventListener(VOICE_START_EVENT,onVoice);
  return ()=>{window.removeEventListener(VOICE_START_EVENT,onVoice);quiet();};
 },[]);
 const next=nextPathStep(item,{phrasesKnown,ordered});
 const n=phrasesFor(item).length;
 const fresh=next==='order';
 const line=fresh?'Read it out loud. When you’re ready, tap Start.'
  :next==='build'?(phrasesKnown>0?`You left off at phrase ${Math.min(phrasesKnown+1,n)} of ${n}.`:'The words are in order. Next, fill them in from memory.')
  :'You’ve built every part. Now say the whole verse.';
 function listen(){
  if(playing){audio.current?.pause();setPlaying(false);return;}
  audio.current||=new Audio(clipUrl);
  audio.current.currentTime=0;audio.current.onended=()=>setPlaying(false);
  void audio.current.play().then(()=>setPlaying(true)).catch(()=>setPlaying(false));
 }
 const go=run=>{try{audio.current?.pause();}catch{/* ignore */}run();};
 return <section className="verse-path" aria-label={'Practice '+item.reference}>
  <PathSteps item={item} now={fresh?'see':next}/>
  <blockquote>{item.kjvText}</blockquote>
  <p>{line}</p>
  <button type="button" className="order-start is-ready" onClick={()=>go(onStart)}>{fresh?'Start':'Keep going'} <span aria-hidden="true">→</span></button>
  <div className="path-links">
   {clipUrl&&<button type="button" className="recall-link" onClick={listen} aria-pressed={playing}>{playing?'Stop':'Listen'}</button>}
   {next!=='whole'&&<button type="button" className="recall-link" onClick={()=>go(onSayIt)}>I already know it</button>}
  </div>
  {flameHint}
 </section>;
}
