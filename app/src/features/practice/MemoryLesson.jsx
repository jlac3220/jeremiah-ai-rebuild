import {useEffect,useMemo,useRef,useState} from 'react';
import {practiceArt} from '../../data/curriculum/dailyDiscovery.js';
import {buildView,coachLine,firstLetters,pathSteps,phrasesFor,reduceLesson,startLesson} from '../../core/practice/memoryLesson.js';
import WordOrder from './WordOrder.jsx';
import {PathSteps} from './VersePath.jsx';
import {createUtteranceListener,practiceSpeechMode} from './practiceVoice.js';

// One verse, one short lesson (owner, Dec 14 2026). The look follows the
// lessons: the lesson header colors, gold labels and numbered orange steps.
// Voice and typing lead through the same steps and count the same.
const STEPS=[['see','See and hear'],['build','Build it'],['whole','Say it whole'],['done','Learned']];

export default function MemoryLesson({item,path=false,seen=false,ordered=false,fromMemory=false,nextReference=null,review=false,phrasesKnown=0,clipUrl=null,onProgress,onFinish,onExit,extra=null}){
 const [state,setState]=useState(()=>startLesson(item,{review,phrasesKnown,path,seen,ordered,fromMemory}));
 const [typed,setTyped]=useState('');
 const [mode,setMode]=useState(null); // speech: 'browser-service' | 'on-device' | 'typing'
 const [listening,setListening]=useState(false);
 const [voiceNote,setVoiceNote]=useState(null);
 const listenRef=useRef(null);
 const audioRef=useRef(null);
 const [playing,setPlaying]=useState(false);
 const phrases=phrasesFor(item);
 const art=(state.stage==='see'||(path&&state.stage==='done'))&&practiceArt(item.reference);
 const steps=pathSteps(item);
 const step=steps.findIndex(([id])=>id===state.stage);
 const stepIndex=STEPS.findIndex(([id])=>id===state.stage);

 useEffect(()=>{let live=true;practiceSpeechMode().then(m=>{if(live)setMode(m);}).catch(()=>{if(live)setMode('typing');});return ()=>{live=false;};},[]);
 useEffect(()=>{onProgress?.(state);if(state.stage==='done')onFinish?.(state);},[state]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>()=>{try{audioRef.current?.pause();}catch{/* ignore */}},[]);

 const answer=(text,source,confidence)=>{setVoiceNote(null);setState(s=>reduceLesson(item,s,{type:'answer',text,source,confidence}));setTyped('');};
 const expectedWords=useMemo(()=>{
  const words=state.stage==='build'?phrases.slice(0,state.k+1).join(' '):item.kjvText;
  return String(words).split(/\s+/).length;
 },[state.stage,state.k,phrases,item.kjvText]);

 async function sayIt(){
  if(listening||!mode||mode==='typing')return;
  listenRef.current||=createUtteranceListener({mode});
  setListening(true);setVoiceNote(null);
  try{
   const heard=await listenRef.current({expectedWords});
   if(heard?.transcript)answer(heard.transcript,'voice',heard.confidence);
   else setVoiceNote(heard?.error==='not-allowed'?'The microphone isn’t allowed for this site. Allow it in the browser settings, or type instead.':heard?.noSpeech||heard?.error==='not-capturing'?'I didn’t hear anything. Tap the microphone and speak, or type it.':'Voice didn’t work this time. You can type it instead.');
  }finally{setListening(false);}
 }
 function listen(){
  if(!clipUrl)return;
  try{
   if(playing){audioRef.current?.pause();setPlaying(false);return;}
   audioRef.current||=new Audio(clipUrl);
   audioRef.current.currentTime=0;audioRef.current.onended=()=>setPlaying(false);
   void audioRef.current.play().then(()=>setPlaying(true)).catch(()=>setPlaying(false));
  }catch{setPlaying(false);}
 }

 const voiceOk=mode&&mode!=='typing';
 const feedback=state.feedback;
 const answerArea=(state.stage==='build'||state.stage==='whole')&&<div className="ml-answer">
  {voiceOk&&<button type="button" className={'ml-mic'+(listening?' is-on':'')} onClick={sayIt} aria-pressed={listening}>
   <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
   {listening?'Listening… just talk':'Say it'}
  </button>}
  <form className="ml-type" onSubmit={e=>{e.preventDefault();if(typed.trim())answer(typed,'typed');}}>
   <label htmlFor="ml-typed">{voiceOk?'Or type it':'Type it from memory'}</label>
   <textarea id="ml-typed" rows={3} value={typed} onChange={e=>setTyped(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"/>
   <button type="submit" className="ml-check" disabled={!typed.trim()}>Check</button>
  </form>
  {path&&!state.hint&&<button type="button" className="ml-quiet ml-hint" onClick={()=>setState(s=>reduceLesson(item,s,{type:'hint'}))}>Show first letters</button>}
  {voiceNote&&<p className="ml-note" role="alert">{voiceNote}</p>}
 </div>;

 return <section className={path?'ml ml-guided atelier':'ml'} aria-label={`Memorize ${item.reference}`}>
  {path&&<div className={'atelier-top'+(art?'':' compact-ref')}>
   {art&&<img src={art.src} alt={art.alt} style={{objectPosition:art.focal}}/>}
   <div className="atelier-caption"><span>Scripture memory · KJV</span><h2>{item.reference}</h2></div>
  </div>}
  <div className={path?'rehearsal-stage':'ml-hero'+(art?' with-art':'')}>
   {path?<><div className="rehearsal-head">
    <button type="button" onClick={()=>onExit?.(state)}><span aria-hidden="true">‹</span> Back</button>
    <h3>{step>=0?`Step ${step+1} of ${steps.length}`:'Finished'}</h3>
   </div><PathSteps item={item} now={state.stage}/></>:<>
   {art&&<img className="memory-art" src={art.src} style={{objectPosition:art.focal||'50% 36%'}} alt={art.alt}/>}
   <div className="ml-hero-top">
    <button type="button" className="ml-close" onClick={()=>onExit?.(state)} aria-label="Back to Practice home">←</button>
    <span className="ml-eyebrow">{review?'Review from memory':'Scripture memory'}</span>
   </div>
   <h2 className="ml-ref">{item.reference} <small>KJV</small></h2>
   <ol className="ml-steps" aria-label="Lesson steps">{STEPS.map(([id,label],i)=><li key={id} className={i<stepIndex?'is-done':i===stepIndex?'is-now':''} aria-current={i===stepIndex?'step':undefined}><span>{i+1}</span><em>{label}</em></li>)}</ol>
   </>}
   {state.stage==='order'&&<WordOrder text={item.kjvText} nextLabel={phrases.length>1?'Next: fill it in from memory':'Next: say it from memory'} onNext={()=>setState(s=>reduceLesson(item,s,{type:'ordered'}))}/>}
   {state.stage==='see'&&<blockquote className="ml-verse">{item.kjvText}</blockquote>}
   {state.stage==='build'&&<p className="ml-verse ml-build">{buildView(item,state).map((p,i)=><span key={i} className={p.hidden?'ml-gap':''}>{p.hidden?state.hint?firstLetters(p.text):p.text.replace(/[A-Za-z’']+/g,w=>'_'.repeat(Math.min(7,w.length))):p.text}{' '}</span>)}</p>}
   {state.stage==='whole'&&<p className="ml-verse ml-hidden">{state.hint?firstLetters(item.kjvText):<>Say {item.reference} from memory.</>}</p>}
   {state.stage==='done'&&<blockquote className="ml-verse">{item.kjvText}</blockquote>}
   {state.stage==='build'&&<p className="ml-count">Phrase {state.k+1} of {phrases.length}</p>}
  </div>

  {state.stage!=='order'&&<div className="ml-coach">
   <span className="ml-coach-who">Jeremiah</span>
   <p>{coachLine(item,state)}</p>
   {feedback?.kind==='miss'&&feedback.diff&&state.stage==='build'&&<p className="ml-diff"><span>Listen for</span> {feedback.diff}</p>}
   {feedback?.kind==='unclear'&&<p className="ml-diff"><span>Did I hear you right?</span> {feedback.diff}. Say it once more, or type it.</p>}
   {feedback?.kind==='empty'&&<p className="ml-diff">I didn’t catch any words. Try again.</p>}
   {state.stage==='whole'&&feedback?.kind==='miss'&&<p className="ml-reveal">“{phrases[feedback.missedPhrase]}”</p>}
  </div>}

  {state.stage==='see'&&<div className="ml-actions">
   {clipUrl&&<button type="button" className="ml-quiet" onClick={listen} aria-pressed={playing}>{playing?'Stop':'Listen to Jeremiah read it'}</button>}
   <button type="button" className="ml-go" onClick={()=>{try{audioRef.current?.pause();}catch{/* ignore */}setState(s=>reduceLesson(item,s,{type:'continue'}));}}>{path?'Start':'I’ve read it. Hide the words'}</button>
   {extra}
  </div>}
  {answerArea}
  {state.stage==='done'&&<div className="ml-actions">
   <button type="button" className="ml-go" onClick={()=>onExit?.(state)}>{path&&nextReference&&state.result!=='missed'?`Next verse: ${nextReference}`:'Back to Practice'}</button>
   {state.result==='missed'&&<button type="button" className="ml-quiet" onClick={()=>setState(reduceLesson(item,state,{type:'again'}))}>Build it again now</button>}
  </div>}
 </section>;
}
