import {useEffect,useRef,useState} from 'react';
import {verseArt} from '../../data/curriculum/dailyDiscovery.js';
import {CHAPTERS,PARTS,createLessonGuide,firstOf,readPlace,savePlace} from '../../core/classroom/spokenLesson.js';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {createOwnerPasskeyClient,passkeyProblem,passkeySupported} from './ownerPasskeyClient.js';
import {goToResult,openAppPlace,parseGoTo} from './liveNavigation.js';
import {flameState,setTapToTalk,tapToTalkOn} from './liveFlameState.js';
import {borrowFlame,voiceBusy} from './liveVoiceStore.js';

// Lesson one with nothing to read or tap (owner, Dec 24 2026: "entirely voice driven").
// Jeremiah leads; the person can answer, ask, or only listen. The lesson and his place
// in it come from spokenLesson.js, on this device. The screen shows the verse he is on
// for anyone who wants to look, and is never needed.
const local=()=>{try{return window.localStorage;}catch{return null;}};
const HELLO='Hi! This is lesson one, One God. Stop me any time you have a question. Let’s open the Bible.';
const BACK='Welcome back. Let’s pick up where we left off.';
const AFTER_CONFIRM_MS=2600;
const LISTENED_MS=700,ASKED_MS=15000; // quiet before he goes on by himself
// He asked them something, even if he added a word after it.
const askedIn=text=>text.slice(-140).includes('?');
const ALONE=6;                         // parts with no word from them: the room may be empty
const LINE={idle:'He’ll teach it out loud. Answer him, ask him anything, or just listen.',connecting:'Connecting to Jeremiah…',speaking:'Jeremiah is teaching. Just listen, or stop him any time.',listening:'He asked you something. Answer him, or stay quiet and he’ll go on.',talking:'Listening…',thinking:'Jeremiah is teaching. Just listen, or stop him any time.',error:''};

export default function LessonAloud({createTalk=createRealtimeTalk}){
 const [place,setPlace]=useState(()=>readPlace(local()));
 const [phase,setPhase]=useState('idle');const [note,setNote]=useState('');
 const [needOwner,setNeedOwner]=useState(false);const [busy,setBusy]=useState(false);
 const [theirs,setTheirs]=useState(false); // it is their turn: he asked
 const [tapMode,setTapMode]=useState(()=>tapToTalkOn(local()));
 const talk=useRef(null),guide=useRef(null),callTapMode=useRef(tapMode),quiet=useRef(null),alone=useRef(0),begun=useRef(false),last=useRef({}),started=useRef(place.at>1);
 const move=p=>{savePlace(local(),p);setPlace(p);};
 const guideAt=at=>{guide.current=createLessonGuide({at,onPlace:move});};
 if(!guide.current)guideAt(place.at);

 // He finished and nobody spoke: they are listening, so he goes on. After several parts
 // with no word at all the call ends, so an empty room does not cost money.
 function whenQuiet(t){
  clearTimeout(quiet.current);
  const {who,text=''}=last.current;
  if(who!=='jeremiah')return;
  const wait=!begun.current?1500:askedIn(text)?ASKED_MS:LISTENED_MS;
  quiet.current=setTimeout(()=>{
   if(talk.current!==t||!t.isLive()||t.isTalking())return;
   if(guide.current.finished()){t.end();return;}
   if(begun.current&&++alone.current>=ALONE){setNote('I paused, since it got quiet.');t.end();return;}
   begun.current=true;t.goOn();
  },wait);
 }
 function connect(){
  if(voiceBusy()){setNote('A sermon is recording, so Jeremiah can’t listen here. Finish the recording first.');return;}
  setNeedOwner(false);setNote('');talk.current?.close();clearTimeout(quiet.current);
  if(place.done){move({at:1,done:false});guideAt(1);started.current=false;}
  callTapMode.current=tapMode;alone.current=0;begun.current=false;last.current={};
  const t=createTalk({
   mode:'lesson',speakFirst:true,opening:started.current?BACK:HELLO,tapToTalk:tapMode,idleEndMs:120000,checkLines:false,silenceMs:2200,startedStatus:'',
   localTools:{names:['lesson_step','go_to'],run:async(name,args)=>{
    if(name==='lesson_step'){begun.current=true;return guide.current.run(name,args);}
    const go=parseGoTo(args);if(go)setTimeout(()=>openAppPlace(go),AFTER_CONFIRM_MS);
    return JSON.stringify(goToResult(go));
   }},
   onLines:l=>{const x=l.at(-1);if(!x||talk.current!==t)return;if(x.who==='you'&&x.text.trim())alone.current=0;last.current={who:x.who,text:x.text.trim()};},
   onPhase:p=>{if(talk.current!==t)return;setPhase(p);clearTimeout(quiet.current);setTheirs(p==='listening'&&begun.current&&last.current.who==='jeremiah'&&askedIn(last.current.text||''));if(p==='listening')whenQuiet(t);
    // They spoke and he let it pass (an "mm-hmm", a cough): do not leave them in silence.
    if(p==='user-speaking'&&begun.current)quiet.current=setTimeout(()=>{if(talk.current===t&&t.isLive()&&!t.isTalking())t.goOn();},12000);
   },
   onStatus:s=>{if(talk.current===t&&/^(Problem|Tap the flame if|Ended after|Time limit|Today|This month)/.test(s))setNote(s);},
   onEnded:msg=>{
    if(talk.current!==t)return;
    if(msg==='owner-only'){setNeedOwner(true);setNote('Spoken lessons are only for the owner right now. Confirm it’s you first.');}
    else if(msg&&msg!=='Conversation ended.')setNote(msg);
   },
  });
  talk.current=t;started.current=true;void t.start();
 }
 async function verifyOwner(){
  setBusy(true);
  try{await createOwnerPasskeyClient().verify();setNeedOwner(false);connect();}catch(e){setNote(passkeyProblem(e));}finally{setBusy(false);}
 }
 const live=!['idle','ended','error'].includes(phase),spoke=flameState(phase,live);
 // Between parts he is still teaching, so nothing should look like a turn they missed.
 const state=spoke==='listening'&&!theirs?'speaking':spoke;
 function tap(){
  const t=talk.current;
  if(live&&t?.isLive()){if(!callTapMode.current)t.end();else if(t.isTalking())t.talkEnd();else t.talkStart();return;}
  if(needOwner&&passkeySupported()){void verifyOwner();return;}
  connect();
 }
 function jump(chapter){guide.current.jump(firstOf(chapter));started.current=chapter>0;}
 const tapRef=useRef(tap);tapRef.current=tap;const flame=useRef(null);
 useEffect(()=>{
  const give=borrowFlame(()=>tapRef.current());flame.current=give;
  return ()=>{give.release();clearTimeout(quiet.current);const t=talk.current;talk.current=null;t?.close();};
 },[]);
 useEffect(()=>{flame.current?.set({phase:phase==='listening'&&!theirs?'speaking':phase,live});},[phase,live,theirs]);

 const part=PARTS[place.at-1],verse=part.scripture[0],art=verseArt(verse.reference);
 return <main className="pwj atelier-page lesson-aloud"><section className="ml ml-guided atelier hands-free" aria-label="Lesson one with Jeremiah">
  <div className={'atelier-top'+(art?'':' compact-ref')}>
   {art&&<img src={art.src} alt={art.alt} style={{objectPosition:art.focal}}/>}
   <div className="atelier-caption"><span>Lesson one · One God</span><h1>{place.done?'You finished it':CHAPTERS[part.chapter]}</h1></div>
  </div>
  <div className="rehearsal-stage">
   <div className="rehearsal-head"><button type="button" onClick={()=>{window.location.hash='classroom';}}><span aria-hidden="true">‹</span> Lessons</button><h3>{place.done?'Done':part.chapter?`Chapter ${part.chapter} of ${CHAPTERS.length-1}`:'Welcome'}</h3></div>
   <ol className="path-steps lesson-chapters" aria-label="Chapters">{CHAPTERS.slice(1).map((c,i)=>{const n=i+1;return <li key={c} className={place.done||n<part.chapter?'is-done':n===part.chapter?'is-now':''} aria-current={n===part.chapter&&!place.done?'step':undefined}>
    <span aria-hidden="true"/><button type="button" disabled={live} onClick={()=>jump(n)} aria-label={`Chapter ${n}, ${c}`}>{n}</button></li>;})}</ol>
   <blockquote className="ml-verse">{verse.kjv}<cite>{verse.reference}</cite></blockquote>
  </div>
  <div className="ml-coach"><span className="ml-coach-who">Jeremiah</span>
   <p role="status">{live?(callTapMode.current&&state==='listening'?'He asked you something. Tap the button to answer, or he’ll go on.':LINE[state]):place.done?'You can go through it again, or pick a chapter.':place.at>1?'Your place is saved.':LINE.idle}</p>
   {note&&!live&&<p className="ml-note" role="alert">{note}</p>}</div>
  <div className="ml-actions">
   {needOwner?passkeySupported()?<button type="button" className="ml-go" disabled={busy} onClick={verifyOwner}>Confirm it’s you (passkey)</button>:<p className="ml-note">This browser can’t use passkeys. Use Safari or a current Chrome.</p>
    :!live?<button type="button" className="ml-go" onClick={tap}>{place.done?'Start again':place.at>1?'Keep going':'Start the lesson'}</button>
    :callTapMode.current?<button type="button" className="ml-go" disabled={state==='connecting'} aria-pressed={state==='talking'} onClick={tap}>{state==='talking'?'Listening… tap when done':state==='connecting'?'Connecting…':'Tap to talk'}</button>:null}
   {live&&<button type="button" className="ml-quiet" onClick={()=>talk.current?.end()}>Pause</button>}
   {!live&&place.at>1&&!place.done&&<button type="button" className="ml-quiet" onClick={()=>jump(0)}>Start from the beginning</button>}
   {!live&&<label className="hands-free-switch"><input type="checkbox" checked={tapMode} onChange={e=>{setTapMode(e.target.checked);setTapToTalk(local(),e.target.checked);}}/> Noisy room? Listen only when I tap.</label>}
  </div>
 </section></main>;
}
