import {useCallback,useEffect,useRef,useState} from 'react';
import {settingArt,verseArt} from '../../data/curriculum/dailyDiscovery.js';
import {createLivePracticeTools,LIVE_PRACTICE_TOOL_NAMES} from '../../core/practice/livePracticeTools.js';
import {passageKey} from '../../core/practice/masteryEvidence.js';
import {createRealtimeTalk} from '../live/realtimeTalkClient.js';
import {createOwnerPasskeyClient,passkeyProblem,passkeySupported} from '../live/ownerPasskeyClient.js';
import {goToResult,openAppPlace,parseGoTo,savePendingGo} from '../live/liveNavigation.js';
import {flameState,setTapToTalk,tapToTalkOn} from '../live/liveFlameState.js';
import {borrowFlame,voiceBusy} from '../live/liveVoiceStore.js';

// Hands-free practice (owner, Dec 22 2026: build it into the new Practice and
// retire the old screen). Jeremiah coaches one adult out loud through the same
// memory ladder as before (livePracticeTools.js): hear, build, fade, then from
// memory. Every verse word and every grade comes from this device. What is
// learned here is recorded exactly like a verse learned by tapping, so it
// turns gold in My verses.
//
// The flame in the bottom menu drives this call while the screen is open, so
// there is only ever one Jeremiah on the line.
const local=()=>{try{return window.localStorage;}catch{return null;}};
const session=()=>{try{return window.sessionStorage;}catch{return null;}};
const AFTER_CONFIRM_MS=2600; // he says "Opening…" first, then the screen moves
const QUIET_END_MS=90000;    // recalling takes long pauses; an empty room should not cost money
const STEPS=[['hear','Hear'],['build','Build'],['fade','Fewer words'],['test','From memory']];
const LINE={
 idle:'Jeremiah says it, you say it back, and he checks every word.',
 connecting:'Connecting to Jeremiah…',speaking:'Jeremiah is talking.',listening:'Your turn. Just talk.',
 talking:'Listening…',thinking:'Checking…',error:'',
};
const withId=i=>i.id?i:{...i,id:passageKey(i)};

export default function HandsFree({items,isReview,onOutcome,onProgress,onTested,onExit,resolve,autostart=false,createTalk=createRealtimeTalk}){
 const [list,setList]=useState(()=>items.map(withId));
 const [ladder,setLadder]=useState(null);
 const [results,setResults]=useState({});
 const [phase,setPhase]=useState('idle');
 const [note,setNote]=useState('');
 const [needOwner,setNeedOwner]=useState(false);
 const [busy,setBusy]=useState(false);
 const [tapMode,setTapMode]=useState(()=>tapToTalkOn(local()));
 const talk=useRef(null);
 const callTapMode=useRef(tapMode);
 const round=useRef(null);
 const firstCall=useRef(true); // opened by the flame: he has already said hello
 const cb=useRef({});
 cb.current={isReview,onOutcome,onProgress,onTested,onExit,resolve};

 const newRound=useCallback(next=>{
  const own=next.map(withId);
  round.current=createLivePracticeTools({
   items:own,
   learnerText:()=>talk.current?.learnerText()||Promise.resolve(''),
   isReview:i=>cb.current.isReview(i),
   onTested:(...a)=>cb.current.onTested?.(...a),
   onState:s=>{setLadder(s);cb.current.onProgress(own[s.index],s);},
   onOutcome:(i,o)=>{
    // Moving on before the end is not a miss: nothing is recorded.
    if(o.result==='learning')return;
    setResults(r=>({...r,[i.id]:o.result}));cb.current.onOutcome(i,o.result);
   },
  });
  setList(own);setResults({});
 },[]);

 // Moving around by voice. A verse asked for here starts in the same call.
 async function goTo(go){
  if(!go)return goToResult(null);
  if(go.target==='ask_jeremiah'){
   savePendingGo(session(),go);setTimeout(()=>{window.location.hash='talk';},AFTER_CONFIRM_MS);
   return goToResult(go);
  }
  if(go.coached){
   const found=await cb.current.resolve(go);
   if(!found.items?.length)return {error:'not-opened',then:`Say only: "${found.note}" Then ask what they would like to practice instead.`};
   newRound(found.items);
   let first={};try{first=JSON.parse(await round.current.run('get_step'));}catch{/* he can still call get_step */}
   return {opened:go.target,...first,opening_line:go.say,
    then:first.jeremiah_says?`Say "${go.say}" then jeremiah_says exactly, then stop and wait. Add nothing.`:'Say the opening_line, then call get_step.'};
  }
  setTimeout(()=>openAppPlace(go),AFTER_CONFIRM_MS);
  return goToResult(go);
 }
 const tools=useRef(null);
 tools.current={names:[...LIVE_PRACTICE_TOOL_NAMES,'go_to'],run:async(name,args)=>name==='go_to'
  ?JSON.stringify(await goTo(parseGoTo(args)).catch(()=>goToResult(null)))
  :round.current.run(name)};

 function connect(){
  if(voiceBusy()){setNote('A sermon is recording, so Jeremiah can’t listen here. Finish the recording first.');return;}
  setNeedOwner(false);setNote('');
  talk.current?.close();
  callTapMode.current=tapMode;
  const t=createTalk({
   mode:'practice',continues:firstCall.current&&autostart,checkLines:false,speakFirst:true,tapToTalk:tapMode,idleEndMs:QUIET_END_MS,
   localTools:{names:tools.current.names,run:(n,a)=>tools.current.run(n,a)},
   silenceMs:3000,isComplete:said=>Boolean(round.current?.isComplete(said)),startedStatus:'',
   // Late messages from a call that was replaced are ignored.
   onPhase:p=>{if(talk.current===t)setPhase(p);},
   onStatus:s=>{if(talk.current===t&&/^(Problem|Tap the flame if|Ended after|Time limit|Today|This month)/.test(s))setNote(s);},
   onEnded:msg=>{
    if(talk.current!==t)return;
    if(msg==='owner-only'){setNeedOwner(true);setNote('Hands-free is only for the owner right now. Confirm it’s you first.');}
    else if(msg&&msg!=='Conversation ended.')setNote(msg);
   },
  });
  talk.current=t;firstCall.current=false;
  void t.start();
 }
 async function verifyOwner(){
  setBusy(true);
  try{await createOwnerPasskeyClient().verify();setNeedOwner(false);connect();}
  catch(e){setNote(passkeyProblem(e));}
  finally{setBusy(false);}
 }

 const at=ladder?.index||0;
 const item=list[at]||list[0];
 const result=results[item.id];
 const nextItem=list[at+1]||null;
 const live=!['idle','ended','error'].includes(phase);
 const state=flameState(phase,live);
 async function tap(){
  const t=talk.current;
  if(live&&t?.isLive()){
   if(!callTapMode.current)t.end();
   else if(t.isTalking())t.talkEnd();else t.talkStart();
   return;
  }
  if(needOwner&&passkeySupported()){void verifyOwner();return;}
  if(result&&nextItem)void round.current.run('next_verse'); // moves on at once; the call picks it up
  connect();
 }
 const flame=useRef(null);
 const tapRef=useRef(tap);tapRef.current=tap;

 useEffect(()=>{
  newRound(items);
  const give=borrowFlame(()=>tapRef.current());
  flame.current=give;
  if(autostart)tapRef.current();
  return ()=>{give.release();const t=talk.current;talk.current=null;t?.close();};
 },[]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>{flame.current?.set({phase,live});},[phase,live]);

 const review=Boolean(ladder?.review);
 const steps=review&&ladder?.stage==='test'?[]:STEPS.filter(([id])=>id!=='build'||(ladder?.chunks||1)>1);
 const now=result?steps.length:steps.findIndex(([id])=>id===ladder?.stage);
 const art=result?verseArt(item.reference):settingArt(item.reference);
 const start=result&&nextItem?`Next verse: ${nextItem.reference}`:result?null:note||phase==='ended'?'Start again':'Start';
 const button=!live?start:callTapMode.current?(state==='talking'?'Listening… tap when done':state==='connecting'?'Connecting…':'Tap and say it'):null;

 return <section className="ml ml-guided atelier hands-free" aria-label={`Hands-free practice, ${item.reference}`}>
  <div className={'atelier-top'+(art?'':' compact-ref')}>
   {art&&<img src={art.src} alt={art.alt} style={{objectPosition:art.focal}}/>}
   <div className="atelier-caption"><span>{review?'Review':'Hands-free'} · KJV</span><h2>{item.reference}</h2></div>
  </div>
  <div className="rehearsal-stage">
   <div className="rehearsal-head">
    <button type="button" onClick={()=>onExit(item)}><span aria-hidden="true">‹</span> Back</button>
    <h3>{list.length>1?`Verse ${at+1} of ${list.length}`:'Hands-free'}</h3>
   </div>
   {steps.length>0&&<ol className="path-steps" aria-label="Hands-free steps">{steps.map(([id,label],i)=>
    <li key={id} className={i<now?'is-done':i===now?'is-now':''} aria-current={i===now?'step':undefined}><span aria-hidden="true"/><em>{label}</em></li>)}</ol>}
   <div aria-live="polite">
    {result?<blockquote className="ml-verse">{item.kjvText}</blockquote>
     :ladder?.stage==='build'?<><p className="ml-verse">{ladder.phrase}</p><p className="ml-count">Part {ladder.chunk+1} of {ladder.chunks}</p></>
     :ladder?.stage==='fade'?<p className="ml-verse hands-free-fade">{ladder.screen}</p>
     :ladder?.stage==='test'?<p className="ml-verse ml-hidden">Say {item.reference} from memory.</p>
     :<p className="ml-verse ml-hidden">Listen first. Nothing to read.</p>}
   </div>
  </div>
  <div className="ml-coach">
   <span className="ml-coach-who">Jeremiah</span>
   <p role="status">{result==='memorized'?(review?'Still there, word for word.':'Learned today. I’ll bring it back tomorrow.')
    :result?'You got there with help. I’ll bring it back so you can say it on your own.'
    :live?(callTapMode.current&&state==='listening'?'Your turn. Tap the button and say it.':LINE[state]):LINE.idle}</p>
   {note&&!live&&<p className="ml-note" role="alert">{note}</p>}
  </div>
  <div className="ml-actions">
   {needOwner?passkeySupported()?<button type="button" className="ml-go" disabled={busy} onClick={verifyOwner}>Confirm it’s you (passkey)</button>
     :<p className="ml-note">This browser can’t use passkeys. Use Safari or a current Chrome.</p>
    :button&&<button type="button" className="ml-go" disabled={state==='connecting'} aria-pressed={callTapMode.current&&live?state==='talking':undefined} onClick={tap}>{button}</button>}
   {live&&<button type="button" className="ml-quiet" onClick={()=>talk.current?.end()}>Stop</button>}
   {!live&&result&&<button type="button" className="ml-quiet" onClick={()=>onExit(item)}>Back to Practice</button>}
   {!live&&<label className="hands-free-switch"><input type="checkbox" checked={tapMode} onChange={e=>{setTapMode(e.target.checked);setTapToTalk(local(),e.target.checked);}}/> Noisy room? Listen only when I tap.</label>}
  </div>
 </section>;
}
