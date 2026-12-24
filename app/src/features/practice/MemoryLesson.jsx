import {useEffect,useMemo,useRef,useState} from 'react';
import {settingArt,verseArt} from '../../data/curriculum/dailyDiscovery.js';
import {buildView,coachLine,firstLetters,pathSteps,phrasesFor,reduceLesson,startLesson} from '../../core/practice/memoryLesson.js';
import {VOICE_START_EVENT} from '../live/liveVoiceStore.js';
import WordOrder from './WordOrder.jsx';
import {PathSteps} from './VersePath.jsx';
import {createUtteranceListener,practiceSpeechMode} from './practiceVoice.js';

// One verse, one screen (owner, Dec 14 and Dec 22 2026). A new verse follows
// the path; a review goes straight to saying it. Both look the same, and voice
// and typing count the same.
export default function MemoryLesson({item,path=false,seen=false,ordered=false,fromMemory=false,next=null,review=false,phrasesKnown=0,clipUrl=null,onProgress,onFinish,onTested,onWeak=null,onNext,onExit,flameHint=null,star=null}){
 const [state,setState]=useState(()=>startLesson(item,{review,phrasesKnown,path,seen,ordered,fromMemory}));
 const [typed,setTyped]=useState('');
 const [mode,setMode]=useState(null); // speech: 'browser-service' | 'on-device' | 'typing'
 const [listening,setListening]=useState(false);
 const [voiceNote,setVoiceNote]=useState(null);
 const listenRef=useRef(null);
 const audioRef=useRef(null);
 const [playing,setPlaying]=useState(false);
 const phrases=phrasesFor(item);
 // A review shows scenery only until it is over, so nothing gives the verse away.
 const art=state.review&&state.stage==='whole'?settingArt(item.reference):(state.stage==='see'||state.stage==='done')&&verseArt(item.reference);
 const steps=pathSteps(item);
 const step=steps.findIndex(([id])=>id===state.stage);

 useEffect(()=>{let live=true;practiceSpeechMode().then(m=>{if(live)setMode(m);}).catch(()=>{if(live)setMode('typing');});return ()=>{live=false;};},[]);
 useEffect(()=>{onProgress?.(state);if(state.stage==='done')onFinish?.(state);},[state]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{
  const quiet=()=>{try{audioRef.current?.pause();}catch{/* ignore */}};
  const onVoice=()=>{quiet();setPlaying(false);};
  window.addEventListener(VOICE_START_EVENT,onVoice);
  return ()=>{window.removeEventListener(VOICE_START_EVENT,onVoice);quiet();};
 },[]);

 const answer=(text,source,confidence)=>{setVoiceNote(null);if(state.stage==='whole')onTested?.(item,text,{source,confidence,helped:state.helped});setState(s=>reduceLesson(item,s,{type:'answer',text,source,confidence}));setTyped('');};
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
  {!state.hint&&<button type="button" className="ml-quiet ml-hint" onClick={()=>setState(s=>reduceLesson(item,s,{type:'hint'}))}>Show first letters</button>}
  {voiceNote&&<p className="ml-note" role="alert">{voiceNote}</p>}
 </div>;

 return <section className="ml ml-guided atelier" aria-label={`${state.review?'Review':'Memorize'} ${item.reference}`}>
  <div className={'atelier-top'+(art?'':' compact-ref')}>
   {art&&<img src={art.src} alt={art.alt} style={{objectPosition:art.focal}}/>}
   <div className="atelier-caption"><span>{state.review?'Review':'Scripture memory'} · KJV</span><h2>{item.reference}</h2></div>
  </div>
  <div className="rehearsal-stage">
   <div className="rehearsal-head">
    <button type="button" onClick={()=>onExit?.(state)}><span aria-hidden="true">‹</span> Back</button>
    <h3>{state.stage==='done'?'Finished':state.review?'From memory':`Step ${step+1} of ${steps.length}`}</h3>
   </div>
   {star}
   {!state.review&&<PathSteps item={item} now={state.stage}/>}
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
   <button type="button" className="ml-go" onClick={()=>{try{audioRef.current?.pause();}catch{/* ignore */}setState(s=>reduceLesson(item,s,{type:'continue'}));}}>Start</button>
  </div>}
  {answerArea}
  {state.stage!=='done'&&state.stage!=='order'&&flameHint}
  {state.stage==='done'&&<div className="ml-actions">
   {onWeak&&state.result!=='learned'&&<button type="button" className="ml-go" onClick={onWeak}>Work on the words you missed</button>}
   {next&&(state.review||state.result!=='missed')?<>
    <button type="button" className="ml-go" onClick={onNext}>{next}</button>
    <button type="button" className="ml-quiet" onClick={()=>onExit?.(state)}>Back to Practice</button>
   </>:<button type="button" className={onWeak&&state.result!=='learned'?'ml-quiet':'ml-go'} onClick={()=>onExit?.(state)}>Back to Practice</button>}
   {state.result==='missed'&&<button type="button" className="ml-quiet" onClick={()=>setState(reduceLesson(item,state,{type:'again'}))}>Build it again now</button>}
  </div>}
 </section>;
}
