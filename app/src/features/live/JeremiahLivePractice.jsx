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
import {summarize,verseRows,referenceForId,resolveItems,recordPracticeDay,practiceStreak} from '../../core/practice/practiceHome.js';
import './JeremiahLiveMock.css';
import '../practice/PracticeLanding.css';
import '../practice/PracticeWithJeremiah.css';
import './JeremiahLivePractice.css';

// Live practice (owner, Dec 12-13 2026): Practice with Jeremiah in Live mode,
// adults, memorization only. Same real-time Jeremiah as #talk, same voice
// (ash) and character. He gets the verse and every grade from this device:
// the KJV passage and the existing word-for-word checker
// (livePracticeTools.js). Questions are pointed to Ask Jeremiah.
// Home = six section banners (owner: "more just section banners"; design:
// claude.ai artifact "Practice home screen").
// Reachable at #talk-practice in preview builds only (liveRoute.js); the
// server route is owner-only and 404 unless the trial preview is switched on.
const MOOD={connecting:'preparing',listening:'listening','user-speaking':'listening',thinking:'thinking',speaking:'speaking',muted:'paused',ended:'tap',error:'error',idle:'tap'};
const storage=()=>{try{return window.localStorage;}catch{return null;}};
const LESSON_POOL=OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt);
const STEP_NAMES=[['hear','Hear'],['build','Build'],['fade','Fade'],['test','From memory']];
const READY='Tap Start. Jeremiah will begin.';

const ICONS={
 review:'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
 keep:'M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7',
 learn:'M12 5v14M5 12h14',
 helps:'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z',
 games:'M6 12h4M8 10v4M15 13h.01M18 11h.01M17.3 5H6.7a4 4 0 0 0-4 3.6L2 15a3 3 0 0 0 5.2 2.1L9 15h6l1.8 2.1A3 3 0 0 0 22 15l-.7-6.4A4 4 0 0 0 17.3 5z',
 verses:'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
};
const HELPS=[
 ['First-letter card','The verse as first letters. Glance at it anywhere.'],
 ['Type the letters','Tap each word’s first letter. Quiet, no talking.'],
 ['Listen on repeat','Jeremiah says it slowly three times.'],
 ['Tap to reveal','Hidden verse. Tap a phrase only when you’re stuck.'],
];
const GAMES=[
 ['Fill the gap','He leaves out a word. You say it.'],
 ['Ping-pong','Take turns, phrase by phrase.'],
 ['Finish it','He starts the verse. You finish it.'],
 ['Unscramble','Tap the phrases into order.'],
 ['Name that verse','Hear a verse, give the reference.'],
 ['Beat your time','Word for word, faster than last time.'],
];

function Banner({icon,title,sub,count,primary,disabled,onClick}){
 return <button type="button" className={'lp-banner'+(primary?' lp-banner-primary':'')} disabled={disabled} onClick={onClick}>
  <span className="lp-banner-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[icon]}/></svg></span>
  <span className="lp-banner-text"><span className="lp-banner-title">{title}</span><span className="lp-banner-sub">{sub}</span></span>
  {count?<span className="lp-banner-count" aria-label={count+' due'}>{count}</span>:null}
  <svg className="lp-banner-chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
 </button>;
}

export default function JeremiahLivePractice(){
 const [screen,setScreen]=useState('home'); // home | new | pick | helps | games | verses | live
 const [items,setItems]=useState(null);
 const [phase,setPhase]=useState('idle');
 const [status,setStatus]=useState(READY);
 const [lines,setLines]=useState([]);
 const [muted,setMuted]=useState(false);
 const [needOwner,setNeedOwner]=useState(false);
 const [ownerBusy,setOwnerBusy]=useState(false);
 const [results,setResults]=useState({});
 const [ladder,setLadder]=useState(null);
 const [progress,setProgress]=useState(()=>loadProgress(storage()));
 const [loading,setLoading]=useState(false);
 // Captions are off by default (owner, Dec 13: the transcript "pulls the
 // screen there while I am trying to work"). When on, they scroll inside
 // their own box and never move the page.
 const [showCaptions,setShowCaptions]=useState(false);
 const capRef=useRef(null);
 const talk=useRef(null);
 const today=useMemo(()=>todaysVerse(),[]);
 const sum=useMemo(()=>summarize(progress),[progress]);
 const streak=practiceStreak(storage()); // recomputed on each render (progress changes re-render)
 const keepId=sum.learning[0]||null;

 useEffect(()=>()=>talk.current?.close(),[]);
 useEffect(()=>{const box=capRef.current;if(box)box.scrollTop=box.scrollHeight;},[lines,showCaptions]);

 function goHome(){talk.current?.close();talk.current=null;setPhase('idle');setProgress(loadProgress(storage()));setScreen('home');}
 function choose(list){
  if(!list?.length)return;
  talk.current?.close();talk.current=null;
  setItems(list);setResults({});setLadder(null);setLines([]);setPhase('idle');setStatus(READY);setScreen('live');
 }
 async function chooseIds(ids){
  setLoading(true);
  try{const list=await resolveItems(ids);if(list.length)choose(list);else setStatus('Those verses could not be loaded. Try again.');}
  finally{setLoading(false);}
 }
 function lessonRound(){choose(selectRound(LESSON_POOL,loadProgress(storage()),{limit:5}));}

 function build(){
  const tools=createLivePracticeTools({
   items,
   learnerText:()=>talk.current?.learnerText()||Promise.resolve(''),
   // Learned before (box 1 or higher) = review: straight to the memory test.
   isReview:item=>(loadProgress(storage()).items[item.id]?.box||0)>=1,
   onState:setLadder,
   onOutcome:(item,o)=>{
    // Only the clean final test from memory moves a passage up for review.
    const outcome=o.result==='memorized'?{result:'exact',hints:0}:o.result==='exact-with-help'?{result:'exact',hints:Math.max(1,o.hints)}:{result:'learning',hints:o.hints};
    const store=storage();const next=applyOutcome(loadProgress(store),item.id,outcome);saveProgress(store,next);recordPracticeDay(store);
    setProgress(next);setResults(r=>({...r,[item.id]:o.result}));
   },
  });
  return createRealtimeTalk({
   mode:'practice',localTools:tools,checkLines:false,speakFirst:true,
   startedStatus:'Jeremiah is starting. Listen, then say it back when he asks.',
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
  try{await createOwnerPasskeyClient().verify();setNeedOwner(false);setStatus('Verified. '+READY);}
  catch{setStatus('Passkey check didn’t finish. Try again.');}
  finally{setOwnerBusy(false);}
 }
 const back=<button type="button" className="lp-back" onClick={goHome}>← Practice home</button>;

 return <div className="jl">
  <header className="jl-head lp-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">Owner private test</span></div>
   <div className="lp-head-row">
    <h1>Practice</h1>
    <span className="lp-streak"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFB54C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3-1-3 0-6 1-8.5z"/></svg>{streak?streak+"-day streak":"Start a streak"}</span>
   </div>
  </header>
  <main className="jl-body">
   {screen==='home'&&<nav className="lp-banners" aria-label="Practice">
    <Banner icon="review" primary title="Review" disabled={!sum.due.length||loading}
     sub={sum.due.length?'From memory with Jeremiah':sum.memorized.length?'Nothing due. Nice work.':'Memorize a verse first'}
     count={sum.due.length||null} onClick={()=>chooseIds(sum.due.slice(0,5))}/>
    <Banner icon="keep" title="Keep learning" disabled={!keepId||loading}
     sub={keepId?referenceForId(keepId)+' · pick up where you left off':'Nothing in progress'} onClick={()=>chooseIds([keepId])}/>
    <Banner icon="learn" title="Learn a new verse" sub="Today’s verse, lesson verses or any KJV" onClick={()=>setScreen('new')}/>
    <Banner icon="helps" title="Quick helps" sub="First letters, listen, tap to reveal" onClick={()=>setScreen('helps')}/>
    <Banner icon="games" title="Memory games" sub="Fill the gap, ping-pong and more" onClick={()=>setScreen('games')}/>
    <Banner icon="verses" title="My verses" sub={sum.total?`${sum.memorized.length} memorized · ${sum.learning.length} learning`:'Your verses will show here'} onClick={()=>setScreen('verses')}/>
    {loading&&<p className="jl-hint" role="status">Loading verses…</p>}
   </nav>}

   {screen==='new'&&<section className="jl-card" aria-label="Learn a new verse">
    {back}
    <p className="jl-eyebrow">Learn a new verse</p>
    <div className="jl-controls" style={{flexDirection:'column',alignItems:'stretch'}}>
     {today&&<button type="button" className="jl-primary" onClick={()=>choose([today])}>Today’s verse: {today.reference}</button>}
     <button type="button" className="jl-quiet" onClick={lessonRound}>Lesson verses (up to 5)</button>
     <button type="button" className="jl-quiet" onClick={()=>setScreen('pick')}>Choose a passage</button>
    </div>
   </section>}

   {screen==='pick'&&<PassagePicker onCancel={()=>setScreen('new')} onStart={item=>choose([item])}/>}

   {(screen==='helps'||screen==='games')&&<section className="jl-card" aria-label={screen==='helps'?'Quick helps':'Memory games'}>
    {back}
    <p className="jl-eyebrow">{screen==='helps'?'Quick helps':'Memory games'}</p>
    <ul className="lp-list">{(screen==='helps'?HELPS:GAMES).map(([t,d])=><li key={t}><span className="lp-list-title">{t}</span><span className="lp-list-sub">{d}</span><span className="lp-soon">Coming soon</span></li>)}</ul>
   </section>}

   {screen==='verses'&&<section className="jl-card" aria-label="My verses">
    {back}
    <p className="jl-eyebrow">My verses</p>
    {verseRows(progress).length?<ul className="lp-list">{verseRows(progress).map(r=><li key={r.id}>
     <span className="lp-list-title">{r.reference}</span>
     <span className={'lp-chip lp-chip-'+r.kind}>{r.status}</span>
    </li>)}</ul>:<p className="jl-hint">No verses yet. Learn one and it will show here.</p>}
   </section>}

   {screen==='live'&&items&&<div className="jl-conversation" data-surface="practice" data-phase={phase}>
    {!live&&back}
    <p className="jl-mock-note" role="note">Jeremiah is an AI Bible teaching tool. Private owner preview.</p>
    <section className="jl-card" aria-label="This round">
     <p className="jl-eyebrow">This round</p>
     <ol>{items.map(i=><li key={i.id}>{i.reference}{results[i.id]==='memorized'?' ✓ memorized':results[i.id]?' · keep practicing':''}</li>)}</ol>
    </section>
    {ladder&&live&&<section className="jl-card lp-ladder" aria-label="Memory steps">
     <p className="jl-eyebrow">{ladder.reference}{ladder.review?' · review':''}</p>
     <ol className="lp-steps">{STEP_NAMES.map(([id,label])=><li key={id} aria-current={ladder.stage===id?'step':undefined} className={ladder.stage===id?'lp-on':STEP_NAMES.findIndex(x=>x[0]===id)<STEP_NAMES.findIndex(x=>x[0]===ladder.stage)?'lp-done':''}>{label}</li>)}</ol>
     <p className="lp-screen" aria-live="polite">{ladder.stage==='fade'?ladder.screen:ladder.stage==='test'?'Say it from memory.':ladder.stage==='build'?<><span className="lp-new">New phrase ({ladder.chunk+1} of {ladder.chunks})</span>{'“'+ladder.phrase+'”'}<span className="lp-then">Then say it all from the start.</span></>:'Just listen.'}</p>
    </section>}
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
    {!live&&<section className="jl-card" aria-label="How it works">
     <p className="jl-eyebrow">How it works</p>
     <ol className="lp-how">
      <li><strong>Hear it.</strong> Jeremiah says the verse once.</li>
      <li><strong>Build it.</strong> He gives a phrase; you say everything so far.</li>
      <li><strong>Fade it.</strong> Words disappear from your screen; you say it whole.</li>
      <li><strong>From memory.</strong> Just the reference. Say it word for word.</li>
     </ol>
     <p className="jl-hint">Just talk. Stuck? Say “help.” Know it already? Say the whole verse.</p>
    </section>}
    {lines.some(l=>l.text.trim())&&<section className="jl-card" aria-label="Captions">
     <button type="button" className="lp-back" aria-expanded={showCaptions} onClick={()=>setShowCaptions(v=>!v)}>{showCaptions?'Hide captions':'Show captions'}</button>
     {showCaptions&&<ol className="lp-captions" ref={capRef}>{lines.filter(l=>l.text.trim()).map((l,i)=><li key={i} className={'jl-line jl-'+l.who}>
      <span className="jl-who">{l.who==='you'?'You (as heard)':'Jeremiah'}</span>
      <span className="jl-text">{l.text.trim()}</span>
     </li>)}</ol>}
    </section>}
   </div>}
  </main>
 </div>;
}
