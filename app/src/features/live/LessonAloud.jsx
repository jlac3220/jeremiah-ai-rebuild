import {useEffect,useRef,useState} from 'react';
import {verseArt} from '../../data/curriculum/dailyDiscovery.js';
import {CHAPTERS,CONTENT,createLessonGuide,goOnFrom,isDone,restingAfter,STOPS,stopFor} from '../../core/classroom/spokenLesson.js';
import {getLearningDashboard} from '../../core/classroom/learningDashboard.js';
import {getStandardProgress,saveLearningState} from '../../core/classroom/learningEngine.js';
import {restartTeaching} from '../../core/classroom/teacherLedEngine.js';
import {enterLesson} from '../classroom/ClassroomEntrance.jsx';
import {buildTalk,keepTalk} from '../../core/classroom/lessonTalks.js';
import {lessonTitle} from '../../core/classroom/courseGuide.js';
import {versesSaid} from '../../core/classroom/versesSaid.js';
import {tidyLines} from '../ask-jeremiah/conversation.js';
import {creditRecitation,knownVerses} from '../../core/practice/lessonLink.js';
import LessonStudy from './LessonStudy.jsx';
import LessonTalks from './LessonTalks.jsx';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {createOwnerPasskeyClient,passkeyProblem,passkeySupported} from './ownerPasskeyClient.js';
import {goToResult,openAppPlace,parseGoTo} from './liveNavigation.js';
import {flameState,setTapToTalk,tapToTalkOn} from './liveFlameState.js';
import {borrowFlame,needLive,voiceBusy} from './liveVoiceStore.js';

// Lesson one with nothing to read or tap (owner, Dec 24 2026). It is the written lesson:
// same steps, questions, checker, pictures and progress (spokenLesson.js). Jeremiah
// leads; the person can answer, ask, or only listen. It looks like Ask: the lesson's
// picture behind him, and the flame that talks.
const local=()=>{try{return window.localStorage;}catch{return null;}};
// The lesson's own name, the one on the written page.
const NAME=lessonTitle({domainId:CONTENT.domainId});
const HELLO=`Hi! This is lesson one, ${NAME}. Stop me any time you have a question. Let’s open the Bible.`;
const BACK='Welcome back. Let’s pick up where you left off.';
const NUMBER=['','one','two','three','four','five'];
const OPENS=n=>`This is chapter ${NUMBER[n]}, ${CHAPTERS[n]}. Let’s open the Bible.`;
const AFTER_CONFIRM_MS=2600;
const LISTENED_MS=700,SMALL_MS=15000,LESSON_MS=30000; // quiet before he goes on: nothing asked, his own question, the lesson's
const ALONE=10;                                        // times he went on with no word from them: the room may be empty
// He asked them something, even if he added a word after it.
const askedIn=text=>text.slice(-140).includes('?');
// Where the person or the thing to look at is, left to right: a phone sees a tall slice.
const LOOK={'og1-moses-shema':'13%','og1-jesus-scribe':'34%','og1-isaiah-declaration':'66%','og1-paul-writing':'64%','ask-lamp':'78%','creation':'72%','scrolls':'46%','garden':'68%'};
const look=src=>LOOK[/([^/]+)\.\w+$/.exec(src)?.[1]]||'50%';
const LINE={connecting:'Connecting…',speaking:'Jeremiah is teaching',thinking:'Jeremiah is teaching',talking:'Listening…',listening:'Your turn',error:'Tap to try again'};
const entry=()=>getLearningDashboard().standards.find(s=>s.content.standardId===CONTENT.standardId);

async function gradeAnswer(moveId,answer,state){
 const r=await fetch('/api/jeremiah/live-voice?action=talk-grade',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({moveId,text:answer.text,state:{completedMoveIds:state.completedMoveIds,evidenceIds:state.evidenceIds,misconceptions:state.misconceptions}})});
 return r.ok?(await r.json()).decision:null;
}

export default function LessonAloud({createTalk=createRealtimeTalk}){
 const [state,setState]=useState(()=>entry().state);
 const [phase,setPhase]=useState('idle');const [note,setNote]=useState('');
 const [needOwner,setNeedOwner]=useState(false);const [busy,setBusy]=useState(false);
 const [theirs,setTheirs]=useState(false); // it is their turn: he asked
 const [tapMode,setTapMode]=useState(()=>tapToTalkOn(local()));
 const saved=useRef(state),talk=useRef(null),guide=useRef(null),callTapMode=useRef(tapMode),quiet=useRef(null),alone=useRef(0),begun=useRef(false),lines=useRef([]),mark=useRef(0),markAt=useRef(0),asks=useRef({asked:0,said:0});
 const keep=s=>{saved.current=s;saveLearningState(s);setState(s);};
 const last=()=>lines.current.at(-1)||{};
 // What he has said on this call, and how many questions were in it. Asking for a verse
 // from memory is often not a question ("say it for me"), so there any words count.
 const his=()=>{const t=lines.current.filter(l=>l.who==='jeremiah').map(l=>l.text).join('');return {asked:t.split('?').length-1,said:t.length};};
 // The page follows the verse he is reading, when a part has more than one.
 const [reading,setReading]=useState('');
 const follow=()=>{
  const s=guide.current.now(),refs=s.scripture.map(v=>v.reference);if(s.check||refs.length<2||guide.current.resting()||markAt.current!==s.at)return;
  const all=lines.current.filter(l=>l.who==='jeremiah').map(l=>l.text).join('').slice(asks.current.said),ref=versesSaid(all,refs).filter(v=>refs.includes(v.ref)).at(-1)?.ref;
  if(!ref)return;setReading(ref);
  const m=marks.current.findLast(x=>x.verses);if(m?.shown&&!m.shown.split('; ').includes(ref))m.shown+='; '+ref;
 };
 // The words, kept as they come so a dropped call loses nothing.
 const talkId=useRef(null),marks=useRef([]),savedAt=useRef(0);
 const keepWords=(force=false)=>{
  const now=Date.now();if(!talkId.current||(!force&&now-savedAt.current<4000))return;
  savedAt.current=now;keepTalk(local(),buildTalk({...talkId.current,now,lines:lines.current,marks:marks.current,tidy:tidyLines}));
 };
 if(!guide.current)guide.current=createLessonGuide({
  getState:()=>saved.current,setState:keep,knows:r=>knownVerses(local())(r),grade:gradeAnswer,asked:()=>{const now=his();return now.asked>asks.current.asked||(guide.current.now().move.interaction?.type==='scripture_recall'&&now.said>asks.current.said+20);},
  // Everything they have said since he put the question to them.
  said:async()=>{await talk.current?.learnerText?.();const t=lines.current.slice(mark.current).filter(l=>l.who==='you').map(l=>l.text.trim()).join(' ');mark.current=lines.current.length;return t;},
 });

 // He finished and nobody spoke: they are listening, so he goes on. After a good while
 // with no word at all the call ends, so an empty room does not cost money.
 function whenQuiet(t){
  clearTimeout(quiet.current);
  const {who,text=''}=last();
  if(who!=='jeremiah')return;
  // Between chapters: once he has closed it, wait for their choice, then hang up. Never on into the next.
  if(guide.current.resting()&&begun.current&&his().said>asks.current.said+40){
   quiet.current=setTimeout(()=>{if(talk.current===t&&t.isLive()&&!t.isTalking())t.end();},askedIn(text)?25000:5000);return;
  }
  const wait=!begun.current?1500:!askedIn(text)?LISTENED_MS:guide.current.now().check?LESSON_MS:SMALL_MS;
  quiet.current=setTimeout(()=>{
   if(talk.current!==t||!t.isLive()||t.isTalking())return;
   if(guide.current.isDone()&&begun.current&&/\S/.test(text)&&doneSaid.current){t.end();return;}
   if(begun.current&&++alone.current>=ALONE){setNote('I paused, since it got quiet.');t.end();return;}
   begun.current=true;t.goOn();
  },wait);
 }
 const doneSaid=useRef(false); // he has been given the closing
 function connect(){
  if(voiceBusy()){setNote('A sermon is recording, so Jeremiah can’t listen here. Finish the recording first.');return;}
  setNeedOwner(false);setNote('');talk.current?.close();clearTimeout(quiet.current);
  if(isDone(saved.current))keep(restartTeaching(CONTENT,saved.current));
  const after=restingAfter(saved.current);if(after)keep(goOnFrom(saved.current));
  const fresh=stopFor(saved.current).at===1;
  callTapMode.current=tapMode;alone.current=0;begun.current=false;doneSaid.current=false;keepWords(true);lines.current=[];mark.current=0;markAt.current=0;asks.current={asked:0,said:0};marks.current=[];talkId.current={id:Date.now().toString(36),began:Date.now()};
  const t=createTalk({
   mode:'lesson',speakFirst:true,opening:fresh?HELLO:after?OPENS(after+1):BACK,tapToTalk:tapMode,idleEndMs:120000,checkLines:false,silenceMs:2600,startedStatus:'',
   localTools:{names:['lesson_step','check_answer','go_to'],run:async(name,args)=>{
    if(name!=='go_to'){
     const asked=guide.current.now().move;
     begun.current=true;const out=await guide.current.run(name,args),rest=guide.current.resting(),at=rest?'end of '+rest:guide.current.now().at;
     // Their answer starts when a stop first comes up, never again when he looks at it twice.
     if(markAt.current!==at){
      markAt.current=at;mark.current=lines.current.length;asks.current=his();const s=guide.current.now();
      marks.current.push({at:mark.current,title:guide.current.isDone()?'The end':rest?`End of chapter ${rest}, ${CHAPTERS[rest]}`:`${CHAPTERS[s.chapter]}: ${s.move.title}`,question:Boolean(s.check)&&!rest,verses:s.scripture.map(v=>v.reference),
       // What the page shows: a verse while he teaches, the question when he asks one.
       ...(s.check||rest||guide.current.isDone()?{}:{shown:s.scripture[0].reference})});
     }
     if(name==='check_answer'){try{const f=JSON.parse(out);creditRecitation(local(),asked,f,{helped:f.had_help});if(f.verdict)marks.current.push({at:lines.current.length,found:{verdict:f.verdict,...(f.had_help?{coached:true}:{}),note:f.teacher_note+(f.could_not_check?` (${f.could_not_check})`:'')}});}catch{/* only for the record */}}
     if(guide.current.isDone())doneSaid.current=true;
     return out;
    }
    const go=parseGoTo(args);if(go)setTimeout(()=>openAppPlace(go),AFTER_CONFIRM_MS);
    return JSON.stringify(goToResult(go));
   }},
   onLines:l=>{if(talk.current!==t)return;const before=lines.current.length;lines.current=l;follow();keepWords();const x=l.at(-1);if(x?.who==='you'&&x.text.trim()&&(l.length!==before||x.text.trim().length>2)){alone.current=0;guide.current.heard();}},
   onPhase:p=>{
    if(talk.current!==t)return;
    setPhase(p);clearTimeout(quiet.current);
    setTheirs(p==='listening'&&begun.current&&last().who==='jeremiah'&&askedIn(last().text||''));
    if(p==='listening')whenQuiet(t);
    // They spoke and he let it pass (an "mm-hmm", a cough): do not leave them in silence.
    if(p==='user-speaking'&&begun.current)quiet.current=setTimeout(()=>{if(talk.current===t&&t.isLive()&&!t.isTalking())t.goOn();},12000);
   },
   onStatus:s=>{if(talk.current===t&&/^(Problem|Tap the flame if|Ended after|Time limit|Today|This month)/.test(s))setNote(s);},
   onEnded:msg=>{
    if(talk.current!==t)return;
    keepWords(true);
    if(msg==='owner-only'){setNeedOwner(true);setNote('Spoken lessons are only for the owner right now. Confirm it’s you first.');}
    else if(msg&&msg!=='Conversation ended.')setNote(msg);
   },
  });
  talk.current=t;void t.start();
 }
 async function verifyOwner(){
  setBusy(true);
  try{await createOwnerPasskeyClient().verify();setNeedOwner(false);connect();}catch(e){setNote(passkeyProblem(e));}finally{setBusy(false);}
 }
 const live=!['idle','ended','error'].includes(phase),spoke=flameState(phase,live);
 // Between parts he is still teaching, so nothing should look like a turn they missed.
 const view=spoke==='listening'&&!theirs?'speaking':spoke;
 function tap(){
  const t=talk.current;
  if(live&&t?.isLive()){if(!callTapMode.current)t.end();else if(t.isTalking())t.talkEnd();else t.talkStart();return;}
  if(needOwner&&passkeySupported()){void verifyOwner();return;}
  needLive({label:done?'Go through it again':'Start the lesson',run:connect});
 }
 function readIt(){talk.current?.close();enterLesson(entry(),route=>{window.location.hash=route;});}
 const tapRef=useRef(tap);tapRef.current=tap;const flame=useRef(null);
 useEffect(()=>{
  const give=borrowFlame(()=>tapRef.current());flame.current=give;
  return ()=>{give.release();clearTimeout(quiet.current);keepWords(true);const t=talk.current;talk.current=null;t?.close();};
 },[]);
 useEffect(()=>{flame.current?.set({phase:phase==='listening'&&!theirs?'speaking':phase,live});},[phase,live,theirs]);

 const done=isDone(state),stop=stopFor(state),recall=stop.check&&stop.move.interaction?.type==='scripture_recall',percent=getStandardProgress(CONTENT,state);
 const rest=restingAfter(state);
 const verse=stop.scripture.find(v=>v.reference===reading)||stop.scripture[0],art=verseArt(rest?STOPS.findLast(s=>s.chapter===rest).scene:stop.scene);
 const label=live?(callTapMode.current&&view==='listening'?'Tap to answer':LINE[view]):busy?'One moment…':done?'Go through it again':rest?`Go on to chapter ${rest+1}`:stop.at>1?'Keep going':'Start the lesson';
 return <main className="aloud" aria-label="Lesson one with Jeremiah">
  {art&&<img key={art.src} className="aloud-scene" src={art.src} alt="" style={{objectPosition:look(art.src)+' 0%'}}/>}
  <header className="aloud-top">
   <div>{percent}% complete</div>
   <progress max="100" value={percent} aria-label="Lesson progress"/>
   {(done||stop.chapter>0)&&<div className="aloud-name">{NAME}</div>}
   <p>{!done&&stop.chapter?rest?`Chapter ${rest} finished`:`Chapter ${stop.chapter} of ${CHAPTERS.length-1}`:'Lesson 1'}</p>
   <h1>{done?'You finished it':stop.chapter?CHAPTERS[rest||stop.chapter]:NAME}</h1>
  </header>
  <section className="aloud-words" aria-live="polite">
   {done?<p>{CONTENT.completionSummary}</p>
    :rest?<><p>{CONTENT.takeaways[rest-1]}</p><p className="aloud-left">{live?'Next':'Your place is kept. Next'}: {CHAPTERS[rest+1]}</p></>:recall?<p>Say {stop.move.interaction.reference} from memory.</p>
    :stop.check?<p className="is-question">{stop.move.title}</p>
    :<blockquote>{verse.kjv}<cite>{verse.reference}</cite></blockquote>}
  </section>
  {needOwner&&!passkeySupported()?<p className="aloud-note">This browser can’t use passkeys. Use Safari or a current Chrome.</p>
   :<button type="button" className={'aloud-flame is-'+(live?view:'idle')} onClick={tap} disabled={view==='connecting'||busy} aria-label={live&&!callTapMode.current?`${label}. Tap to pause`:needOwner?'Confirm it’s you':label}>
    <img src="/brand/ask-glass.webp" alt=""/>
    <strong aria-live="polite">{needOwner?'Confirm it’s you':label}</strong>
    <span aria-hidden="true" className={'ember-sound '+(live?view:'')}>{Array.from({length:17},(_,i)=><i key={i} style={{animationDelay:(i%5)*-.22+'s'}}/>)}</span>
   </button>}
  <footer className="aloud-foot">
   {note&&!live&&<p className="aloud-note" role="alert">{note}</p>}
   {live&&rest?<div><button type="button" onClick={()=>{clearTimeout(quiet.current);guide.current.goOn();talk.current?.goOn();}}>Next chapter</button><button type="button" onClick={()=>talk.current?.end()}>Stop here</button></div>
    :live?<button type="button" onClick={()=>talk.current?.end()}>Pause</button>:<div><LessonStudy state={state}/><button type="button" onClick={readIt}>{done||rest?'Read it':'Read it instead'}</button><LessonTalks key={phase}/></div>}
   {!live&&!rest&&!done&&<label><input type="checkbox" checked={tapMode} onChange={e=>{setTapMode(e.target.checked);setTapToTalk(local(),e.target.checked);}}/> Noisy room? Listen only when I tap</label>}
  </footer>
 </main>;
}
