import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import './PracticeWithJeremiah.css';
import './PracticeLanding.css';
import {OG1_PRACTICE_ITEMS,OG1_PRACTICE_LINES} from '../../core/practice/og1Practice.js';
import {createPracticeController} from '../../core/practice/practiceController.js';
import {summarizeSession} from '../../core/practice/recallSession.js';
import {applyOutcome,clearProgress,loadProgress,saveProgress,selectRound} from '../../core/practice/spacedRepetition.js';
import {createClipCache,loadPracticeClipUrls} from '../../core/practice/practiceClips.js';
import {FIXED_LINES,hintFullLine,promptLine} from '../../core/practice/practiceLines.js';
import {inProgressEntries,loadLedger,masteredEntries,MASTERY_RULE,recordEvidence,sampleBlindRound,saveLedger} from '../../core/practice/masteryEvidence.js';
import PassagePicker from './PassagePicker.jsx';
import StandardTopics from './StandardTopics.jsx';
import {todaysVerse,topicOfItem} from '../../core/practice/standardsPractice.js';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {BrandFlame} from '../../shared/brand/BrandLogo.jsx';
import {createCaptureListener,createServerTranscriber,createWebVoiceCapture,persistentMicWanted} from './persistentVoice.js';
import {createMicSession,micHelp,watchMicPermission} from './micSession.js';
import {micPlatform,micSetupCopy,needsMicSetup,readMicSetup,saveMicSetup} from './micSetup.js';
import {LiveTalkButton} from '../live/LiveTalkSheet.jsx';
import ContinueInAsk from '../ask-jeremiah/ContinueInAsk.jsx';
import {createHandoff,peekPracticeResume,clearResume} from '../ask-jeremiah/askHandoff.js';
import {bindMediaSession,createAshSpeaker,createUtteranceListener,holdPracticeAudioSession,practiceSpeechMode,practiceFlags,primeAudio,requestWakeLock} from './practiceVoice.js';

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
const storage=()=>{try{return window.localStorage;}catch{return null;}};
// #127: the passage the learner was on when they chose "Continue in Ask
// Jeremiah", kept in this tab so Practice can offer it again on return. It is
// Practice's own state; none of it goes to Ask (only the question does).
const RETURN_PASSAGE_KEY='jeremiah.practice.handoff-passage.v1';
function keepPassageForReturn(item){try{window.sessionStorage.setItem(RETURN_PASSAGE_KEY,JSON.stringify(item));}catch{/* optional */}}
function passageForReturn(reference){
 try{const item=JSON.parse(window.sessionStorage.getItem(RETURN_PASSAGE_KEY)||'null');window.sessionStorage.removeItem(RETURN_PASSAGE_KEY);return item?.reference===reference&&typeof item.kjvText==='string'?item:null;}catch{return null;}
}
function goToAsk(item,question=null){
 if(question!==null&&!createHandoff({question,from:{kind:'practice',passage:item.reference}}))return false;
 keepPassageForReturn(item);window.location.hash='askJeremiah';return true;
}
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
 const todayTopic=useMemo(()=>today&&topicOfItem(today),[today]);
 // Back from Ask Jeremiah (#127): the passage the learner was on is ready again.
 const [returned]=useState(()=>{const reference=peekPracticeResume();return reference?{reference}:null;});
 useEffect(()=>{
  if(!returned)return;
  clearResume();
  const item=returned.reference===today?.reference?today:passageForReturn(returned.reference);
  if(item)setPassage(item);
 },[returned,today]);
 const todayLabel=useMemo(()=>new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'}),[]);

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
   onOutcome:(id,outcome)=>{
    const it=byId.get(id)||OG1_PRACTICE_ITEMS.find(i=>i.id===id);
    if(it){evidence=recordEvidence(loadLedger(storage()),it,outcome,{mode:blind?'blind':'practice'});saveLedger(storage(),evidence);setLedger(evidence);}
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
  void clipsRef.current.then(urls=>{const u=urls.get(FIXED_LINES.welcome);if(u)void cache.load(u);});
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
 if(!consent)return <Shell><ConsentGate onAccept={saveConsent(CONSENT_KEY,setConsent)}/></Shell>;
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
  <PassagePicker initial={pickerState} onCancel={()=>setScreen('home')} onStart={(chosen,picked)=>{setPassage(chosen);setPickerState(picked);begin(chosen);}}/>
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
    <p className="pwj-progress">{blind?`Blind Test · ${s.index+1} of ${s.items.length}`:s.items.length>1?`Verse ${s.index+1} of ${s.items.length}`:item===today?'Today’s verse':s.items.length===1&&passage?'Your passage':'Lesson verse'}<span aria-hidden="true">{s.items.map((_,i)=><i key={i} className={i<s.index?'is-done':i===s.index?'is-now':''}/>)}</span></p>
    <h2 className="pwj-ref">{item.reference}{item.excerpt&&<small> lesson excerpt</small>}</h2>
    <VoicePresence mood={mood}/>
    <p className="pwj-mood" role="status">{MOOD[mood]}</p>
    {blind?<p className="pwj-voice-note">{LESSON_LINES.has(promptLine(item))?'Say it from memory. No hints or reading during the test.':'This reference is shown, not spoken. Say it from memory. No hints or reading during the test.'}</p>
     :item.passage&&<p className="pwj-voice-note">For this passage the reference and hints are shown, not spoken.</p>}
    {canStudy&&<button type="button" className="pwj-study-open" onClick={openStudy}><Icon name="book"/>Read before you try</button>}
    {/* Live Jeremiah in Practice (#81 7412625248): the chosen passage, under the recall rules. While the learner is
        reciting, the server holds all teaching and never says the passage; while reading, Jeremiah may discuss it.
        Practice pauses (and releases its microphone) first. Preview builds only. */}
    <LiveTalkButton className="pwj-live-entry" surface={{kind:'practice',passage:item.reference,mode:studying?'study':'recall'}} context={studying?`Practice · ${item.reference} · reading: ask about this passage`:`Practice · ${item.reference} · recall in progress: Jeremiah won’t say the verse for you`} onOpen={()=>{if(!studying&&phase!=='paused')c?.pause();}} onHandoff={studying&&!blind?q=>goToAsk(item,q):null}/>
    {studying?<section className="pwj-study" aria-labelledby="pwj-study-ref">
     <p className="pwj-eyebrow">Read at your own pace · KJV</p>
     <h3 id="pwj-study-ref">{item.reference}{item.excerpt&&<small> lesson excerpt</small>}</h3>
     <blockquote className="pwj-study-text">{item.kjvText}</blockquote>
     {studyClip&&<button type="button" className="pwj-quiet pwj-study-listen" onClick={studyAudio==='playing'?()=>{stopStudyAudio();setStudyAudio('idle');}:playStudy} aria-pressed={studyAudio==='playing'}><Icon name={studyAudio==='playing'?'stop':'sound'}/>{studyAudio==='playing'?'Stop listening':'Listen to Jeremiah read it'}</button>}
     <button type="button" className="pwj-primary" onClick={closeStudy}>Hide the verse and try</button>
     <p className="pwj-sub">Reading first is fine. It is not counted as a missed try.</p>
     <ContinueInAsk className="pwj-ask-handoff" from={{kind:'practice',passage:item.reference}} scopeLabel="this passage" onGo={()=>goToAsk(item)}/>
    </section>:<>
    {/* #127: no handoff during recall or a Blind Test; nothing about the attempt is shared. */}
    <ContinueInAsk className="pwj-ask-handoff" assessment scopeLabel="this passage"/>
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

 return <Shell landing>
  {blindRun&&['done','stopped'].includes(phase)&&s?.blind&&<BlindResults state={s} onPractice={it=>{setPassage(it);begin(it);}} onAgain={()=>begin(null,sampleBlindRound(ledger))} canAgain={masteredEntries(ledger).length>0}/>}
  {phase==='done'&&summary&&!s?.blind&&<section className="pwj-result" role="status">
   <p className="pwj-eyebrow">{passage?passage.reference:'Lesson review complete'}</p>
   <h2>{summary.exact===summary.practiced&&summary.practiced>0?'Word for word.':'Well done for practicing.'}</h2>
   <p>You practiced {summary.practiced} {summary.practiced===1?'passage':'passages'}: {summary.exact} word for word{summary.learning?`, ${summary.learning} still learning`:''}{summary.unclear?`, ${summary.unclear} not heard clearly`:''}.</p>
  </section>}
  {voiceProblem&&!active&&<p className="pwj-notice" role="alert">{voiceProblem}</p>}
  {returned&&!active&&<p className="pwj-notice pwj-welcome-back" role="status" data-testid="practice-welcome-back">Welcome back. {returned.reference} is ready when you are.{passage?.reference===returned.reference&&<> <button type="button" className="pwj-link" onClick={()=>begin(passage)}>Practice {returned.reference}</button></>}</p>}

 <div className="pwj-home">
   <div className="pwj-col-main">
   <article className="pwj-today" aria-labelledby="pwj-today-title">
    <div className="pwj-today-card">
     <p className="pwj-eyebrow">Today’s verse · {todayLabel}</p>
     <h2 id="pwj-today-title">{today.reference}</h2>
     <div className="pwj-today-scripture">
      <span className="pwj-kjv">KJV</span>
      <blockquote className="pwj-today-text">{today.kjvText}</blockquote>
     </div>
     {todayTopic&&<p className="pwj-today-std">{todayTopic.topic.id} · {todayTopic.topic.title}</p>}
    </div>
    <button type="button" className="pwj-primary pwj-today-start" onClick={()=>{setPassage(today);begin(today);}}>
     <Icon name="mic"/>{passage===today&&phase==='done'?'Practice again':'Practice with Jeremiah'}
    </button>
    <p className="pwj-today-cue">Jeremiah speaks first, then listens.</p>
    {/* Live Jeremiah in Practice (#81 7412625248): talk about the chosen passage before practicing it. */}
    <LiveTalkButton className="pwj-live-entry" surface={{kind:'practice',passage:today.reference,mode:'study'}} context={`Practice · ${today.reference} · ask about this passage before you practice`} label="Talk with Jeremiah about this verse" onHandoff={q=>goToAsk(today,q)}/>
    <ContinueInAsk className="pwj-ask-handoff" from={{kind:'practice',passage:today.reference}} scopeLabel="Practice" onGo={()=>goToAsk(today)}/>
   </article>

   <BlindTestCard ledger={ledger} onStart={()=>{setPassage(null);begin(null,sampleBlindRound(ledger));}}/>

   <div className="pwj-home-review">
    {passage&&passage!==today&&<article className="pwj-path is-current">
     <p className="pwj-eyebrow">Your last passage</p>
     <h2>{passage.reference}</h2>
     <blockquote className="pwj-mini">{passage.kjvText}</blockquote>
     <div className="pwj-actions">
      <button type="button" className="pwj-quiet" onClick={()=>begin(passage)}>Practice this again</button>
     </div>
    </article>}

    {round.length>0&&<article className="pwj-path pwj-path-lesson">
     <p className="pwj-eyebrow">From your lesson · OG.1 · due for review</p>
     <p className="pwj-sub">{round.map(i=>i.reference).join(' · ')}</p>
     <div className="pwj-actions">
      <button type="button" className="pwj-quiet" onClick={()=>{setPassage(null);begin(null);}}>Review lesson verses</button>
     </div>
    </article>}
   </div>
   </div>

   <div className="pwj-col-side">
   <details className="pwj-howto pwj-howto-card">
    <summary><span className="pwj-howto-mark" aria-hidden="true">?</span>How Practice works</summary>
    <p className="pwj-note">Keep this screen on and the page open. With earbuds, wait for Jeremiah to finish before you speak. During practice you can read the verse first, or tap “Type instead” to answer with the keyboard.</p>
    <p className="pwj-note"><strong>Blind Test.</strong> {RULE_TEXT}</p>
    <p className="pwj-fine">Provisional rule, pending approval. Progress is saved on this device only.</p>
   </details>

   <StandardTopics onStart={chosen=>{setPassage(chosen);begin(chosen);}}/>

   <div className="pwj-own">
    <button type="button" className="pwj-quiet" onClick={()=>setScreen('picker')}>Choose your own Scripture</button>
    <p className="pwj-sub">Any book, chapter and verses of the KJV.</p>
   </div>

   <footer className="pwj-foot">
    {view&&check}
    <button type="button" className="pwj-link" onClick={()=>setSetupFor({help:true})}>Microphone setup and help</button>
    <button type="button" className="pwj-link" onClick={()=>{clearProgress(storage());setProgress(loadProgress(storage()));}}>Clear lesson practice progress on this device</button>
   </footer>
   </div>
  </div>
 </Shell>;
}

const RULE_TEXT=`A passage counts as mastered after you say it word for word, with no hints and without reading it first, on ${MASTERY_RULE.successes} separate days: once, again at least a day later, then again at least 3 days after that.`;

// Blind Test entry on the home screen. Draws only from passages with recorded
// mastery evidence on this device.
function BlindTestCard({ledger,onStart}){
 const mastered=masteredEntries(ledger);
 const building=inProgressEntries(ledger).length;
 const review=mastered.filter(e=>e.review).length;
 const n=Math.min(5,mastered.length);
 return <article className="pwj-path pwj-blind" aria-labelledby="pwj-blind-title">
  <div className="pwj-blind-head">
   <h2 id="pwj-blind-title">Blind Test</h2>
   <span className="pwj-blind-status" data-unlocked={mastered.length>0}>{mastered.length?'Unlocked':'Locked'}</span>
  </div>
  <p className="pwj-sub pwj-blind-count">{mastered.length} mastered · {building} in progress</p>
  {mastered.length?<>
   <p className="pwj-sub">{n} {n===1?'passage':'passages'} at random from your {mastered.length} mastered. You see only the reference: no reading, no hints.{review?` ${review} marked for review.`:''}</p>
   <div className="pwj-actions"><button type="button" className="pwj-quiet" onClick={onStart}>Start Blind Test</button></div>
  </>:<>
   <p className="pwj-sub">Nothing mastered yet on this device. Unlocks once a passage is mastered (see How Practice works).{building?` ${building} ${building===1?'passage is':'passages are'} on the way.`:''}</p>
  </>}
 </article>;
}

// After a Blind Test round: results kept apart from aided practice, and the
// missed passages shown for review (now the test is over).
function BlindResults({state,onPractice,onAgain,canAgain}){
 const rows=state.items.map(it=>({it,o:state.outcomes[it.id]}));
 const answered=rows.filter(r=>r.o&&['exact','learning'].includes(r.o.result));
 const exact=answered.filter(r=>r.o.result==='exact').length;
 const missed=rows.filter(r=>r.o?.result==='learning');
 const other=rows.length-answered.length;
 return <section className="pwj-result pwj-blind-result" role="status" aria-labelledby="pwj-blind-done">
  <p className="pwj-eyebrow">Blind Test · from memory, no aids</p>
  <h2 id="pwj-blind-done">{answered.length&&exact===answered.length?'Word for word, every one.':'Blind Test results'}</h2>
  <p>{exact} of {answered.length} word for word{other?` · ${other} skipped, not heard clearly or not reached`:''}.</p>
  <ul className="pwj-blind-list">{rows.map(({it,o})=><li key={it.id}><strong>{it.reference}</strong> {!o?'not reached':o.result==='exact'?'word for word':o.result==='learning'?'missed':o.result==='skipped'?'skipped':'not heard clearly'}</li>)}</ul>
  {missed.length>0&&<div className="pwj-blind-review">
   <h3>Review what you missed</h3>
   <p className="pwj-sub">Still mastered. Each is marked for review until you say it word for word again without help.</p>
   {missed.map(({it})=><article key={it.id} className="pwj-path">
    <p className="pwj-eyebrow">{it.reference}</p>
    <blockquote className="pwj-mini">{it.kjvText}</blockquote>
    <div className="pwj-actions"><button type="button" className="pwj-quiet" onClick={()=>onPractice(it)}>Practice this</button></div>
   </article>)}
  </div>}
  {canAgain&&<div className="pwj-actions"><button type="button" className="pwj-quiet" onClick={onAgain}>New Blind Test</button></div>}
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

function Shell({children,compact=false,landing=false}){
 return <main className={'pwj brand-surface'+(compact?' pwj-compact':'')+(landing?' pwj-landing':'')}>
  <header className="pwj-head">
   <div className="pwj-head-bar"><span className="brand-logo"><BrandFlame/><span className="brand-wordmark">Jeremiah</span></span><span className="pwj-pill">Prototype</span></div>
   {landing?<div className="pwj-land-head">
    <div><h1>Practice with Jeremiah</h1><p>Scripture memory, word for word. King James Version.</p></div>
   </div>:!compact&&<><h1>Practice with Jeremiah</h1><p>Scripture memory, word for word. King James Version.</p></>}
  </header>
  <div className="pwj-body">{children}</div>
 </main>;
}
