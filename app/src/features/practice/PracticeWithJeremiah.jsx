import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import './PracticeWithJeremiah.css';
import {OG1_PRACTICE_ITEMS,OG1_PRACTICE_LINES} from '../../core/practice/og1Practice.js';
import {allPracticeLines} from '../../core/practice/practiceLines.js';
import {PRACTICE_TOPICS,todaysVerse,topicSuggestions} from '../../core/practice/dailyVerse.js';
import {loadKjvChapter,loadPassage,passageItem,MAX_PASSAGE_VERSES,PASSAGE_ERROR} from '../../core/practice/scripturePassage.js';
import {BIBLE_BOOKS} from '../../core/bible/bibleCatalog.js';
import {BrandFlame} from '../../shared/brand/BrandLogo.jsx';
import '../../theme/jeremiahAppBrand.css';
import {createPracticeController} from '../../core/practice/practiceController.js';
import {summarizeSession} from '../../core/practice/recallSession.js';
import {applyOutcome,clearProgress,loadProgress,saveProgress,selectRound} from '../../core/practice/spacedRepetition.js';
import {loadPracticeClipUrls} from '../../core/practice/practiceClips.js';
import {createCaptureListener,createServerTranscriber,createWebVoiceCapture,persistentMicWanted} from './persistentVoice.js';
import {bindMediaSession,createAshSpeaker,createUtteranceListener,holdPracticeAudioSession,practiceSpeechMode,practiceFlags,primeAudio,requestWakeLock} from './practiceVoice.js';

// Pause between the end of a clip and opening the microphone on its own.
const LISTEN_GAP_MS=300;
const DIAG_LINES=60;


// Practice with Jeremiah (prototype, behind VITE_PRACTICE_WITH_JEREMIAH).
// Practice only: it never writes lesson progress or assessment records.
// Restricted by design for children: no free chat, no AI replies, no links
// out, no accounts, nothing recorded or uploaded by the app.
const CONSENT_KEY='jeremiah.practice.consent.v1';
const storage=()=>{try{return window.localStorage;}catch{return null;}};
const readConsent=()=>{try{return JSON.parse(storage()?.getItem(CONSENT_KEY)||'null');}catch{return null;}};
// Separate, adult-only consent for the persistent-mic prototype, which sends
// each spoken answer to OpenAI for transcription.
const UPLOAD_CONSENT_KEY='jeremiah.practice.upload-consent.v1';
const readUploadConsent=()=>{try{return JSON.parse(storage()?.getItem(UPLOAD_CONSENT_KEY)||'null');}catch{return null;}};

const STATUS={
 ready:'Ready when you are.',speaking:'Jeremiah is speaking…',listening:'Listening… say the verse.',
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
 if(!mode)return null;
 const problem=Boolean(error)||['blocked','unavailable','unsupported'].includes(voice)||mode==='typing';
 return <div className={'pwj-check'+(problem?' pwj-check-problem':'')} role="status" aria-label="Voice check">
  <p className="pwj-check-title">Voice check</p>
  <ul>
   <li>{SPEECH_MODE[mode]||SPEECH_MODE.typing}</li>
   {error&&<li>{tap?'The browser would not start the microphone by itself. Tap “Answer” each time, then speak. If that fails too, allow the microphone for this site.':LISTEN_ERROR[error]||`Listening stopped (${error}). Tap “Try voice again”, or type.`}</li>}
   <li>{muted?'Jeremiah’s voice: muted.':VOICE_STATUS[voice]||'Jeremiah’s voice: waiting for the first line.'}</li>
  </ul>
  {diag.length>0&&<details className="pwj-diag"><summary>Technical details (event names and timings only, no words)</summary>
   <pre>{['flags: '+(flags||'default'),'audio session: '+(session||'not available'),...diag].join('\n')}</pre>
  </details>}
 </div>;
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

// Which passages a session practices. 'lesson' keeps the original OG.1
// spaced-repetition round; the others practice exactly the chosen passage.
const lessonSet=()=>({kind:'lesson',label:'OG.1 · One True God'});
const passageSet=(item,kind,label)=>({kind,items:[item],label});

function setItems(set,progress){
 return set.kind==='lesson'?selectRound(OG1_PRACTICE_ITEMS,progress,{limit:5}):set.items;
}

export default function PracticeWithJeremiah(){
 const [consent,setConsent]=useState(readConsent);
 const persistent=useMemo(()=>persistentMicWanted(),[]);
 const [uploadConsent,setUploadConsent]=useState(readUploadConsent);
 const captureRef=useRef(null);
 const [progress,setProgress]=useState(()=>loadProgress(storage()));
 const [view,setView]=useState(null);
 const [typed,setTyped]=useState('');
 const [speechMode,setSpeechMode]=useState(null);
 const [voiceStatus,setVoiceStatus]=useState(null);
 const [diag,setDiag]=useState([]);
 const [sessionType,setSessionType]=useState(null);
 const [thinking,setThinking]=useState(false);
 // Home screens: 'home' | 'passage' (preview) | 'choose' (own Scripture).
 const [screen,setScreen]=useState('home');
 const [preview,setPreview]=useState(null); // {reference, topic, item?, selection?}
 const [activeSet,setActiveSet]=useState(null);
 const today=useMemo(()=>todaysVerse(),[]);
 const audioSessionRef=useRef(null);
 const controllerRef=useRef(null);
 const wakeRef=useRef(null);
 const clipsRef=useRef(new Map());
 const flags=useMemo(()=>practiceFlags(),[]);
 const t0Ref=useRef(0);
 const listenedRef=useRef(false);
 const lessonRound=useMemo(()=>selectRound(OG1_PRACTICE_ITEMS,progress,{limit:5}),[progress]);

 const releaseWake=()=>{try{wakeRef.current?.release();}catch{/* ignore */}wakeRef.current=null;};
 const releaseAudioSession=()=>{audioSessionRef.current?.release();audioSessionRef.current=null;};
 const releaseMic=()=>{captureRef.current?.close();captureRef.current=null;};
 const holdAudioSession=()=>{if(practiceFlags().sessionOff)return;if(!audioSessionRef.current){audioSessionRef.current=holdPracticeAudioSession();setSessionType(audioSessionRef.current.type);}};
 // Every line carries @ms since Start, so clip and listening events share one timeline.
 // The same event names drive the calm "thinking" indicator (no words are read).
 const addDiag=useCallback(line=>{
  const at=Date.now()-t0Ref.current;
  if(/^#\d+ transcribe\b/.test(line))setThinking(true);
  else if(/^#\d+ done\b/.test(line))setThinking(false);
  setDiag(list=>[...list,`${line} @${at}`].slice(-DIAG_LINES));
 },[]);

 // Opens the persistent microphone. Call synchronously inside a tap.
 const openMic=useCallback(()=>{
  releaseMic();
  captureRef.current=createWebVoiceCapture({onDiag:addDiag});
  void captureRef.current.open();
 },[addDiag]);

 const start=useCallback(async(set,forceTyping=false)=>{
  // Must run synchronously in the tap, before any await: unlocks sound on phones.
  const player=primeAudio();
  controllerRef.current?.stop();
  const usePersistent=persistent&&!forceTyping;
  setVoiceStatus(null);setDiag([]);setThinking(false);t0Ref.current=Date.now();listenedRef.current=false;
  setActiveSet(set);
  // The persistent path keeps the spike's exact setup: no audio-session hold.
  if(usePersistent)openMic();else{releaseMic();if(!forceTyping)holdAudioSession();}
  let latest=loadProgress(storage());
  const items=setItems(set,latest);
  const lessonKind=set.kind==='lesson';
  // Static pre-generated clips, when present (no server or keys needed).
  // A learner-chosen passage shares the fixed lines' clips; its own prompt
  // and hint lines have no clip and are shown on screen instead (no paid
  // narration request is ever made for free Scripture text).
  const allowed=lessonKind?OG1_PRACTICE_LINES:allPracticeLines(items);
  const key=lessonKind?'lesson':allowed.join('\n');
  if(!clipsRef.current.has(key))clipsRef.current.set(key,loadPracticeClipUrls(allowed));
  const clipUrls=await clipsRef.current.get(key);
  const mode=forceTyping?'typing':usePersistent?'persistent':await practiceSpeechMode();
  setSpeechMode(mode);
  const controller=createPracticeController({
   items,
   speak:createAshSpeaker({player,onStatus:setVoiceStatus,clipUrls,onDiag:addDiag,
    skipClip:line=>(flags.noClip&&listenedRef.current)||(!lessonKind&&!clipUrls.has(line))}),
   listen:usePersistent?createCaptureListener({
    // Delegates to the current capture, which Resume re-opens inside its tap.
    capture:{open:()=>captureRef.current?captureRef.current.open():Promise.resolve({error:'not-capturing'}),recordTurn:o=>captureRef.current?captureRef.current.recordTurn(o):Promise.resolve({error:'not-capturing'})},
    transcriber:createServerTranscriber(),onDiag:addDiag,
   }):(()=>{
    const listen=createUtteranceListener({mode,onDiag:addDiag,sessionType:()=>{try{return navigator.audioSession?.type||null;}catch{return null;}}});
    return opts=>listen(opts).then(heard=>{listenedRef.current=true;return heard;});
   })(),
   listenGapMs:LISTEN_GAP_MS,
   onChange:v=>{setView(v);if(v.state.phase!=='listening')setThinking(false);},
   onOutcome:(id,outcome)=>{latest=applyOutcome(latest,id,outcome);saveProgress(storage(),latest);setProgress(latest);},
  });
  controllerRef.current=controller;
  if(mode==='typing')controller.useTyping();
  wakeRef.current=await requestWakeLock();
  controller.start();
 },[addDiag,flags,openMic,persistent]);

 useEffect(()=>{
  const unbind=bindMediaSession({onPause:()=>controllerRef.current?.pause(),onResume:()=>{if(persistent)openMic();else holdAudioSession();controllerRef.current?.resume();}});
  // Leaving the page stops practice: the microphone never stays open in the background.
  const onHidden=()=>{if(document.hidden){controllerRef.current?.pause();releaseMic();}};
  const onPageHide=()=>releaseMic();
  document.addEventListener('visibilitychange',onHidden);
  window.addEventListener('pagehide',onPageHide);
  return ()=>{unbind();document.removeEventListener('visibilitychange',onHidden);window.removeEventListener('pagehide',onPageHide);controllerRef.current?.stop();releaseWake();releaseAudioSession();releaseMic();};
 },[]);

 const phase=view?.state.phase||'ready';
 useEffect(()=>{
  if(['done','stopped'].includes(phase)){releaseWake();releaseAudioSession();releaseMic();}
  else if(phase==='paused'){releaseAudioSession();releaseMic();}
 },[phase]);

 if(!consent)return <main className="pwj"><Header/><ConsentGate onAccept={c=>{try{storage()?.setItem(CONSENT_KEY,JSON.stringify(c));}catch{/* optional */}setConsent(c);}}/></main>;
 if(persistent&&!uploadConsent)return <main className="pwj"><Header/><UploadConsentGate onAccept={c=>{try{storage()?.setItem(UPLOAD_CONSENT_KEY,JSON.stringify(c));}catch{/* optional */}setUploadConsent(c);}}/></main>;

 const c=controllerRef.current;
 const s=view?.state;
 const item=s?.items[s.index];
 const typing=view?.inputMode==='typing';
 const tap=view?.inputMode==='tap';
 const active=view&&!['done','stopped','ready'].includes(phase);
 const summary=s?summarizeSession(s):null;
 const goHome=()=>{controllerRef.current?.stop();setView(null);setActiveSet(null);setPreview(null);setScreen('home');};
 const check=<VoiceCheck mode={speechMode} voice={voiceStatus} error={view?.voiceError} muted={s?.muted} tap={tap} diag={diag} session={sessionType} flags={flags.label}/>;

 if(active&&item){
  const state=thinking?'thinking':phase==='paused'?'paused':phase==='listening'?'listening':'speaking';
  const lastLine=(view.captions||[]).at(-1);
  // Typing chosen on purpose is not a problem; a failed voice is.
  const problem=Boolean(view.voiceError)||['blocked','unsupported'].includes(voiceStatus);
  return <main className="pwj pwj-session-page">
   <Header compact/>
   <section className="pwj-session" aria-labelledby="pwj-live-ref">
    <p className="pwj-session-meta">{activeSet?.label}{s.items.length>1?` · ${s.index+1} of ${s.items.length}`:''}</p>
    <h2 id="pwj-live-ref" className="pwj-live-ref">{item.reference}{item.excerpt?<span className="pwj-tag"> · lesson words</span>:null}</h2>
    <Presence state={state}/>
    <p className={'pwj-state pwj-state-'+state} role="status" aria-live="polite">
     {state==='thinking'?'Jeremiah is checking your words…':typing&&phase==='listening'?'Your turn. Type the verse.':tap&&phase==='listening'?'Your turn. Tap “Answer”, then say the verse.':STATUS[phase]}
    </p>
    {lastLine&&<blockquote className="pwj-said" aria-label="Jeremiah said">{lastLine}</blockquote>}
    {s.lastCheck&&s.lastCheck.status!=='exact'&&s.lastCheck.differences?.length>0&&<p className="pwj-diff">Check: {s.lastCheck.differences.slice(0,3).map(d=>d.type==='changed'?`“${d.expected}” (heard “${d.given}”)`:d.type==='missing'?`missing “${d.expected}”`:`extra “${d.given}”`).join('; ')}</p>}
    {tap&&phase==='listening'&&<button type="button" className="pwj-primary pwj-answer" onClick={()=>c?.listenNow()}>Answer (tap, then speak)</button>}
    {typing&&phase==='listening'&&<form className="pwj-type" onSubmit={e=>{e.preventDefault();if(c?.submitTyped(typed))setTyped('');}}>
     <label htmlFor="pwj-typed">Type the verse from memory</label>
     <textarea id="pwj-typed" rows={3} value={typed} onChange={e=>setTyped(e.target.value)} autoComplete="off" spellCheck={false}/>
     <button type="submit" className="pwj-primary">Check</button>
    </form>}
    {speechMode==='persistent'&&!typing&&!tap&&phase==='listening'&&!thinking&&<button type="button" className="pwj-link" onClick={()=>captureRef.current?.finishTurn()}>Finished? Tap here (optional)</button>}
    <div className="pwj-dock" role="group" aria-label="Practice controls">
     {phase==='paused'?<button type="button" className="pwj-primary" onClick={()=>{if(view?.inputMode!=='typing'){if(speechMode==='persistent')openMic();else holdAudioSession();}c?.resume();}}>Resume</button>:<button type="button" onClick={()=>c?.pause()}>Pause</button>}
     <button type="button" onClick={()=>s.muted?c?.unmute():c?.mute()} aria-pressed={s.muted}>{s.muted?'Unmute':'Mute'}</button>
     <button type="button" onClick={()=>c?.skip()}>Skip</button>
     <button type="button" className="pwj-stop" onClick={()=>c?.stop()}>Stop</button>
    </div>
    {speechMode!=='typing'&&<button type="button" className="pwj-link" onClick={()=>typing?c?.useVoice():c?.useTyping()}>{typing?(view.voiceError?'Try voice again':'Use voice instead'):'Prefer to type? Type instead'}</button>}
    <details className="pwj-captions-wrap"><summary>Everything Jeremiah said</summary>
     <ol className="pwj-captions" aria-label="What Jeremiah said">{(view.captions||[]).map((line,i)=><li key={i}>{line}</li>)}</ol>
    </details>
    {problem?check:<details className="pwj-owner"><summary>Voice check</summary>{check}</details>}
   </section>
  </main>;
 }

 // Finished or stopped: repeat, retry or change passage.
 if(view&&['done','stopped'].includes(phase)&&activeSet){
  return <main className="pwj">
   <Header/>
   <section className="pwj-card pwj-done" aria-labelledby="pwj-done-title">
    <h2 id="pwj-done-title">{phase==='done'?'Well done.':'Practice stopped.'}</h2>
    {phase==='done'&&summary&&<p className="pwj-summary" role="status">You practiced {summary.practiced} {summary.practiced===1?'passage':'passages'}: {summary.exact} word for word{summary.learning?`, ${summary.learning} still learning`:''}{summary.unclear?`, ${summary.unclear} not heard clearly`:''}.</p>}
    {activeSet.kind!=='lesson'&&activeSet.items[0]&&<ScriptureCard item={activeSet.items[0]}/>}
    <div className="pwj-row">
     <button type="button" className="pwj-primary" onClick={()=>start(activeSet,false)} disabled={!setItems(activeSet,progress).length}>Practice again</button>
     <button type="button" onClick={()=>start(activeSet,true)} disabled={!setItems(activeSet,progress).length}>Practice by typing</button>
    </div>
    <div className="pwj-row">
     <button type="button" onClick={()=>{goHome();setScreen('choose');}}>Choose another passage</button>
     <button type="button" onClick={goHome}>Back to Today’s Verse</button>
    </div>
    <details className="pwj-owner"><summary>Voice check</summary>{check}</details>
   </section>
  </main>;
 }

 if(screen==='choose')return <main className="pwj"><Header/>
  <ChooseScripture onBack={()=>setScreen('home')} onStart={(item,forceTyping)=>start(passageSet(item,'custom','Your Scripture'),forceTyping)}/>
 </main>;

 if(screen==='passage'&&preview)return <main className="pwj"><Header/>
  <PassagePreview key={preview.reference} suggestion={preview} onBack={()=>{setPreview(null);setScreen('home');}} onStart={(item,forceTyping)=>start(passageSet(item,'topic',preview.topic),forceTyping)}/>
 </main>;

 // Home: Today's Verse first; everything else is secondary.
 return <main className="pwj">
  <Header/>
  <section className="pwj-hero" aria-labelledby="pwj-today-title">
   <p className="pwj-hero-kicker" id="pwj-today-title">Today’s Verse{today.topic?` · ${today.topic}`:''}</p>
   <ScriptureCard item={today.item} hero/>
   <button type="button" className="pwj-primary pwj-cta" onClick={()=>start(passageSet(today.item,'today','Today’s Verse'),false)}>
    <span className="pwj-cta-mic" aria-hidden="true"/>Practice with Jeremiah
   </button>
   <button type="button" className="pwj-link pwj-on-dark" onClick={()=>start(passageSet(today.item,'today','Today’s Verse'),true)}>or type it instead</button>
   <p className="pwj-hero-note">Jeremiah says the reference, then listens. Keep this screen on.</p>
  </section>

  <section className="pwj-lesson" aria-labelledby="pwj-lesson-title">
   <div>
    <p className="pwj-eyebrow">From your classroom</p>
    <h2 id="pwj-lesson-title">OG.1 · One True God</h2>
    <p className="pwj-muted">{lessonRound.length?`${lessonRound.length} ${lessonRound.length===1?'passage':'passages'} ready to review.`:'All caught up. Come back later.'}</p>
   </div>
   <button type="button" onClick={()=>start(lessonSet(),false)} disabled={!lessonRound.length}>Review</button>
  </section>

  <Topics onPick={sug=>{setPreview(sug);setScreen('passage');}}/>

  <section className="pwj-own">
   <button type="button" className="pwj-secondary" onClick={()=>setScreen('choose')}>Choose your own Scripture</button>
   <p className="pwj-muted">Any KJV book, chapter and verses, up to {MAX_PASSAGE_VERSES} verses.</p>
  </section>

  <footer className="pwj-foot">
   <button type="button" className="pwj-link" onClick={()=>{clearProgress(storage());setProgress(loadProgress(storage()));}}>Clear practice progress on this device</button>
  </footer>
 </main>;
}

// Calm presence indicator: no waveform, no recorder look.
function Presence({state}){
 return <div className={'pwj-presence pwj-presence-'+state} aria-hidden="true">
  <span className="pwj-ring"/><span className="pwj-ring pwj-ring-2"/>
  <span className="pwj-core"><BrandFlame/></span>
 </div>;
}

function ScriptureCard({item,hero=false}){
 return <figure className={'pwj-scripture'+(hero?' pwj-scripture-hero':'')}>
  <blockquote lang="en">{item.verses?.length>1?item.verses.map(v=><span key={v.verse}><sup>{v.verse}</sup>{v.text} </span>):item.kjvText}</blockquote>
  <figcaption><strong>{item.reference}</strong> <span>KJV</span></figcaption>
 </figure>;
}

function Topics({onPick}){
 const [topicId,setTopicId]=useState(PRACTICE_TOPICS[0].id);
 const suggestions=topicSuggestions(topicId);
 return <section className="pwj-topics" aria-labelledby="pwj-topics-title">
  <h2 id="pwj-topics-title">Verses for every season</h2>
  <div className="pwj-chips" role="tablist" aria-label="Topics">
   {PRACTICE_TOPICS.map(t=><button key={t.id} type="button" role="tab" aria-selected={t.id===topicId} className={'pwj-chip'+(t.id===topicId?' pwj-chip-on':'')} onClick={()=>setTopicId(t.id)}>{t.label}</button>)}
  </div>
  <ul className="pwj-suggestions" role="tabpanel">
   {suggestions.map(sug=><li key={sug.reference}>
    <button type="button" className="pwj-suggestion" onClick={()=>onPick(sug)}>
     <strong>{sug.reference}</strong>
     <span>{sug.item?sug.item.kjvText:'Open to read it in the KJV'}</span>
    </button>
   </li>)}
  </ul>
 </section>;
}

// Loads a suggested passage (standard text when present, otherwise the KJV
// source) and shows it before practice starts.
function PassagePreview({suggestion,onBack,onStart}){
 // Remounted per suggestion (key), so state never leaks between passages.
 const [result,setResult]=useState(()=>suggestion.item?{item:suggestion.item}:suggestion.selection?null:{error:'invalid'});
 useEffect(()=>{
  if(suggestion.item||!suggestion.selection)return;
  let live=true;
  loadPassage(suggestion.selection).then(r=>{if(live)setResult(r);});
  return ()=>{live=false;};
 },[suggestion]);
 return <section className="pwj-card pwj-preview" aria-labelledby="pwj-preview-title">
  <button type="button" className="pwj-link" onClick={onBack}>← Today’s Verse</button>
  <p className="pwj-eyebrow">{suggestion.topic}</p>
  <h2 id="pwj-preview-title">{suggestion.reference}</h2>
  {!result&&<p className="pwj-muted" role="status">Opening the KJV…</p>}
  {result?.error&&<p className="pwj-error" role="alert">{PASSAGE_ERROR[result.error]||PASSAGE_ERROR.unavailable}</p>}
  {result?.item&&<>
   <ScriptureCard item={result.item}/>
   <div className="pwj-row">
    <button type="button" className="pwj-primary" onClick={()=>onStart(result.item,false)}>Practice with Jeremiah</button>
    <button type="button" onClick={()=>onStart(result.item,true)}>Practice by typing</button>
   </div>
  </>}
 </section>;
}

// Book -> chapter -> verse range, with the exact KJV text previewed before
// practice. Verse numbers come from the loaded chapter, never assumed.
function ChooseScripture({onBack,onStart}){
 const [osis,setOsis]=useState('John');
 const book=BIBLE_BOOKS.find(b=>b.osis===osis);
 const [chapter,setChapter]=useState(3);
 const [response,setResponse]=useState(null); // {key, result:{chapter}|{error}}
 const [from,setFrom]=useState(null);
 const [to,setTo]=useState(null);
 const key=osis+':'+chapter;
 const loaded=response?.key===key?response.result:null;
 useEffect(()=>{
  let live=true;
  loadKjvChapter(book,chapter).then(result=>{if(live)setResponse({key:book?.osis+':'+chapter,result});});
  return ()=>{live=false;};
 },[book,chapter]);
 const choose=(nextOsis,nextChapter)=>{setOsis(nextOsis);setChapter(nextChapter);setFrom(null);setTo(null);};
 const verses=loaded?.chapter?.verses||[];
 const result=from&&loaded?.chapter?passageItem({book,chapter,start:from,end:to||from},loaded.chapter):null;
 const pickVerse=n=>{
  if(!from||to||n<from){setFrom(n);setTo(null);return;}
  setTo(n===from?null:n);
 };
 const inRange=n=>from&&n>=from&&n<=(to||from);
 return <section className="pwj-card pwj-choose" aria-labelledby="pwj-choose-title">
  <button type="button" className="pwj-link" onClick={onBack}>← Today’s Verse</button>
  <h2 id="pwj-choose-title">Choose your own Scripture</h2>
  <p className="pwj-muted">Pick a book and chapter, then tap the first and last verse.</p>
  <div className="pwj-selects">
   <label>Book
    <select value={osis} onChange={e=>choose(e.target.value,1)}>
     <optgroup label="Old Testament">{BIBLE_BOOKS.filter(b=>b.testament==='OT').map(b=><option key={b.osis} value={b.osis}>{b.name}</option>)}</optgroup>
     <optgroup label="New Testament">{BIBLE_BOOKS.filter(b=>b.testament==='NT').map(b=><option key={b.osis} value={b.osis}>{b.name}</option>)}</optgroup>
    </select>
   </label>
   <label>Chapter
    <select value={chapter} onChange={e=>choose(osis,Number(e.target.value))}>
     {Array.from({length:book?.chapters||0},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}
    </select>
   </label>
  </div>
  {!loaded&&<p className="pwj-muted" role="status">Opening {book?.name} {chapter}…</p>}
  {loaded?.error&&<p className="pwj-error" role="alert">{PASSAGE_ERROR[loaded.error]||PASSAGE_ERROR.unavailable}</p>}
  {verses.length>0&&<fieldset className="pwj-verses"><legend>Verses</legend>
   <div className="pwj-verse-grid">{verses.map(v=><button key={v.verse} type="button" className={'pwj-verse'+(inRange(v.verse)?' pwj-verse-on':'')} aria-pressed={Boolean(inRange(v.verse))} onClick={()=>pickVerse(v.verse)}>{v.verse}</button>)}</div>
  </fieldset>}
  {result?.error&&<p className="pwj-error" role="alert">{PASSAGE_ERROR[result.error]||PASSAGE_ERROR.unavailable}</p>}
  {result?.item&&<>
   <ScriptureCard item={result.item}/>
   <div className="pwj-row">
    <button type="button" className="pwj-primary" onClick={()=>onStart(result.item,false)}>Practice with Jeremiah</button>
    <button type="button" onClick={()=>onStart(result.item,true)}>Practice by typing</button>
   </div>
   <p className="pwj-note">Practice only: this checks your memory of the KJV words. It is not a lesson or teaching on the passage.</p>
  </>}
 </section>;
}

function Header({compact=false}){
 return <header className={'pwj-head'+(compact?' pwj-head-compact':'')}>
  <span className="brand-logo"><BrandFlame/><span className="brand-wordmark">Jeremiah</span></span>
  {!compact&&<><h1>Practice with Jeremiah</h1><p>Hide God’s word in your heart, word for word (KJV).</p></>}
 </header>;
}
