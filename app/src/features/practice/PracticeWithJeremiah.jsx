import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import './PracticeWithJeremiah.css';
import {OG1_PRACTICE_ITEMS} from '../../core/practice/og1Practice.js';
import {createPracticeController} from '../../core/practice/practiceController.js';
import {summarizeSession} from '../../core/practice/recallSession.js';
import {applyOutcome,clearProgress,loadProgress,saveProgress,selectRound} from '../../core/practice/spacedRepetition.js';
import {bindMediaSession,createAshSpeaker,createUtteranceListener,practiceSpeechMode,requestWakeLock} from './practiceVoice.js';

// Practice with Jeremiah (prototype, behind VITE_PRACTICE_WITH_JEREMIAH).
// Practice only: it never writes lesson progress or assessment records.
// Restricted by design for children: no free chat, no AI replies, no links
// out, no accounts, nothing recorded or uploaded by the app.
const CONSENT_KEY='jeremiah.practice.consent.v1';
const storage=()=>{try{return window.localStorage;}catch{return null;}};
const readConsent=()=>{try{return JSON.parse(storage()?.getItem(CONSENT_KEY)||'null');}catch{return null;}};

const STATUS={
 ready:'Ready when you are.',speaking:'Jeremiah is speaking…',listening:'Your turn. Say the verse.',
 paused:'Paused.',stopped:'Practice stopped.',done:'Round complete.',finishing:'Jeremiah is speaking…',
};

function ConsentGate({onAccept}){
 const [role,setRole]=useState('');
 const [agreed,setAgreed]=useState(false);
 return <section className="pwj-card" aria-labelledby="pwj-consent-title">
  <h2 id="pwj-consent-title">Before you start</h2>
  <p>Practice with Jeremiah helps you learn KJV Scripture word for word, by listening and speaking.</p>
  <ul className="pwj-facts">
   <li>Your voice is turned into words by this device’s browser. Depending on the browser, that can happen on the device or through Apple or Google. Jeremiah never records, keeps or uploads your voice.</li>
   <li>Practice progress is saved only on this device. You can clear it at any time.</li>
   <li>Practice never counts toward lesson results or assessments.</li>
   <li>There is no chat and no links to other sites.</li>
  </ul>
  <fieldset className="pwj-roles"><legend>Who is setting this up?</legend>
   <label><input type="radio" name="pwj-role" value="guardian" checked={role==='guardian'} onChange={()=>setRole('guardian')}/> A parent or guardian, for a child</label>
   <label><input type="radio" name="pwj-role" value="adult" checked={role==='adult'} onChange={()=>setRole('adult')}/> An adult learner, for myself</label>
  </fieldset>
  <label className="pwj-agree"><input type="checkbox" checked={agreed} onChange={e=>setAgreed(e.target.checked)}/> {role==='guardian'?'I am the parent or guardian and I agree to my child using the microphone for practice.':'I agree to use the microphone for practice.'}</label>
  <button type="button" className="pwj-primary" disabled={!role||!agreed} onClick={()=>onAccept({role,at:new Date().toISOString()})}>Continue</button>
 </section>;
}

export default function PracticeWithJeremiah(){
 const [consent,setConsent]=useState(readConsent);
 const [progress,setProgress]=useState(()=>loadProgress(storage()));
 const [view,setView]=useState(null);
 const [typed,setTyped]=useState('');
 const [speechMode,setSpeechMode]=useState(null);
 const controllerRef=useRef(null);
 const wakeRef=useRef(null);
 const round=useMemo(()=>selectRound(OG1_PRACTICE_ITEMS,progress,{limit:5}),[progress]);

 const releaseWake=()=>{try{wakeRef.current?.release();}catch{/* ignore */}wakeRef.current=null;};

 const start=useCallback(async(forceTyping=false)=>{
  controllerRef.current?.stop();
  const mode=forceTyping?'typing':await practiceSpeechMode();
  setSpeechMode(mode);
  let latest=loadProgress(storage());
  const controller=createPracticeController({
   items:selectRound(OG1_PRACTICE_ITEMS,latest,{limit:5}),
   speak:createAshSpeaker(),
   listen:createUtteranceListener({mode}),
   onChange:setView,
   onOutcome:(id,outcome)=>{latest=applyOutcome(latest,id,outcome);saveProgress(storage(),latest);setProgress(latest);},
  });
  controllerRef.current=controller;
  if(mode==='typing')controller.useTyping();
  wakeRef.current=await requestWakeLock();
  controller.start();
 },[]);

 useEffect(()=>{
  const unbind=bindMediaSession({onPause:()=>controllerRef.current?.pause(),onResume:()=>controllerRef.current?.resume()});
  // Leaving the page stops practice: the microphone never stays open in the background.
  const onHidden=()=>{if(document.hidden)controllerRef.current?.pause();};
  document.addEventListener('visibilitychange',onHidden);
  return ()=>{unbind();document.removeEventListener('visibilitychange',onHidden);controllerRef.current?.stop();releaseWake();};
 },[]);

 const phase=view?.state.phase||'ready';
 useEffect(()=>{if(['done','stopped'].includes(phase))releaseWake();},[phase]);

 if(!consent)return <main className="pwj"><Header/><ConsentGate onAccept={c=>{try{storage()?.setItem(CONSENT_KEY,JSON.stringify(c));}catch{/* optional */}setConsent(c);}}/></main>;

 const c=controllerRef.current;
 const s=view?.state;
 const item=s?.items[s.index];
 const typing=view?.inputMode==='typing';
 const active=view&&!['done','stopped','ready'].includes(phase);
 const summary=s?summarizeSession(s):null;

 return <main className="pwj">
  <Header/>
  {!active&&<section className="pwj-card">
   {phase==='done'&&summary&&<p className="pwj-summary" role="status">You practised {summary.practised} {summary.practised===1?'verse':'verses'}: {summary.exact} word for word{summary.learning?`, ${summary.learning} still learning`:''}{summary.unclear?`, ${summary.unclear} not heard clearly`:''}.</p>}
   <p>{round.length?`Next round: ${round.map(i=>i.reference).join(', ')}.`:'Nothing is due right now. Come back later, or practise again anyway.'}</p>
   <div className="pwj-row">
    <button type="button" className="pwj-primary" onClick={()=>start(false)} disabled={!round.length}>{phase==='ready'?'Start practice':'Practise again'}</button>
    <button type="button" onClick={()=>start(true)} disabled={!round.length}>Practise by typing</button>
   </div>
   <p className="pwj-note">Keep this screen on and the page open. Jeremiah speaks first, then listens. If you use earbuds, wait for Jeremiah to finish before you speak.</p>
  </section>}

  {active&&item&&<section className="pwj-card pwj-live" aria-live="polite">
   <p className="pwj-progress">Verse {s.index+1} of {s.items.length}</p>
   <h2 className="pwj-ref">{item.reference}{item.excerpt?<span className="pwj-tag"> (lesson excerpt)</span>:null}</h2>
   <p className={'pwj-status pwj-'+phase} role="status">{typing&&phase==='listening'?'Your turn. Type the verse.':STATUS[phase]}</p>
   <ol className="pwj-captions" aria-label="What Jeremiah said">{(view.captions||[]).map((line,i)=><li key={i}>{line}</li>)}</ol>
   {s.lastCheck&&s.lastCheck.status!=='exact'&&s.lastCheck.differences?.length>0&&<p className="pwj-diff">Check: {s.lastCheck.differences.slice(0,3).map(d=>d.type==='changed'?`“${d.expected}” (heard “${d.given}”)`:d.type==='missing'?`missing “${d.expected}”`:`extra “${d.given}”`).join('; ')}</p>}
   {typing&&phase==='listening'&&<form className="pwj-type" onSubmit={e=>{e.preventDefault();if(c?.submitTyped(typed))setTyped('');}}>
    <label htmlFor="pwj-typed">Type the verse from memory</label>
    <textarea id="pwj-typed" rows={3} value={typed} onChange={e=>setTyped(e.target.value)} autoComplete="off" spellCheck={false}/>
    <button type="submit" className="pwj-primary">Check</button>
   </form>}
   <div className="pwj-controls">
    {phase==='paused'?<button type="button" className="pwj-primary" onClick={()=>c?.resume()}>Resume</button>:<button type="button" onClick={()=>c?.pause()}>Pause</button>}
    <button type="button" onClick={()=>s.muted?c?.unmute():c?.mute()} aria-pressed={s.muted}>{s.muted?'Unmute Jeremiah':'Mute Jeremiah'}</button>
    <button type="button" onClick={()=>c?.skip()}>Skip verse</button>
    {speechMode!=='typing'&&<button type="button" onClick={()=>typing?c?.useVoice():c?.useTyping()}>{typing?'Use voice':'Type instead'}</button>}
    <button type="button" className="pwj-stop" onClick={()=>c?.stop()}>Stop</button>
   </div>
  </section>}

  <footer className="pwj-foot">
   <button type="button" className="pwj-link" onClick={()=>{clearProgress(storage());setProgress(loadProgress(storage()));}}>Clear practice progress on this device</button>
  </footer>
 </main>;
}

function Header(){
 return <header className="pwj-head"><p className="pwj-kicker">Prototype</p><h1>Practice with Jeremiah</h1><p>Scripture memory, word for word (KJV).</p></header>;
}
