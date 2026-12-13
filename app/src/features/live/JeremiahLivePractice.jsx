import {useEffect,useMemo,useRef,useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import PassagePicker from '../practice/PassagePicker.jsx';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {createOwnerPasskeyClient,passkeySupported} from './ownerPasskeyClient.js';
import {createLivePracticeTools} from '../../core/practice/livePracticeTools.js';
import {OG1_PRACTICE_ITEMS} from '../../core/practice/og1Practice.js';
import {todaysVerse} from '../../core/practice/standardsPractice.js';
import {applyOutcome,loadProgress,saveProgress,selectRound} from '../../core/practice/spacedRepetition.js';
import './JeremiahLiveMock.css';
import '../practice/PracticeLanding.css';
import '../practice/PracticeWithJeremiah.css';

// Live practice (owner, Dec 12 2026): Practice with Jeremiah in Live mode,
// adults, memorization only. Same real-time Jeremiah as #talk, same voice
// (ash) and character. He gets the verse and every grade from this device:
// the KJV passage and the existing word-for-word checker
// (livePracticeTools.js). Questions are pointed to Ask Jeremiah.
// Reachable at #talk-practice in preview builds only (liveRoute.js); the
// server route is owner-only and 404 unless the trial preview is switched on.
const MOOD={connecting:'preparing',listening:'listening','user-speaking':'listening',thinking:'thinking',speaking:'speaking',muted:'paused',ended:'tap',error:'error',idle:'tap'};
const storage=()=>{try{return window.localStorage;}catch{return null;}};
const LESSON_POOL=OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt);

export default function JeremiahLivePractice(){
 const [screen,setScreen]=useState('choose'); // choose | pick | live
 const [items,setItems]=useState(null);
 const [phase,setPhase]=useState('idle');
 const [status,setStatus]=useState('Tap Start, then say “I’m ready.”');
 const [lines,setLines]=useState([]);
 const [muted,setMuted]=useState(false);
 const [needOwner,setNeedOwner]=useState(false);
 const [ownerBusy,setOwnerBusy]=useState(false);
 const [results,setResults]=useState({});
 const talk=useRef(null);
 const endRef=useRef(null);
 const today=useMemo(()=>todaysVerse(),[]);

 useEffect(()=>()=>talk.current?.close(),[]);
 useEffect(()=>{endRef.current?.scrollIntoView?.({block:'end',behavior:'smooth'});},[lines]);

 function choose(list){
  talk.current?.close();talk.current=null;
  setItems(list);setResults({});setLines([]);setPhase('idle');setStatus('Tap Start, then say “I’m ready.”');setScreen('live');
 }
 function lessonRound(){choose(selectRound(LESSON_POOL,loadProgress(storage()),{limit:5}));}

 function build(){
  const tools=createLivePracticeTools({
   items,
   learnerText:()=>talk.current?.learnerText()||Promise.resolve(''),
   onOutcome:(item,o)=>{
    const outcome=o.result==='exact'?{result:'exact',hints:o.hints}:{result:'learning',hints:o.hints};
    const store=storage();saveProgress(store,applyOutcome(loadProgress(store),item.id,outcome));
    setResults(r=>({...r,[item.id]:o.result}));
   },
  });
  return createRealtimeTalk({
   mode:'practice',localTools:tools,checkLines:false,
   onPhase:setPhase,onStatus:setStatus,onLines:setLines,
   onEnded:msg=>{setMuted(false);if(msg==='owner-only'){setNeedOwner(true);setStatus('Only the owner can practice here. Verify it’s you first.');}else if(msg)setStatus(msg);},
  });
 }
 const live=!['idle','ended','error'].includes(phase);
 const start=()=>{
  setNeedOwner(false);
  talk.current?.close();talk.current=build();
  talk.current.start().catch(()=>{setPhase('error');setStatus('Could not start. Try again.');});
 };
 async function verifyOwner(){
  setOwnerBusy(true);
  try{await createOwnerPasskeyClient().verify();setNeedOwner(false);setStatus('Verified. Tap Start, then say “I’m ready.”');}
  catch{setStatus('Passkey check didn’t finish. Try again.');}
  finally{setOwnerBusy(false);}
 }

 return <div className="jl">
  <header className="jl-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">Owner private test</span></div>
   <a className="jl-back" href="#talk">← Talk with Jeremiah</a>
   <h1>Practice with Jeremiah, live</h1>
   <p>Memorize Scripture out loud with Jeremiah in real time (KJV). He gives you the verse, listens while you say it back, and checks it word for word. Practice only: for questions, use Ask Jeremiah. Adult owner trial; progress stays on this device.</p>
  </header>
  <main className="jl-body">
   {screen==='choose'&&<section className="jl-card" aria-label="Choose what to practice">
    <p className="jl-eyebrow">What do you want to practice?</p>
    <div className="jl-controls" style={{flexDirection:'column',alignItems:'stretch'}}>
     {today&&<button type="button" className="jl-primary" onClick={()=>choose([today])}>Today’s verse: {today.reference}</button>}
     <button type="button" className="jl-quiet" onClick={lessonRound}>Lesson verses (up to 5, due first)</button>
     <button type="button" className="jl-quiet" onClick={()=>setScreen('pick')}>Choose a passage</button>
    </div>
   </section>}

   {screen==='pick'&&<PassagePicker onCancel={()=>setScreen('choose')} onStart={item=>choose([item])}/>}

   {screen==='live'&&items&&<div className="jl-conversation" data-surface="practice" data-phase={phase}>
    <p className="jl-mock-note" role="note">Jeremiah is an AI Bible teaching tool. Private owner preview.</p>
    <section className="jl-card" aria-label="This round">
     <p className="jl-eyebrow">This round</p>
     <ol>{items.map(i=><li key={i.id}>{i.reference}{results[i.id]==='exact'?' ✓ word for word':results[i.id]?' · keep practicing':''}</li>)}</ol>
     {!live&&<button type="button" className="jl-quiet" onClick={()=>setScreen('choose')}>Change verses</button>}
    </section>
    <section className={'jl-stage jl-phase-'+(phase==='speaking'?'jeremiah-speaking':phase)} aria-label="Practice">
     <VoicePresence mood={MOOD[phase]||'tap'}/>
     <p className="jl-status" role="status" aria-live="polite">{status}</p>
     <div className="jl-controls">
      {!live&&<button type="button" className="jl-primary" onClick={start}>{phase==='idle'?'Start practice':'Start again'}</button>}
      {live&&<button type="button" className="jl-primary" aria-pressed={muted} onClick={()=>setMuted(talk.current.toggleMute())}>{muted?'Unmute':'Mute'}</button>}
      {live&&<button type="button" className="jl-end" onClick={()=>talk.current.end()}>End</button>}
     </div>
     {needOwner&&<div className="jl-controls">
      {passkeySupported()?<button type="button" className="jl-quiet" disabled={ownerBusy} onClick={verifyOwner}>Verify it’s you (passkey)</button>
       :<p className="jl-hint">This browser can’t use passkeys. Use Safari or a current Chrome.</p>}
     </div>}
    </section>
    {lines.some(l=>l.text.trim())&&<section className="jl-card jl-captions" aria-label="Captions">
     <p className="jl-eyebrow">Captions</p>
     <ol>{lines.filter(l=>l.text.trim()).map((l,i)=><li key={i} className={'jl-line jl-'+l.who}>
      <span className="jl-who">{l.who==='you'?'You (as heard)':'Jeremiah'}</span>
      <span className="jl-text">{l.text.trim()}</span>
     </li>)}</ol>
     <div ref={endRef}/>
    </section>}
   </div>}
  </main>
 </div>;
}
