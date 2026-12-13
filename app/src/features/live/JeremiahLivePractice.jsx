import {useEffect,useMemo,useRef,useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import PassagePicker from '../practice/PassagePicker.jsx';
import JeremiahFlame from './JeremiahFlame.jsx';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {createOwnerPasskeyClient,passkeySupported} from './ownerPasskeyClient.js';
import {parseGoTo,goToResult,savePendingGo,takePendingGo,openAppPlace,takeAutostart} from './liveNavigation.js';
import {flameState,alwaysListeningOn,setAlwaysListening} from './liveFlameState.js';
import {createLivePracticeTools,LIVE_PRACTICE_TOOL_NAMES} from '../../core/practice/livePracticeTools.js';
import {OG1_PRACTICE_ITEMS} from '../../core/practice/og1Practice.js';
import {todaysVerse} from '../../core/practice/standardsPractice.js';
import {applyOutcome,loadProgress,saveProgress,selectRound} from '../../core/practice/spacedRepetition.js';
import {summarize,verseRows,referenceForId,resolveItems,recordPracticeDay,practiceStreak} from '../../core/practice/practiceHome.js';
import {buildPassageItem,loadKjvChapter} from '../../core/practice/passageSource.js';
import {verifiedItemFor} from '../../core/practice/standardsPractice.js';
import './JeremiahLiveMock.css';
import '../practice/PracticeLanding.css';
import '../practice/PracticeWithJeremiah.css';
import './JeremiahLivePractice.css';

// Live practice (owner, Dec 12-13 2026): Practice with Jeremiah in Live mode,
// adults, memorization only. Same real-time Jeremiah as #talk, same voice
// (ash) and character. He gets the verse and every grade from this device:
// the KJV passage and the existing word-for-word checker
// (livePracticeTools.js).
// - Home = six section banners (owner: "more just section banners").
// - The floating flame is how you talk to him: tap to talk, tap when done
//   (owner: "I'd rather have tap to talk"). One call for the whole page, so
//   he can move you around it by voice ("start my review", "show my verses"),
//   and a Bible question opens Ask Jeremiah (liveNavigation.js).
// Reachable at #talk-practice in preview builds only (liveRoute.js); the
// server route is owner-only and 404 unless the trial preview is switched on.
const storage=()=>{try{return window.localStorage;}catch{return null;}};
const session=()=>{try{return window.sessionStorage;}catch{return null;}};
const LESSON_POOL=OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt);
const STEP_NAMES=[['hear','Hear'],['build','Build'],['fade','Fade'],['test','From memory']];
const READY='Tap the flame. Jeremiah will begin.';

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
 const [always,setAlways]=useState(()=>alwaysListeningOn(storage()));
 const [muted,setMuted]=useState(false);
 const capRef=useRef(null);
 const talk=useRef(null);
 const round=useRef(null);     // the current round's practice tools
 const progressRef=useRef(progress);
 const today=useMemo(()=>todaysVerse(),[]);
 const sum=useMemo(()=>summarize(progress),[progress]);
 const streak=practiceStreak(storage());
 const keepId=sum.learning[0]||null;
 progressRef.current=progress;

 useEffect(()=>()=>talk.current?.close(),[]);
 useEffect(()=>{const box=capRef.current;if(box)box.scrollTop=box.scrollHeight;},[lines,showCaptions]);

 // ---------- rounds ----------
 function newRound(list){
  round.current=createLivePracticeTools({
   items:list,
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
  setItems(list);setResults({});setLadder(null);setScreen('live');
  if(!talk.current?.isLive())setStatus(READY);
 }
 function choose(list){if(list?.length)newRound(list);}
 async function chooseIds(ids){
  setLoading(true);
  try{const list=await resolveItems(ids);if(list.length){newRound(list);return true;}setStatus('Those verses could not be loaded. Try again.');return false;}
  finally{setLoading(false);}
 }
 const lessonRound=()=>choose(selectRound(LESSON_POOL,loadProgress(storage()),{limit:5}));

 // ---------- moving around by voice ----------
 // Opening a verse hands back its first step in the same reply, so Jeremiah
 // says "Opening Acts 2:38" and starts it with no second tool call (Dec 13:
 // two calls in one turn ended in "Responses handoff incomplete").
 async function started(go){
  let first={};try{first=JSON.parse(await round.current.run('get_step'));}catch{/* he can still call get_step */}
  return {opened:go.target,...first,opening_line:go.say,
   then:first.jeremiah_says?`Say "${go.say}" then jeremiah_says exactly, then stop and wait. Add nothing.`:'Say the opening_line, then call get_step.'};
 }
 async function goTo(go){
  const s=summarize(progressRef.current);
  switch(go.target){
   case 'ask_jeremiah':
    savePendingGo(session(),go);
    setTimeout(()=>{window.location.hash='talk';},2600); // after he confirms
    return goToResult(go);
   case 'practice_home':setScreen('home');return goToResult(go);
   case 'learn_new':setScreen('new');return goToResult(go,{then:`Say only: "${go.say}" Then ask: today’s verse, lesson verses, or a passage they name?`});
   case 'my_verses':setScreen('verses');return goToResult(go);
   case 'passage':{
    // A verse they named ("Acts 2:38"): the lesson's own text when it is a
    // lesson verse, otherwise read from the KJV source. Never from the model.
    const p=go.passage,known=verifiedItemFor(p);
    if(known){choose([known]);return await started(go);}
    setLoading(true);
    try{
     const ch=await loadKjvChapter(p.book,p.chapter);
     const built=ch.error?ch:buildPassageItem({book:p.book,chapter:p.chapter,from:p.from,to:p.to,verses:ch.verses});
     if(built.item){choose([built.item]);return await started(go);}
     return {error:built.error||'not-found',then:built.error==='too-long'||built.error==='too-many'?'Say that passage is too long to memorize in one go, and ask for fewer verses.':'Say you could not open that passage, and ask them to say the reference again.'};
    }finally{setLoading(false);}
   }
   case 'todays_verse':if(!today)break;choose([today]);return await started(go);
   case 'lesson_verses':lessonRound();return await started(go);
   case 'review':
    if(!s.due.length)return {opened:'review',then:'Say only: "Nothing is due for review right now." Then offer today’s verse.'};
    if(await chooseIds(s.due.slice(0,5)))return await started(go);
    break;
   case 'keep_learning':
    if(!s.learning.length)return {opened:'keep_learning',then:'Say only: "You have nothing in progress." Then offer today’s verse.'};
    if(await chooseIds([s.learning[0]]))return await started(go);
    break;
   default:
    // The rest of the app ("start lesson one", "open Acts 2"): leaving
    // Practice ends this call; the flame in the menu picks up from there.
    if(go?.hash){setTimeout(()=>openAppPlace(go),2600);return goToResult(go);}
    break;
  }
  return goToResult(null);
 }
 // A move made from Ask Jeremiah ("start my review") lands here.
 // From the flame in the bottom menu, the call carries on here by itself.
 useEffect(()=>{
  const go=takePendingGo(session());
  if(go&&go.route==='talk-practice')goTo(go);
  if(takeAutostart(session()))connect();
 },[]);// eslint-disable-line react-hooks/exhaustive-deps

 // One stable tool box for the whole call: practice tools for the current
 // round, plus go_to. No round yet: he asks what to practice.
 const tools=useRef({
  names:[...LIVE_PRACTICE_TOOL_NAMES,'go_to'],
  run:async(name,args)=>{
   if(name==='go_to')return JSON.stringify(await goTo(parseGoTo(args)||{target:null}).catch(()=>goToResult(null)));
   if(!round.current)return JSON.stringify({error:'no-passage',then:'Nothing is picked yet. Ask what they want: their review, today’s verse, or lesson verses. When they answer, call go_to.'});
   return round.current.run(name);
  },
 });

 // ---------- the call ----------
 function connect(){
  setNeedOwner(false);
  talk.current?.close();
  talk.current=createRealtimeTalk({
   mode:'practice',localTools:tools.current,checkLines:false,speakFirst:true,tapToTalk:!always,
   // Pauses to remember mid-verse get longer grace; the last words close it at once.
   silenceMs:3000,isComplete:said=>Boolean(round.current?.isComplete(said)),
   startedStatus:always?'Listening. Just talk.':'Listen to Jeremiah. Tap the flame when it’s your turn.',
   onPhase:setPhase,onStatus:setStatus,onLines:setLines,
   onEnded:msg=>{setMuted(false);if(msg==='owner-only'){setNeedOwner(true);setStatus('Only the owner can practice here. Verify it’s you first.');}else if(msg)setStatus(msg);},
  });
  talk.current.start().catch(()=>{setPhase('error');setStatus('Could not start. Try again.');});
 }
 const live=!['idle','ended','error'].includes(phase);
 const flame=flameState(phase,live);
 function tapFlame(){
  const t=talk.current;
  if(!live||!t?.isLive()){connect();return;}
  if(always){setMuted(t.toggleMute());return;}
  if(t.isTalking())t.talkEnd();else t.talkStart();
 }
 async function verifyOwner(){
  setOwnerBusy(true);
  try{await createOwnerPasskeyClient().verify();setNeedOwner(false);setStatus('Verified. '+READY);}
  catch{setStatus('Passkey check didn’t finish. Try again.');}
  finally{setOwnerBusy(false);}
 }
 function toggleAlways(){const next=!always;setAlways(next);setAlwaysListening(storage(),next);setStatus(next?'Always listening is on. It starts with your next call.':'Tap to talk is on. It starts with your next call.');}
 const back=<button type="button" className="lp-back" onClick={()=>setScreen('home')}>← Practice home</button>;

 return <div className="jl lp-page">
  <header className="jl-head lp-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">Owner private test</span></div>
   <a className="jl-back" href="#home">← Back to the app</a>
   <div className="lp-head-row">
    <h1>Practice</h1>
    <span className="lp-streak"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFB54C" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3-1-3 0-6 1-8.5z"/></svg>{streak?streak+'-day streak':'Start a streak'}</span>
   </div>
  </header>
  <main className="jl-body">
   {(live||status!==READY)&&<p className="lp-status" role="status" aria-live="polite">{muted?'Muted. Tap the flame to unmute.':status}</p>}
   {needOwner&&<div className="jl-controls">
    {passkeySupported()?<button type="button" className="jl-quiet" disabled={ownerBusy} onClick={verifyOwner}>Verify it’s you (passkey)</button>
     :<p className="jl-hint">This browser can’t use passkeys. Use Safari or a current Chrome.</p>}
   </div>}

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
    <label className="lp-switch"><input type="checkbox" checked={always} onChange={toggleAlways}/> Always listening (advanced). Off: tap the flame to talk.</label>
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
    {back}
    <section className="jl-card" aria-label="This round">
     <p className="jl-eyebrow">This round</p>
     <ol>{items.map(i=><li key={i.id}>{i.reference}{results[i.id]==='memorized'?' ✓ memorized':results[i.id]?' · keep practicing':''}</li>)}</ol>
    </section>
    {ladder&&live&&<section className="jl-card lp-ladder" aria-label="Memory steps">
     <p className="jl-eyebrow">{ladder.reference}{ladder.review?' · review':''}</p>
     <ol className="lp-steps">{STEP_NAMES.map(([id,label])=><li key={id} aria-current={ladder.stage===id?'step':undefined} className={ladder.stage===id?'lp-on':STEP_NAMES.findIndex(x=>x[0]===id)<STEP_NAMES.findIndex(x=>x[0]===ladder.stage)?'lp-done':''}>{label}</li>)}</ol>
     <p className="lp-screen" aria-live="polite">{ladder.stage==='fade'?ladder.screen:ladder.stage==='test'?'Say it from memory.':ladder.stage==='build'?<><span className="lp-new">New phrase ({ladder.chunk+1} of {ladder.chunks})</span>{'“'+ladder.phrase+'”'}<span className="lp-then">Then say it back.</span></>:'Just listen.'}</p>
    </section>}
    {!live&&<section className="jl-card" aria-label="How it works">
     <p className="jl-eyebrow">How it works</p>
     <ol className="lp-how">
      <li><strong>Tap the flame</strong> (bottom right). Jeremiah begins.</li>
      <li><strong>Your turn?</strong> Tap the flame and talk. It stops listening when you finish.</li>
      <li><strong>Hear, build, fade, then from memory.</strong> He checks every word.</li>
     </ol>
     <p className="jl-hint">Stuck? Say “help.” Want something else? Say “start my review” or ask a question, and he’ll take you there.</p>
    </section>}
   </div>}

   {live&&<div className="jl-controls lp-call">
    <button type="button" className="jl-end" onClick={()=>talk.current?.end()}>End call</button>
   </div>}
   {lines.some(l=>l.text.trim())&&<section className="jl-card" aria-label="Captions">
    <button type="button" className="lp-back" aria-expanded={showCaptions} onClick={()=>setShowCaptions(v=>!v)}>{showCaptions?'Hide captions':'Show captions'}</button>
    {showCaptions&&<ol className="lp-captions" ref={capRef}>{lines.filter(l=>l.text.trim()).map((l,i)=><li key={i} className={'jl-line jl-'+l.who}>
     <span className="jl-who">{l.who==='you'?'You (as heard)':'Jeremiah'}</span>
     <span className="jl-text">{l.text.trim()}</span>
    </li>)}</ol>}
   </section>}
  </main>
  <JeremiahFlame state={always&&live&&muted?'listening':flame} onTap={tapFlame}/>
 </div>;
}
