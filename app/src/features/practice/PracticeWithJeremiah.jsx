import {learnerStorage} from '../../account/learnerStorage.js';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import './PracticeWithJeremiah.css';
import './PracticeLanding.css';
import './PracticeMemory.css';
import {OG1_PRACTICE_ITEMS,OG1_PRACTICE_LINES} from '../../core/practice/og1Practice.js';
import {createPracticeController} from '../../core/practice/practiceController.js';
import {loadWeak,noteRecall,saveWeak,weakSpots} from '../../core/practice/weakSpots.js';
import WeakSpots from './WeakSpots.jsx';
import WhereIsIt from './WhereIsIt.jsx';
import {loadWhere,saveWhere} from '../../core/practice/whereIsIt.js';
import {summarizeSession} from '../../core/practice/recallSession.js';
import {applyOutcome,clearProgress,loadProgress,saveProgress,selectRound} from '../../core/practice/spacedRepetition.js';
import {createClipCache,loadPracticeClipUrls} from '../../core/practice/practiceClips.js';
import {FIXED_LINES,hintFullLine,promptLine} from '../../core/practice/practiceLines.js';
import {learnedEntries,loadLedger,MASTERY_RULE,passageKey,recordEvidence,sampleQuizRound,saveLedger} from '../../core/practice/masteryEvidence.js';
import {focusCopy,lessonOutcome,loadLessonStore,pickFocus,rememberLesson,saveLessonStore} from '../../core/practice/memoryLesson.js';
import {settingArt,verseArt} from '../../data/curriculum/dailyDiscovery.js';
import VersePath from './VersePath.jsx';
import MyVerses from './MyVerses.jsx';
import MainVerses,{MainStar} from './MainVerses.jsx';
import useMainVerses from './useMainVerses.js';
import {voiceFlameOn} from '../live/liveVoiceStore.js';
import {useLiveMode} from '../live/useLiveMode.js';
import {saveLearningState} from '../../core/classroom/learningEngine.js';
import {getLearningDashboard} from '../../core/classroom/learningDashboard.js';
import {lessonRecall,missedQuestions} from '../../core/practice/lessonLink.js';
import LessonVerses from './LessonVerses.jsx';
import {mainReference,mainRows,openMain} from '../../core/practice/mainVerses.js';
import HandsFree from './HandsFree.jsx';
import {importLiveVerses} from '../../core/practice/importLiveVerses.js';
import {setFlameVerse} from '../live/liveVoiceStore.js';
import {dueCount,myVerses} from '../../core/practice/myVerses.js';
import MemoryLesson from './MemoryLesson.jsx';
import PassagePicker from './PassagePicker.jsx';
import StandardsPicker from './StandardsPicker.jsx';
import {buildPassageItem,loadKjvChapter,MAX_PASSAGE_VERSES} from '../../core/practice/passageSource.js';
import {PRACTICE_GO_EVENT,takePendingGo} from '../live/liveNavigation.js';
import {STANDARD_TOPICS,TODAY_POOL,todaysVerse,topicOfItem,verifiedItemFor} from '../../core/practice/standardsPractice.js';
const standardTitleOf=id=>{for(const f of STANDARD_TOPICS){const t=f.topics.find(x=>x.id===id);if(t)return t.title;}return '';};
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {recordPracticeDay} from '../../core/practice/practiceHome.js';
import {createCaptureListener,createServerTranscriber,createWebVoiceCapture,persistentMicWanted} from './persistentVoice.js';
import {createMicSession,micHelp,watchMicPermission} from './micSession.js';
import {micPlatform,micSetupCopy,needsMicSetup,readMicSetup,saveMicSetup} from './micSetup.js';
import {LiveTalkButton} from '../live/LiveTalkSheet.jsx';
import {noteActivity,takeResume,takeDiscovery} from '../../core/lastActivity.js';
import {bindMediaSession,createAshSpeaker,createUtteranceListener,holdPracticeAudioSession,practiceSpeechMode,practiceFlags,primeAudio,requestWakeLock} from './practiceVoice.js';
import PageTip from '../../shared/layout/PageTip.jsx';

// Pause between the end of a clip and opening the microphone on its own.
const LISTEN_GAP_MS=300;
const DIAG_LINES=60;
// Lesson lines may ask the narration server for a clip; any other line (a
// learner-chosen passage) is shown on screen only. See createAshSpeaker.
const LESSON_LINES=new Set(OG1_PRACTICE_LINES);


// Practice with Jeremiah (prototype, behind VITE_PRACTICE_WITH_JEREMIAH).
// Practice only: it never writes lesson progress or assessment records.
// Restricted by design for children: no free chat, no AI replies, no links
// out, no accounts, nothing recorded or uploaded by the app.
const CONSENT_KEY='jeremiah.practice.consent.v1';
const storage=()=>{try{return learnerStorage();}catch{return null;}};
const readConsent=()=>{try{return JSON.parse(storage()?.getItem(CONSENT_KEY)||'null');}catch{return null;}};
// Separate, adult-only consent for the persistent-mic prototype, which sends
// each spoken answer to OpenAI for transcription.
const UPLOAD_CONSENT_KEY='jeremiah.practice.upload-consent.v1';
const readUploadConsent=()=>{try{return JSON.parse(storage()?.getItem(UPLOAD_CONSENT_KEY)||'null');}catch{return null;}};

const STATUS={
 ready:'Ready when you are.',speaking:'Jeremiah is speaking…',listening:'Your turn. Say the verse.',
 paused:'Paused.',stopped:'Practice stopped.',done:'Round complete.',finishing:'Jeremiah is speaking…',
};

// The visible voice check: every voice problem is shown in plain words with
// what to do next, instead of failing silently.
const SPEECH_MODE={
 'browser-service':'Speech to words: on (this browser’s speech service).',
 'on-device':'Speech to words: on (on this device).',
 persistent:'Speech to words: on (microphone stays open during practice; each answer is sent to OpenAI to be turned into text, and nobody stores the audio).',
 typing:'Speech to words: not available in this browser. Typing is used instead. Chrome or Safari support speaking.',
};
const LISTEN_ERROR={
 'not-allowed':'The microphone or speech recognition was not allowed. Allow the microphone for this site (browser address bar or Settings), then tap “Try voice again”.',
 'service-not-allowed':'This browser’s speech service is turned off. On iPhone or iPad, turn on Dictation (Settings › General › Keyboard), then tap “Try voice again”.',
 'audio-capture':'No microphone was found. Connect earbuds with a microphone or use the device’s microphone, then tap “Try voice again”.',
 'not-capturing':'The microphone started but heard no sound. If you were still thinking, that is fine: tap “Answer”, then speak.',
 network:'The speech service could not be reached. Check the internet connection, then tap “Try voice again”.',
 'language-not-supported':'This browser cannot recognise English (US) speech. Please type instead.',
 unsupported:'This browser cannot turn speech into words. Please type instead.',
 'transcribe-unavailable':'Turning your answer into words is not available right now. Please type instead.',
 'transcribe-limit':'The practice limit for voice answers was reached. Please type instead.',
 'no-audio':'No recording was made. Tap “Try voice again”, or type.',
};
const VOICE_STATUS={
 ok:'Jeremiah’s voice: playing.',
 blocked:'Jeremiah’s voice: the browser blocked sound. Check the silent switch and volume, then tap “Start practice” again.',
 unavailable:'Jeremiah’s voice: no clip was sent for this line, so it is shown on screen. On this test build the practice voice clips are not set up yet.',
 unsupported:'Jeremiah’s voice: this browser cannot play audio. Lines are shown on screen.',
};

function VoiceCheck({mode,voice,error,muted,tap,diag=[],session,flags}){
 const micText=error==='not-allowed'&&mode==='persistent'?'The microphone was not allowed, so Jeremiah will not ask again by himself. '+micHelp()+' Or type instead.':null;
 if(!mode)return null;
 const problem=Boolean(error)||['blocked','unavailable','unsupported'].includes(voice)||mode==='typing';
 // Collapsed by default: owner diagnostics stay one tap away, out of the learner's way.
 return <details className={'pwj-check'+(problem?' pwj-check-problem':'')} aria-label="Voice check">
  <summary className="pwj-check-title">Voice check{problem?' · needs attention':''}</summary>
  <ul>
   <li>{SPEECH_MODE[mode]||SPEECH_MODE.typing}</li>
   {error&&<li>{micText||(tap?'The browser would not start the microphone by itself. Tap “Answer” each time, then speak. If that fails too, allow the microphone for this site.':LISTEN_ERROR[error]||`Listening stopped (${error}). Tap “Try voice again”, or type.`)}</li>}
   <li>{muted?'Jeremiah’s voice: muted.':VOICE_STATUS[voice]||'Jeremiah’s voice: waiting for the first line.'}</li>
  </ul>
  {diag.length>0&&<details className="pwj-diag"><summary>Technical details (event names and timings only, no words)</summary>
   <pre>{['flags: '+(flags||'default'),'audio session: '+(session||'not available'),...diag].join('\n')}</pre>
  </details>}
 </details>;
}

function UploadConsentGate({onAccept}){
 const [adult,setAdult]=useState(false);
 const [agreed,setAgreed]=useState(false);
 return <section className="pwj-card" aria-labelledby="pwj-upload-title">
  <h2 id="pwj-upload-title">Voice answers on this test build</h2>
  <ul className="pwj-facts">
   <li>While you practice, the microphone stays open. You can pause or stop at any time, and leaving the page turns it off.</li>
   <li>Your spoken answers are sent to OpenAI to be turned into text. We don’t store the audio.</li>
   <li>The text is checked word for word against the KJV. Nothing is corrected toward the verse.</li>
   <li>This test is for adults only.</li>
  </ul>
  <label className="pwj-agree"><input type="checkbox" checked={adult} onChange={e=>setAdult(e.target.checked)}/> I am 18 or older and I am the one speaking.</label>
  <label className="pwj-agree"><input type="checkbox" checked={agreed} onChange={e=>setAgreed(e.target.checked)}/> I agree that my spoken answers are sent to OpenAI to be turned into text.</label>
  <button type="button" className="pwj-primary" disabled={!adult||!agreed} onClick={()=>onAccept({adult:true,at:new Date().toISOString()})}>Continue</button>
 </section>;
}

export default function PracticeWithJeremiah(){
 // Owner: no "Before you start" gate; Practice opens straight to the lesson.
 const [consent]=useState(()=>readConsent()||{role:'unspecified',at:null});
 const persistent=useMemo(()=>persistentMicWanted(),[]);
 const [uploadConsent,setUploadConsent]=useState(readUploadConsent);
 const micPermRef=useRef('unknown');
 const [micPerm,setMicPerm]=useState('unknown');
 // First-use microphone setup (micSetup.js): completion and voice/typing
 // preference only, never treated as browser permission.
 const [micSetup,setMicSetupState]=useState(()=>readMicSetup(storage()));
 const micSetupRef=useRef(micSetup);micSetupRef.current=micSetup;
 // The session waiting behind the setup card ({chosen,blindItems}), or {help:true}.
 const [setupFor,setSetupFor]=useState(null);
 const platform=useMemo(()=>micPlatform(),[]);
 const micRef=useRef(null);
 const [progress,setProgress]=useState(()=>loadProgress(storage()));
 const [ledger,setLedger]=useState(()=>loadLedger(storage()));
 // Blind Test: the round being tested (null for ordinary practice).
 const [blindRun,setBlindRun]=useState(null);
 const [view,setView]=useState(null);
 const [typed,setTyped]=useState('');
 const [speechMode,setSpeechMode]=useState(null);
 const [voiceStatus,setVoiceStatus]=useState(null);
 const [diag,setDiag]=useState([]);
 const [sessionType,setSessionType]=useState(null);
 const audioSessionRef=useRef(null);
 const controllerRef=useRef(null);
 const wakeRef=useRef(null);
 const clipsRef=useRef(null);
 const clipCacheRef=useRef(null);
 const [playback,setPlayback]=useState('idle'); // Ash clip: idle | preparing | speaking | text
 const playerRef=useRef(null);
 const clipUrlsRef=useRef(null); // resolved Map of static clips, once loaded
 const studyAbortRef=useRef(null);
 const typedRef=useRef(null);
 const [studyAudio,setStudyAudio]=useState('idle');
 const flags=useMemo(()=>practiceFlags(),[]);
 const t0Ref=useRef(0);
 const listenedRef=useRef(false);
 const round=useMemo(()=>selectRound(OG1_PRACTICE_ITEMS,progress,{limit:5}),[progress]);
 // 'home' | 'picker'. A chosen passage replaces the lesson round until changed.
 const [screen,setScreen]=useState('home');
 const [passage,setPassage]=useState(null);
 const [pickerState,setPickerState]=useState(null);
 const [stage,setStage]=useState(null); // 'thinking' while an answer is turned into words
 // Today's Verse: from the verified lesson pool, stable for the day.
 const today=useMemo(()=>todaysVerse(new Date()),[]);
 // The verse lesson (memoryLesson.js): {key,item,review,phrasesKnown} while open.
 // Home's "back to John 3:5 in Practice" opens that verse's lesson directly.
 const [lesson,setLesson]=useState(()=>{
  const k=takeResume();const e=k&&loadLessonStore(storage()).items[k];
  return e?.item?{key:k+':'+Date.now(),item:e.item,review:false,path:true,ordered:Boolean(e.ordered),phrasesKnown:e.phrasesKnown||0}:null;
 });
 const [lessonStore,setLessonStore]=useState(()=>loadLessonStore(storage()));
 const [clipMap,setClipMap]=useState(null);
 // The lesson verse list (owner, Dec 14 2026): the card works through the
 // OG.1 lesson's full KJV verses in lesson order, not a daily rotation.
 const suggestions=TODAY_POOL;
 const lessonKeys=useMemo(()=>new Set(TODAY_POOL.map(passageKey)),[]);
 // Anything due comes first, wherever the verse was chosen; after that the
 // card keeps to the lesson's verses. Other verses are in My verses.
 const due=dueCount(ledger);
 const focus=useMemo(()=>{
  const first=pickFocus({ledger,store:lessonStore,suggestions});
  return first?.status==='due'?first:pickFocus({ledger,store:lessonStore,suggestions,only:k=>lessonKeys.has(k)});
 },[ledger,lessonStore,suggestions,lessonKeys]);
 const main=useMainVerses();
 const openLesson=(item,{review=false,source=null,seen=false,fromMemory=false}={})=>{
  const store=loadLessonStore(storage());
  const key=passageKey(item);
  const prev=store.items[key];
  // The card names where a verse came from (owner, Dec 14 2026: "not
  // referencing the current lesson"): kept with the verse on this device.
  const keepSource=source||prev?.item?.source||null;
  const next={...store,current:key,items:{...store.items,[key]:{...(prev||{phrasesKnown:0}),item:{...(prev?.item||item),phrases:[...(item.phrases||[])],source:keepSource},updatedAt:Date.now()}}};
  saveLessonStore(storage(),next);setLessonStore(next);
  noteActivity({kind:'practice',label:item.reference,key});
  setScreen('home');setLesson({key:key+':'+Date.now(),item:{...item,source:keepSource},review,path:!review,seen,fromMemory,ordered:Boolean(prev?.ordered),phrasesKnown:review?0:prev?.phrasesKnown||0});
 };
 useEffect(()=>{
  const chosen=takeDiscovery('practice');
  if(chosen)openLesson(chosen);
 },[]);
 // Every Practice screen opens at the top.
 // Hands-free (HandsFree.jsx): {key,items,autostart} while Jeremiah coaches out loud.
 const [handsFree,setHandsFree]=useState(null);const liveMode=useLiveMode();
 const learnedBefore=item=>{const e=loadLedger(storage()).items[passageKey(item)];return Boolean(e&&(e.streak.length||e.masteredAt));};
 // A verse, then what naturally follows: the other reviews due, or the next lesson verses.
 const handsFreeQueue=item=>{
  const key=passageKey(item),rows=myVerses(ledger,lessonStore);
  const rest=rows.some(r=>r.key===key&&r.status==='due')?rows.filter(r=>r.status==='due').map(r=>r.item):suggestions.filter(i=>!learnedBefore(i));
  return [item,...rest.filter(i=>passageKey(i)!==key)].slice(0,5);
 };
 const openHandsFree=(items,{autostart=false}={})=>{setGoNote('');setScreen('home');setLesson(null);setHandsFree({key:Date.now(),items,autostart});};
 const handsFreeProgress=(item,st)=>{
  if(st.review)return;
  const built=st.stage==='fade'||st.stage==='test';
  const next=rememberLesson(loadLessonStore(storage()),item,{stage:built?'whole':'build',k:st.stage==='build'?st.chunk:0,n:st.chunks,ordered:built});
  saveLessonStore(storage(),next);setLessonStore(next);
 };

 // Asked for by voice ("let's practice Acts 2:38"): the verses it means.
 const [goNote,setGoNote]=useState('');
 const resolveGo=async go=>{
  if(go.target==='passage'){
   // The verse already on screen: open that one, then carry on to the next.
   const here=lesson?.item||focus?.item;
   if(here?.reference===go.reference)return {items:handsFreeQueue(here)};
   const p=go.passage;let item=verifiedItemFor(p),error='';
   if(!item){
    const ch=await loadKjvChapter(p.book,p.chapter).catch(()=>({error:'failed'}));
    const built=ch.error?ch:buildPassageItem({book:p.book,chapter:p.chapter,from:p.from,to:p.to,verses:ch.verses});
    item=built.item;error=built.error;
   }
   if(item)return {items:[{...item,source:{any:true}}]};
   return {note:['too-long','too-many'].includes(error)?`${go.reference} is too long to learn in one go. Choose up to ${MAX_PASSAGE_VERSES} verses.`:`${go.reference} could not be opened. Check your connection, or choose it under “Any verse”.`};
  }
  const rows=myVerses(loadLedger(storage()),loadLessonStore(storage()));
  if(go.target==='review'){const items=rows.filter(r=>r.status==='due').map(r=>r.item).slice(0,5);return items.length?{items}:{note:'Nothing is due for review right now.'};}
  if(go.target==='keep_learning'){const row=rows.find(r=>r.status==='learning');return row?{items:handsFreeQueue(row.item)}:{note:'No verse is in progress.'};}
  if(go.target==='lesson_verses'){const items=suggestions.filter(i=>!learnedBefore(i)).slice(0,5);return items.length?{items}:{note:'You have learned every lesson verse.'};}
  const item=todaysVerse();return item?{items:handsFreeQueue(item)}:{note:'Today’s verse is not available.'};
 };
 const voiceGoRef=useRef(null);
 voiceGoRef.current=async go=>{
  setGoNote('');setScreen('home');setLesson(null);setHandsFree(null);
  if(go.coached){
   const found=await resolveGo(go);
   if(!found.items)setGoNote(found.note);
   else if(voiceFlameOn())openHandsFree(found.items,{autostart:true});
   else openLesson(found.items[0],{review:go.target==='review'});
  }else if(go.target==='my_verses'||go.target==='learn_new')setTimeout(()=>document.getElementById(go.target==='my_verses'?'my-verses-title':'verse-chooser-title')?.scrollIntoView({block:'center'}),80);
 };
 useEffect(()=>{
  const read=()=>{let store=null;try{store=window.sessionStorage;}catch{/* private mode */}const go=takePendingGo(store);if(go?.hash==='practice')voiceGoRef.current(go);};
  read();window.addEventListener(PRACTICE_GO_EVENT,read);
  return ()=>window.removeEventListener(PRACTICE_GO_EVENT,read);
 },[]);
 useEffect(()=>{try{window.scrollTo(0,0);}catch{/* ignore */}},[screen,lesson,handsFree]);
 const onScreen=screen==='home'&&!handsFree&&!view?(lesson?.item||focus?.item)?.reference:null;
 useEffect(()=>{setFlameVerse(onScreen);return ()=>setFlameVerse(null);},[onScreen]);
 // Verses learned on the retired Live screen join My verses, once.
 useEffect(()=>{let on=true;importLiveVerses(storage()).then(next=>{if(on&&next)setLessonStore(next);}).catch(()=>{});return ()=>{on=false;};},[]);
 // A finished lesson counts like any practice: dated evidence for spacing and
 // mastery, the shared streak, and the OG.1 lesson schedule for lesson verses.
 // The words that slip, from every verse said with only the reference showing.
 const [weak,setWeak]=useState(()=>loadWeak(storage()));
 const keepWeak=w=>{saveWeak(storage(),w);setWeak(w);};
 const noteTested=(item,text,opts)=>keepWeak(noteRecall(loadWeak(storage()),item,text,opts));
 const [where,setWhere]=useState(()=>loadWhere(storage()));
 const [drill,setDrill]=useState(null); // the verse to stay on, or 'all'
 const finishLesson=st=>recordOutcome(lesson?.item,lessonOutcome(st));
 const recordOutcome=(item,outcome)=>{
  if(!outcome||!item)return;
  const ev=recordEvidence(loadLedger(storage()),item,outcome,{mode:'practice'});saveLedger(storage(),ev);setLedger(ev);
  recordPracticeDay(storage());
  if(OG1_PRACTICE_ITEMS.some(i=>i.id===item.id)){const next=applyOutcome(loadProgress(storage()),item.id,outcome);saveProgress(storage(),next);setProgress(next);}
 };

 const stopStudyAudio=()=>{studyAbortRef.current?.abort();studyAbortRef.current=null;};
 const releaseWake=()=>{try{wakeRef.current?.release();}catch{/* ignore */}wakeRef.current=null;};
 const releaseAudioSession=()=>{audioSessionRef.current?.release();audioSessionRef.current=null;};
 // See micSession.js: one stream per session, suspended (no audio) while not
 // listening, released on leaving; the browser is asked only from a voice tap.
 const mic=()=>micRef.current||=createMicSession({createCapture:()=>createWebVoiceCapture({onDiag:line=>addDiagRef.current(line)}),permissionState:()=>micPermRef.current,onDiag:line=>addDiagRef.current(line)});
 const releaseMic=()=>micRef.current?.release();
 const suspendMic=()=>micRef.current?.suspend();
 const holdAudioSession=()=>{if(practiceFlags().sessionOff)return;if(!audioSessionRef.current){audioSessionRef.current=holdPracticeAudioSession();setSessionType(audioSessionRef.current.type);}};
 // Every line carries @ms since Start, so clip and listening events share one timeline.
 const addDiag=useCallback(line=>{const at=Date.now()-t0Ref.current;setDiag(list=>[...list,`${line} @${at}`].slice(-DIAG_LINES));},[]);
 const addDiagRef=useRef(addDiag);

 // Opens (or re-enables) the persistent microphone. Call synchronously inside
 // a tap. retry: an explicit Start or "Try voice again" may re-ask after a denial.
 const openMic=useCallback((opts)=>{mic().acquire(opts);},[]);

 // One way in: every session starts with voice. Typing is a choice inside the
 // session (the keyboard toggle), or the fallback when voice cannot work here.
 // blindItems: a Blind Test round (scored, no aids). Otherwise chosen is one
 // passage, or null for the lesson review round.
 // opts.typing: start with the keyboard (setup choice); otherwise the saved preference.
 const start=useCallback(async(chosen=null,blindItems=null,opts={})=>{
  if(blindItems&&!blindItems.length)return; // nothing mastered: never fall back to another round
  const preferTyping=opts.typing??micSetupRef.current?.prefer==='typing';
  const blind=Boolean(blindItems?.length);
  // Must run synchronously in the tap, before any await: unlocks sound on phones.
  const player=primeAudio();
  playerRef.current=player;
  stopStudyAudio();
  const previous=controllerRef.current;controllerRef.current=null;previous?.stop();
  const usePersistent=persistent;
  setBlindRun(blind?blindItems:null);
  setVoiceStatus(null);setDiag([]);setStage(null);setTyped('');setScreen('home');t0Ref.current=Date.now();listenedRef.current=false;
  // The persistent path keeps the spike's exact setup: no audio-session hold.
  // Typing first: the microphone is not requested until the learner taps "Use voice".
  if(usePersistent){if(!preferTyping)openMic({retry:true});}else{releaseMic();if(!preferTyping)holdAudioSession();}
  // Static pre-generated clips, when present (no server or keys needed).
  clipsRef.current||=loadPracticeClipUrls(OG1_PRACTICE_LINES);
  const clipUrls=await clipsRef.current;
  clipUrlsRef.current=clipUrls;
  // Authored clips are fetched into memory ahead of time: the lines of each
  // turn as soon as it starts, so the next line is ready while one plays.
  clipCacheRef.current||=createClipCache();
  const cache=clipCacheRef.current;
  // While the learner answers, the likely replies (feedback, then the next
  // reference) load too. Only authored static clips; at most a handful.
  const likelyReplies=st=>{const next=st.items[st.index+1];return [FIXED_LINES.exact,FIXED_LINES.close,FIXED_LINES.notYet,FIXED_LINES.noSpeech,next?promptLine(next):FIXED_LINES.done];};
  const warmTurn=v=>{
   const st=v?.state,t=st?.turn;if(!t||st.muted)return;
   const lines=t.kind==='speak'?t.lines:t.kind==='listen'?likelyReplies(st):[];
   if(lines.length)void cache.warm(lines.map(l=>clipUrls.get(l)).filter(Boolean));
  };
  setPlayback('idle');
  // The welcome clip starts loading now, alongside the speech-mode and wake-lock checks.
  if(clipUrls.get(FIXED_LINES.welcome))void cache.load(clipUrls.get(FIXED_LINES.welcome));
  const mode=usePersistent?'persistent':await practiceSpeechMode();
  setSpeechMode(mode);
  let latest=loadProgress(storage());
  let evidence=loadLedger(storage());
  const byId=new Map((blind?blindItems:chosen?[chosen]:[]).map(i=>[i.id,i]));
  const controller=createPracticeController({
   items:blind?blindItems:chosen?[chosen]:selectRound(OG1_PRACTICE_ITEMS,latest,{limit:5}),
   blind,
   speak:createAshSpeaker({player,onStatus:setVoiceStatus,clipUrls,onDiag:addDiag,skipClip:()=>flags.noClip&&listenedRef.current,textOnly:line=>!LESSON_LINES.has(line),onPlayback:setPlayback,cache}),
   listen:usePersistent?createCaptureListener({
    // Delegates to the current capture, which Resume re-opens inside its tap.
    capture:{open:()=>micRef.current?.capture?micRef.current.capture.open():Promise.resolve({error:'not-capturing'}),recordTurn:o=>micRef.current?.capture?micRef.current.capture.recordTurn(o):Promise.resolve({error:'not-capturing'})},
    transcriber:createServerTranscriber(),onDiag:addDiag,onStage:setStage,
   }):(()=>{
    const listen=createUtteranceListener({mode,onDiag:addDiag,sessionType:()=>{try{return navigator.audioSession?.type||null;}catch{return null;}}});
    return opts=>listen(opts).then(heard=>{listenedRef.current=true;return heard;});
   })(),
   listenGapMs:LISTEN_GAP_MS,
   welcome:!blind,
   // A replaced session's last update (its STOP) must not reach the page: it
   // would release the microphone this new session just opened in the tap.
   onChange:v=>{if(controllerRef.current!==controller)return;warmTurn(v);setView(v);},
   // A chosen passage is practice only: it never changes the lesson schedule.
   // Every path records dated mastery evidence (separate store, see
   // masteryEvidence.js); a Blind Test never changes the lesson schedule.
   onHeard:(item,e)=>{const next=noteRecall(loadWeak(storage()),item,e.transcript,{source:e.source,confidence:e.confidence,helped:e.helped});saveWeak(storage(),next);setWeak(next);},
   onOutcome:(id,outcome)=>{
    const it=byId.get(id)||OG1_PRACTICE_ITEMS.find(i=>i.id===id);
    if(it){evidence=recordEvidence(loadLedger(storage()),it,outcome,{mode:blind?'blind':'practice'});saveLedger(storage(),evidence);setLedger(evidence);}
    // Any answered verse counts toward the streak, the same as voice Practice.
    if(['exact','learning'].includes(outcome?.result))recordPracticeDay(storage());
    if(chosen||blind)return;latest=applyOutcome(latest,id,outcome);saveProgress(storage(),latest);setProgress(latest);
   },
  });
  controllerRef.current=controller;
  if(mode==='typing'||preferTyping)controller.useTyping();
  wakeRef.current=await requestWakeLock();
  controller.start();
 },[addDiag,flags,openMic,persistent]);

 // While the home screen is open, the clip list and Jeremiah's welcome clip
 // load in the background (static files only), so Start begins without a wait.
 useEffect(()=>{
  if(!consent)return;
  clipsRef.current||=loadPracticeClipUrls(OG1_PRACTICE_LINES);
  clipCacheRef.current||=createClipCache();
  const cache=clipCacheRef.current;
  void clipsRef.current.then(urls=>{setClipMap(urls);const u=urls.get(FIXED_LINES.welcome);if(u)void cache.load(u);});
 },[consent]);

 // Reads the browser's microphone permission (never prompts) so a blocked
 // microphone is not requested again; nothing stored here counts as permission.
 useEffect(()=>watchMicPermission(state=>{micPermRef.current=state;setMicPerm(state);}),[]);

 // Every home-screen start goes through here: the first time (and only until
 // setup is completed), the setup card is shown instead of asking at once.
 const begin=(chosen=null,blindItems=null)=>{
  if(blindItems&&!blindItems.length)return;
  if(needsMicSetup({setup:micSetupRef.current,permission:micPermRef.current})){setSetupFor({chosen,blindItems});return;}
  void start(chosen,blindItems);
 };
 // Inside the tap: saving first, then start() opens the microphone before any await,
 // so the browser's own prompt appears once, from this tap.
 const finishSetup=prefer=>{
  const pending=setupFor;
  setMicSetupState(saveMicSetup(storage(),prefer));setSetupFor(null);
  if(pending&&!pending.help)void start(pending.chosen,pending.blindItems,{typing:prefer==='typing'});
 };

 useEffect(()=>{
  const unbind=bindMediaSession({onPause:()=>controllerRef.current?.pause(),onResume:()=>{const ctl=controllerRef.current;if(ctl?.inputMode!=='typing'){if(persistent)openMic();else holdAudioSession();}ctl?.resume();}});
  // Leaving the page stops practice: the microphone never stays open in the background.
  const onHidden=()=>{if(document.hidden){controllerRef.current?.pause();releaseMic();}};
  const onPageHide=()=>releaseMic();
  document.addEventListener('visibilitychange',onHidden);
  window.addEventListener('pagehide',onPageHide);
  return ()=>{unbind();document.removeEventListener('visibilitychange',onHidden);window.removeEventListener('pagehide',onPageHide);controllerRef.current?.stop();releaseWake();releaseAudioSession();releaseMic();clipCacheRef.current?.clear();clipCacheRef.current=null;};
 },[]);

 const phase=view?.state.phase||'ready';
 useEffect(()=>{
  if(phase!=='studying')stopStudyAudio();
  if(['done','stopped'].includes(phase)){releaseWake();releaseAudioSession();releaseMic();}
  else if(phase==='paused'||phase==='studying'){releaseAudioSession();suspendMic();}
 },[phase]);
 // While typing, the microphone is never open, including after an automatic
 // fallback to typing; a "checking your words" state from a dropped recording clears.
 const inputMode=view?.inputMode;
 useEffect(()=>{if(inputMode==='typing'){suspendMic();setStage(null);}},[inputMode]);

 const saveConsent=(key,set)=>c=>{try{storage()?.setItem(key,JSON.stringify(c));}catch{/* optional */}set(c);};
 if(persistent&&!uploadConsent)return <Shell><UploadConsentGate onAccept={saveConsent(UPLOAD_CONSENT_KEY,setUploadConsent)}/></Shell>;

 const c=controllerRef.current;
 const s=view?.state;
 const item=s?.items[s.index];
 const typing=view?.inputMode==='typing';
 const tap=view?.inputMode==='tap';
 const active=view&&!['done','stopped','ready'].includes(phase);
 const summary=s?summarizeSession(s):null;
 const voiceProblem=view&&voiceProblemText({voice:voiceStatus,error:view.voiceError,tap});
 const check=<VoiceCheck mode={speechMode} voice={voiceStatus} error={view?.voiceError} muted={s?.muted} tap={tap} diag={diag} session={sessionType} flags={flags.label}/>;

 // Keyboard toggle (in the answer area). Both run inside the tap: the text
 // field is rendered and focused at once so phones raise the keyboard, and
 // voice re-opens the microphone before anything is awaited.
 const toTyping=()=>{
  flushSync(()=>{setStage(null);c?.useTyping();});
  suspendMic();
  try{typedRef.current?.focus();}catch{/* optional */}
 };
 const toVoice=()=>{
  if(speechMode==='persistent')openMic({retry:true});else holdAudioSession();
  c?.useVoice();
 };
 // 'Read before you try'.
 const openStudy=()=>{setStage(null);c?.study();};
 const closeStudy=()=>{
  stopStudyAudio();
  if(view?.inputMode!=='typing'){if(speechMode==='persistent')openMic();else holdAudioSession();}
  c?.recall();
 };
 const studyClip=item&&clipUrlsRef.current?.get?.(hintFullLine(item));
 const playStudy=()=>{
  if(!studyClip)return;
  stopStudyAudio();
  const ac=new AbortController();studyAbortRef.current=ac;
  // Only the existing recorded clip: no narration request, no new audio.
  const say=createAshSpeaker({player:playerRef.current,clipUrls:clipUrlsRef.current,cache:clipCacheRef.current,textOnly:()=>true,onPlayback:p=>setStudyAudio(p==='idle'?'idle':'playing'),onDiag:addDiag});
  void say(hintFullLine(item),{signal:ac.signal});
 };

 if(setupFor&&!active)return <Shell>
  <MicSetup copy={micSetupCopy({platform,permission:micPerm})} permission={micPerm} help={Boolean(setupFor.help)} current={micSetup?.prefer||null} onVoice={()=>finishSetup('voice')} onTyping={()=>finishSetup('typing')} onBack={()=>setSetupFor(null)}/>
 </Shell>;

 if(screen==='picker'&&!active)return <Shell>
  <PassagePicker initial={pickerState} onCancel={()=>setScreen('home')} onStart={(chosen,picked)=>{setPickerState(picked);openLesson(chosen,{source:{any:true}});}}/>
 </Shell>;

 if(active&&item){
  // One calm state for the learner: speaking, listening, thinking, or waiting.
  // "Speaking" only once Jeremiah's sound has actually begun; before that a quiet "preparing".
  const studying=phase==='studying';
  const blind=Boolean(s.blind);
  const canStudy=!blind&&['speaking','listening','paused'].includes(phase);
  const voiceAvailable=speechMode&&speechMode!=='typing';
  const mood=phase==='paused'?'paused':studying?'studying':phase==='listening'?(stage==='thinking'?'thinking':typing?'typing':tap?'tap':'listening'):s.muted||playback==='text'?'reading':playback==='speaking'?'speaking':'preparing';
  const captions=view.captions||[];
  const said=captions[captions.length-1];
  return <Shell compact>
   <section className={'pwj-stage pwj-mood-'+mood} aria-live="polite">
    <p className="pwj-progress">{blind?`Pop Quiz · ${s.index+1} of ${s.items.length}`:s.items.length>1?`Verse ${s.index+1} of ${s.items.length}`:item===today?'Today’s verse':s.items.length===1&&passage?'Your passage':'Lesson verse'}<span aria-hidden="true">{s.items.map((_,i)=><i key={i} className={i<s.index?'is-done':i===s.index?'is-now':''}/>)}</span></p>
    <h2 className="pwj-ref">{item.reference}{item.excerpt&&<small> lesson excerpt</small>}</h2>
    <VoicePresence mood={mood}/>
    <p className="pwj-mood" role="status">{MOOD[mood]}</p>
    {blind?<p className="pwj-voice-note">{LESSON_LINES.has(promptLine(item))?'Say it from memory. No hints or reading during the quiz.':'This reference is shown, not spoken. Say it from memory. No hints or reading during the quiz.'}</p>
     :item.passage&&<p className="pwj-voice-note">For this passage the reference and hints are shown, not spoken.</p>}
    {canStudy&&<button type="button" className="pwj-study-open" onClick={openStudy}><Icon name="book"/>Read before you try</button>}
    {/* Live Jeremiah in Practice (#81 7412625248): the chosen passage, under the recall rules. While the learner is
        reciting, the server holds all teaching and never says the passage; while reading, Jeremiah may discuss it.
        Practice pauses (and releases its microphone) first. Preview builds only. */}
    <LiveTalkButton className="pwj-live-entry" surface={{kind:'practice',passage:item.reference,mode:studying?'study':'recall'}} context={studying?`Practice · ${item.reference} · reading: ask about this passage`:`Practice · ${item.reference} · recall in progress: Jeremiah won’t say the verse for you`} onOpen={()=>{if(!studying&&phase!=='paused')c?.pause();}}/>
    {studying?<section className="pwj-study" aria-labelledby="pwj-study-ref">
     <p className="pwj-eyebrow">Read at your own pace · KJV</p>
     <h3 id="pwj-study-ref">{item.reference}{item.excerpt&&<small> lesson excerpt</small>}</h3>
     <blockquote className="pwj-study-text">{item.kjvText}</blockquote>
     {studyClip&&<button type="button" className="pwj-quiet pwj-study-listen" onClick={studyAudio==='playing'?()=>{stopStudyAudio();setStudyAudio('idle');}:playStudy} aria-pressed={studyAudio==='playing'}><Icon name={studyAudio==='playing'?'stop':'sound'}/>{studyAudio==='playing'?'Stop listening':'Listen to Jeremiah read it'}</button>}
     <button type="button" className="pwj-primary" onClick={closeStudy}>Hide the verse and try</button>
     <p className="pwj-sub">Reading first is fine. It is not counted as a missed try.</p>
    </section>:<>
    {said&&<blockquote className="pwj-said" aria-label="Jeremiah said">{said}</blockquote>}
    {captions.length>1&&<details className="pwj-earlier"><summary>Earlier lines</summary><ol>{captions.slice(0,-1).map((line,i)=><li key={i}>{line}</li>)}</ol></details>}
    {!blind&&s.lastCheck&&s.lastCheck.status!=='exact'&&s.lastCheck.differences?.length>0&&<p className="pwj-diff"><span>Listen for</span> {s.lastCheck.differences.slice(0,3).map(d=>d.type==='changed'?`“${d.expected}” (heard “${d.given}”)`:d.type==='missing'?`“${d.expected}” (missing)`:`“${d.given}” (extra)`).join(' · ')}</p>}
    {voiceProblem&&<p className="pwj-notice" role="alert">{voiceProblem}</p>}
    <div className="pwj-answer-area">
     {tap&&phase==='listening'&&<button type="button" className="pwj-primary pwj-answer" onClick={()=>{if(speechMode==='persistent')openMic();c?.listenNow();}}>Tap, then say it</button>}
     {typing&&phase!=='paused'&&<form className="pwj-type" onSubmit={e=>{e.preventDefault();if(c?.submitTyped(typed))setTyped('');}}>
      <label htmlFor="pwj-typed">{phase==='listening'?'Type it from memory':'Type it from memory when Jeremiah finishes'}</label>
      <textarea id="pwj-typed" ref={typedRef} rows={4} value={typed} onChange={e=>setTyped(e.target.value)} autoComplete="off" autoCorrect="off" autoCapitalize="sentences" spellCheck={false} enterKeyHint="done"/>
      <div className="pwj-type-row">
       <button type="submit" className="pwj-primary" disabled={phase!=='listening'}>Check</button>
       {voiceAvailable&&<button type="button" className="pwj-mode-toggle" onClick={toVoice} aria-label="Answer by voice instead"><Icon name="mic"/>{view.voiceError?'Try voice again':'Use voice'}</button>}
      </div>
     </form>}
     {!typing&&<div className="pwj-voice-row">
      {speechMode==='persistent'&&!tap&&phase==='listening'&&stage!=='thinking'&&<button type="button" className="pwj-link pwj-finished" onClick={()=>micRef.current?.capture?.finishTurn()}>Finished speaking</button>}
      <button type="button" className="pwj-mode-toggle" onClick={toTyping} aria-label="Type your answer instead"><Icon name="keys"/>Type instead</button>
     </div>}
    </div>
    </>}
   </section>
   <nav className="pwj-dock" aria-label="Practice controls">
    {phase==='paused'?<button type="button" className="pwj-dock-main" onClick={()=>{if(view?.inputMode!=='typing'){if(speechMode==='persistent')openMic();else holdAudioSession();}c?.resume();}}><Icon name="play"/>Resume</button>:<button type="button" className="pwj-dock-main" onClick={()=>c?.pause()}><Icon name="pause"/>Pause</button>}
    <button type="button" onClick={()=>c?.skip()}><Icon name="skip"/>Skip</button>
    <button type="button" onClick={()=>s.muted?c?.unmute():c?.mute()} aria-pressed={s.muted}><Icon name={s.muted?'muted':'sound'}/>{s.muted?'Unmute':'Mute'}</button>
    <button type="button" className="pwj-dock-stop" onClick={()=>c?.stop()}><Icon name="stop"/>Stop</button>
   </nav>
   {check}
  </Shell>;
 }

 // Practice home (owner, Dec 14 2026): "a Scripture memory lesson you can
 // start the moment you open it". One verse card with one action on top; the
 // two ways in below (what you believe, any verse); Pop Quiz last.
 const learned=learnedEntries(ledger).length;
 const back=<button type="button" className="pwj-back" onClick={()=>setScreen('home')}>← Practice home</button>;
 const results=<>
  {blindRun&&['done','stopped'].includes(phase)&&s?.blind&&<BlindResults state={s} onPractice={it=>{openLesson(it);}} onAgain={()=>begin(null,sampleQuizRound(ledger))} canAgain={learned>0}/>}
  {voiceProblem&&!active&&<p className="pwj-notice" role="alert">{voiceProblem}</p>}
 </>;

 if(handsFree)return <Shell landing immersive>
  <HandsFree key={handsFree.key} items={handsFree.items} autostart={handsFree.autostart} isReview={learnedBefore} resolve={resolveGo}
   onProgress={handsFreeProgress} onTested={noteTested} onOutcome={(item,result)=>recordOutcome(item,{result:'exact',hints:result==='memorized'?0:1})} onExit={()=>setHandsFree(null)}/>
 </Shell>;
 // One way to talk to Jeremiah here: the flame (owner, Dec 22 2026: hands-free,
 // "Talk with Jeremiah about this verse" and the flame were three). It knows
 // the verse on screen. Preview builds only, like the rest of Live.
 const flameHint=liveMode&&<p className="flame-hint">Tap the flame to practice out loud or ask about this verse.</p>;

 // After a verse, one tap goes on: the next review if any are due, else the next verse.
 const nextUp=lesson&&focus&&focus.key!==passageKey(lesson.item)?focus:null;
 if(lesson)return <Shell landing immersive>
  <MemoryLesson key={lesson.key} path={lesson.path} seen={lesson.seen} ordered={lesson.ordered} fromMemory={lesson.fromMemory}
   next={nextUp&&(nextUp.status==='due'?`Next review: ${nextUp.item.reference}`:`Next verse: ${nextUp.item.reference}`)}
   onNext={()=>nextUp.status==='due'?openLesson(nextUp.item,{review:true}):setLesson(null)} item={lesson.item} review={lesson.review} phrasesKnown={lesson.phrasesKnown}
   clipUrl={clipMap?.get?.(hintFullLine(lesson.item))||null}
   onProgress={st=>{const next=rememberLesson(loadLessonStore(storage()),lesson.item,st);saveLessonStore(storage(),next);setLessonStore(next);}}
   onFinish={finishLesson} onTested={noteTested} onWeak={weak.items[passageKey(lesson.item)]?()=>{const key=passageKey(lesson.item);setLesson(null);setDrill(key);}:null} onExit={()=>setLesson(null)} flameHint={flameHint}
   star={main.owner&&!lesson.item.excerpt&&mainReference(lesson.item.reference)?<MainStar on={main.list.includes(lesson.item.reference)} onToggle={()=>main.change(main.list.includes(lesson.item.reference)?'remove':'add',lesson.item.reference)}/>:null}/>
 </Shell>;

 if(drill)return <Shell landing immersive>
  <WeakSpots key={drill} only={drill==='all'?null:drill} weak={weak} onChange={keepWeak} onExit={()=>setDrill(null)} onWhole={item=>{setDrill(null);openLesson(item,{review:true});}}/>
 </Shell>;

 if(screen==='believe')return <Shell landing>
  <StandardsPicker onBack={()=>setScreen('home')} onStart={(chosen,source)=>{setScreen('home');openLesson(chosen,{source});}}/>
 </Shell>;

 if(screen==='search')return <Shell landing>
  <StandardsPicker mode="search" onBack={()=>setScreen('home')} onStart={(chosen,source)=>{setScreen('home');openLesson(chosen,{source});}}/>
 </Shell>;
 if(screen==='topics')return <Shell landing>
  <StandardsPicker mode="topic" onBack={()=>setScreen('home')} onStart={(chosen,source)=>{setScreen('home');openLesson(chosen,{source});}}/>
 </Shell>;

 if(screen==='quiz')return <Shell landing>
  {back}
  <PopQuizCard ledger={ledger} onStart={()=>{setScreen('home');setPassage(null);begin(null,sampleQuizRound(ledger));}}/>
  <article className="pwj-path pwj-blind" aria-labelledby="pwj-where-title">
   <div className="pwj-blind-head"><h2 id="pwj-where-title">Name the reference</h2></div>
   <p className="pwj-sub">You see the verse and pick where it is. Once you’ve placed one twice, you type it.</p>
   <div className="pwj-actions"><button type="button" className="pwj-primary" onClick={()=>setScreen('where')}>Start</button></div>
  </article>
 </Shell>;

 if(screen==='where')return <Shell landing immersive>
  <WhereIsIt items={myVerses(ledger,lessonStore).map(r=>r.item)} where={where} onChange={w=>{saveWhere(storage(),w);setWhere(w);}} onExit={()=>setScreen('home')} onLearn={item=>{setScreen('home');openLesson(item,{seen:true});}}/>
 </Shell>;

 if(screen==='help')return <Shell landing>
  {back}
  <section className="pwj-card pwj-sub-screen" aria-labelledby="pwj-help-title">
   <h2 id="pwj-help-title">How Practice works</h2>
   <p className="pwj-note">Each verse is one short path: read it, put the words in order, fill it in from memory one phrase at a time, then say the whole verse with only the reference on screen. Already know it? Go straight to saying it. Speak or type; both count the same.</p>
   <p className="pwj-note"><strong>Learned today</strong> means you said it word for word with no help. Jeremiah brings it back the next day, then a few days later. <strong>Mastered:</strong> {RULE_TEXT}</p>
   <p className="pwj-note"><strong>Pop Quiz</strong> picks verses you’ve learned at random and shows only the reference. <strong>Name the reference</strong> turns it around: you see the verse and say where it is.</p>
   <p className="pwj-note"><strong>Your voice:</strong> it is turned into words by this device’s browser. Depending on the browser, that can happen on the device or through Apple or Google. Outside of a live call, Jeremiah never records, keeps or uploads your voice.</p>
   {liveMode&&<p className="pwj-note"><strong>Hands-free</strong> is a live call with Jeremiah, who coaches you out loud. While the call is on, your voice is sent to OpenAI to run it. This app keeps only your progress, not the recording. A quiet minute and a half ends the call.</p>}
   <p className="pwj-note">Practice never counts toward lesson results or assessments. There is no chat and no links to other sites.</p>
   <p className="pwj-fine">Provisional rule, pending approval. Progress is saved on this device only.</p>
  </section>
  <footer className="pwj-foot">
   {view&&check}
   <button type="button" className="pwj-link" onClick={()=>setSetupFor({help:true})}>Microphone setup and help</button>
   <button type="button" className="pwj-link" onClick={()=>{clearProgress(storage());setProgress(loadProgress(storage()));}}>Clear lesson practice progress on this device</button>
  </footer>
 </Shell>;

 const copy=focusCopy(focus);
 const mine=myVerses(ledger,lessonStore),bigOnes=mainRows(main.list,mine);
 const lessonState=getLearningDashboard().standards.find(s=>s.content.standardId==='OG.1.LESSON.18')?.state;
 const recall=lessonState?lessonRecall(lessonState,storage()):[],whyOf=new Map(recall.map(r=>[r.reference,r.why]));
 const fromLesson=mainRows(recall.map(r=>r.reference),mine).filter(r=>['new','learning'].includes(r.status)).map(r=>({...r,why:whyOf.get(r.item?.reference||r.reference)})),lessonRefs=new Set(fromLesson.map(r=>r.key));
 const spots=weakSpots(weak);
 const inMemory=learnedEntries(ledger).length;
 const openRow=row=>openLesson(row.item,row.status==='learning'?{seen:true}:{review:true});
 const openBig=async row=>{if(row.item){openRow(row);return true;}const item=await openMain(row.reference);if(item)openLesson(item);return Boolean(item);};
 const art=focus&&(copy.hideText?settingArt(focus.item.reference):verseArt(focus.item.reference));
 const beginFocus=()=>openLesson(focus.item,{review:Boolean(copy.review),seen:true});
 return <Shell landing immersive>
  {results}
  {focus&&<div className="atelier">
   <div className="atelier-top">
    {art&&<img src={art.src} alt={art.alt} style={{objectPosition:art.focal}}/>}
    <div className="atelier-caption">
     <span>{copy.hideText?'Review':'Scripture memory'} · KJV</span>
     <h2>{focus.item.reference}</h2>
    </div>
   </div>
   {!copy.hideText?<VersePath key={focus.key} item={focus.item} phrasesKnown={focus.phrasesKnown||0} ordered={Boolean(lessonStore.items[focus.key]?.ordered)}
     clipUrl={clipMap?.get?.(hintFullLine(focus.item))||null}
     onStart={beginFocus} onSayIt={()=>openLesson(focus.item,{seen:true,fromMemory:true})} flameHint={flameHint}/>:
     <div className="order-review">{due>0&&<strong className="due-count">{due} {due===1?'verse':'verses'} to review today</strong>}<p>{copy.line}</p>
      <button type="button" className="order-start is-ready" onClick={beginFocus}>{copy.action} →</button>{flameHint}</div>}
  </div>}
  {goNote&&<p className="voice-go-note" role="status">{goNote}</p>}
  {mine.length>0&&<button type="button" className="quiz-row" onClick={()=>setScreen('quiz')}><strong>Quiz me</strong><span>{inMemory>0?'Say the verse, or name the reference.':'See the verse and name the reference.'}</span><i aria-hidden="true">›</i></button>}
  {spots.length>0&&<button type="button" className="quiz-row" onClick={()=>setDrill('all')}><strong>Weak spots</strong><span>{`${spots.length===1?'One place':`${spots.length} places`} where the words slip, in ${[...new Set(spots.map(s=>s.item.reference))].slice(0,2).join(' and ')}${new Set(spots.map(s=>s.key)).size>2?' and more':''}.`}</span><i aria-hidden="true">›</i></button>}
  <LessonVerses rows={fromLesson} questions={lessonState?missedQuestions(lessonState):0} state={lessonState} onOpen={openBig} onStudied={s=>{saveLearningState(s);setLessonStore({...loadLessonStore(storage())});}}/>
  <MyVerses rows={mine.filter(r=>!lessonRefs.has(r.key))} onOpen={openRow}/>
  <MainVerses rows={bigOnes} owner={main.owner} onOpen={openBig} onChange={main.change}/>
  <VerseChooser first={!focus} onOpen={setScreen}/>
  <ul className="chooser-rows practice-more">
   <li><button type="button" onClick={()=>setScreen('help')}><span><strong>How it works</strong></span><i aria-hidden="true">›</i></button></li>
  </ul>
 </Shell>;
}

// Every way to reach another verse, in plain sight under the card
// (owner, Dec 22 2026: "a more obvious way to pick other scriptures").
const WAYS=[
 ['picker','Any verse','Any verse, by book and chapter','M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7'],
 ['search','Search','Search the Bible by word','M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21'],
 ['topics','Topics','Choose by topic','M4 6h16M4 12h16M4 18h10'],
 ['believe','Courses','Choose by course','M3 9l9-5 9 5-9 5zM7 11.5V17c3 2 7 2 10 0v-5.5'],
];
function VerseChooser({first,onOpen}){
 return <section className="verse-chooser" aria-labelledby="verse-chooser-title">
  <h2 id="verse-chooser-title">{first?'Choose a verse':'Choose a different verse'}</h2>
  <ul className="chooser-tiles">{WAYS.map(([id,title,label,path])=><li key={id}>
   <button type="button" aria-label={label} onClick={()=>onOpen(id)}>
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg>
    <strong>{title}</strong>
   </button></li>)}</ul>
 </section>;
}

// Pop Quiz entry. Draws only from verses with a clean, unaided recall on record.
function PopQuizCard({ledger,onStart}){
 const learned=learnedEntries(ledger);
 const n=Math.min(5,learned.length);
 return <article className="pwj-path pwj-blind" aria-labelledby="pwj-blind-title">
  <div className="pwj-blind-head">
   <h2 id="pwj-blind-title">Pop Quiz</h2>
   <span className="pwj-blind-status" data-unlocked={learned.length>0}>{learned.length?'Ready':'Locked'}</span>
  </div>
  {learned.length?<>
   <p className="pwj-sub">{n} {n===1?'verse':'verses'} at random from the {learned.length} you’ve learned. You see only the reference: no reading, no hints.</p>
   <div className="pwj-actions"><button type="button" className="pwj-primary" onClick={onStart}>Start Pop Quiz</button></div>
  </>:<p className="pwj-sub">Nothing learned yet on this device. Learn a verse first, then come back.</p>}
 </article>;
}

const RULE_TEXT=`A passage counts as mastered after you say it word for word, with no hints and without reading it first, on ${MASTERY_RULE.successes} separate days: once, again at least a day later, then again at least 3 days after that.`;

// After a Blind Test round: results kept apart from aided practice, and the
// missed passages shown for review (now the test is over).
function BlindResults({state,onPractice,onAgain,canAgain}){
 const rows=state.items.map(it=>({it,o:state.outcomes[it.id]}));
 const answered=rows.filter(r=>r.o&&['exact','learning'].includes(r.o.result));
 const exact=answered.filter(r=>r.o.result==='exact').length;
 const missed=rows.filter(r=>r.o?.result==='learning');
 const other=rows.length-answered.length;
 return <section className="pwj-result pwj-blind-result" role="status" aria-labelledby="pwj-blind-done">
  <p className="pwj-eyebrow">Pop Quiz · from memory, no aids</p>
  <h2 id="pwj-blind-done">{answered.length&&exact===answered.length?'Word for word, every one.':'Pop Quiz results'}</h2>
  <p>{exact} of {answered.length} word for word{other?` · ${other} skipped, not heard clearly or not reached`:''}.</p>
  <ul className="pwj-blind-list">{rows.map(({it,o})=><li key={it.id}><strong>{it.reference}</strong> {!o?'not reached':o.result==='exact'?'word for word':o.result==='learning'?'missed':o.result==='skipped'?'skipped':'not heard clearly'}</li>)}</ul>
  {missed.length>0&&<div className="pwj-blind-review">
   <h3>Review what you missed</h3>
   <p className="pwj-sub">Each one comes back for review until you say it word for word again without help.</p>
   {missed.map(({it})=><article key={it.id} className="pwj-path">
    <p className="pwj-eyebrow">{it.reference}</p>
    <blockquote className="pwj-mini">{it.kjvText}</blockquote>
    <div className="pwj-actions"><button type="button" className="pwj-quiet" onClick={()=>onPractice(it)}>Practice this</button></div>
   </article>)}
  </div>}
  {canAgain&&<div className="pwj-actions"><button type="button" className="pwj-quiet" onClick={onAgain}>New Pop Quiz</button></div>}
 </section>;
}

// First-use microphone setup: a card inside practice, shown before the first
// session (or from 'Microphone setup and help'). Only the Enable tap leads to
// the browser's own prompt; nothing here is a permission control.
function MicSetup({copy,permission,help,current,onVoice,onTyping,onBack}){
 const status=permission==='granted'?'Your browser reports the microphone is allowed for this site.':permission==='denied'?null:permission==='prompt'?'Your browser has not been asked yet for this site.':null;
 return <section className="pwj-card pwj-mic-setup" aria-labelledby="pwj-mic-title">
  <p className="pwj-eyebrow">{help?'Microphone':'Before your first practice'}</p>
  <h2 id="pwj-mic-title">{help?'Microphone setup and help':'Set up your microphone'}</h2>
  <p>{copy.why}</p>
  {copy.blocked&&<p className="pwj-notice" role="alert">{copy.blocked}</p>}
  {copy.embedded&&<p className="pwj-notice">{copy.embedded}</p>}
  {status&&<p className="pwj-sub">{status}</p>}
  <p className="pwj-sub">{copy.first}</p>
  <div className="pwj-actions">
   <button type="button" className="pwj-primary" onClick={onVoice}><Icon name="mic"/>{help?(current==='voice'?'Voice is on':'Use voice'):'Enable microphone'}</button>
   <button type="button" className="pwj-quiet" onClick={onTyping}><Icon name="keys"/>{help?(current==='typing'?'Typing is on':'Type my answers'):'Type instead'}</button>
  </div>
  <p className="pwj-sub">{copy.typing}</p>
  <details className="pwj-mic-steps" open={permission==='denied'||undefined}>
   <summary>{copy.repeatTitle}</summary>
   <ol>{copy.steps.map(t=><li key={t}>{t}</li>)}</ol>
   <p className="pwj-sub">Jeremiah cannot change this setting for you, and no browser promises to remember it forever.</p>
  </details>
  <div className="pwj-actions"><button type="button" className="pwj-link" onClick={onBack}>Back</button></div>
 </section>;
}

const MOOD={
 speaking:'Jeremiah is speaking',preparing:'Jeremiah is about to speak…',reading:'Jeremiah’s words are on screen',listening:'Your turn — say it',thinking:'Checking your words…',
 typing:'Your turn — type it',tap:'Your turn — tap, then speak',paused:'Paused',studying:'Read before you try',
};

// A short, plain sentence when voice needs the learner's help. Details stay in the voice check.
function voiceProblemText({voice,error,tap}){
 if(error)return tap?'The microphone needs a tap each time here. Tap, then speak.':LISTEN_ERROR[error]||'Listening stopped. Tap “Try voice”, or type.';
 if(voice==='blocked')return VOICE_STATUS.blocked;
 return null;
}

const ICONS={
 play:'M8 5v14l11-7z',pause:'M7 5h4v14H7zM13 5h4v14h-4z',skip:'M6 5l9 7-9 7zM17 5h2v14h-2z',
 sound:'M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7',muted:'M4 9v6h4l5 4V5L8 9zM16 9l5 6M21 9l-5 6',
 mic:'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
 keys:'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',stop:'M7 7h10v10H7z',
 book:'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7',
};
function Icon({name}){
 return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d={ICONS[name]}/></svg>;
}

function Shell({children,compact=false,landing=false,immersive=false}){
 // Same top as Home (owner, Dec 14 2026): the screen's name top left under the
 // Home corner, no brand band, no logo. The streak sits on the right.
 return <main className={'pwj brand-surface'+(compact?' pwj-compact':'')+(landing?' pwj-landing':'')+(immersive?' atelier-page':'')}>
  <header className="pwj-top page-bar">
   <h1>Practice<PageTip page="practice"/></h1>
  </header>
  <div className="pwj-body">{children}</div>
  {landing&&!immersive&&<p className="pwj-proto">King James Version · Scripture memory</p>}
 </main>;
}
