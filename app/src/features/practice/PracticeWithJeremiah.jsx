import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import './PracticeWithJeremiah.css';
import {OG1_PRACTICE_ITEMS,OG1_PRACTICE_LINES} from '../../core/practice/og1Practice.js';
import {createPracticeController} from '../../core/practice/practiceController.js';
import {summarizeSession} from '../../core/practice/recallSession.js';
import {applyOutcome,clearProgress,loadProgress,saveProgress,selectRound} from '../../core/practice/spacedRepetition.js';
import {loadPracticeClipUrls} from '../../core/practice/practiceClips.js';
import {MOOD_LABEL,practiceMood} from '../../core/practice/practiceMood.js';
import {PRACTICE_STUDIES,lessonItemFor,todaysVerse} from '../../core/practice/standardsPractice.js';
import {BIBLE_BOOKS,loadBibleChapter} from '../../core/bible/bibleCatalog.js';
import {PASSAGE_LIMITS,loadPassage,passageItem,passageReference} from '../../core/practice/passagePractice.js';
import {createCaptureListener,createServerTranscriber,createWebVoiceCapture,persistentMicWanted} from './persistentVoice.js';
import {bindMediaSession,createAshSpeaker,createUtteranceListener,holdPracticeAudioSession,practiceSpeechMode,practiceFlags,primeAudio,requestWakeLock} from './practiceVoice.js';

// Pause between the end of a clip and opening the microphone on its own.
const LISTEN_GAP_MS=300;
const DIAG_LINES=60;
// Lines that can ever have an Ash clip. Any other line (a learner-chosen
// passage) is shown on screen only: no narration request, so no paid call.
const CLIP_LINES=new Set(OG1_PRACTICE_LINES);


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

// The one plain-words message shown in the main view when voice needs the
// learner's attention; everything else lives in the owner diagnostics panel.
function voiceProblem({mode,voice,error,tap}){
 if(!mode)return null;
 if(error)return tap?'The browser would not start the microphone by itself. Tap “Answer” each time, then speak. If that fails too, allow the microphone for this site.':LISTEN_ERROR[error]||`Listening stopped (${error}). Tap “Try voice again”, or type.`;
 if(['blocked','unavailable','unsupported'].includes(voice))return VOICE_STATUS[voice];
 if(mode==='typing')return SPEECH_MODE.typing;
 return null;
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
 const captureRef=useRef(null);
 const [progress,setProgress]=useState(()=>loadProgress(storage()));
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
 const flags=useMemo(()=>practiceFlags(),[]);
 const t0Ref=useRef(0);
 const listenedRef=useRef(false);
 const round=useMemo(()=>selectRound(OG1_PRACTICE_ITEMS,progress,{limit:5}),[progress]);
 const today=useMemo(()=>todaysVerse(),[]);
 // What the current/last round practices: {kind:'today'|'lesson'|'passage', items}.
 const [practiceSet,setPracticeSet]=useState(null);
 const [preview,setPreview]=useState(null); // {status:'loading'|'ready'|'error', reference, item?, error?}
 const [choosing,setChoosing]=useState(false);
 const previewSeq=useRef(0);
 const openPassage=useCallback(async(picked)=>{
  const spec={...picked,reference:picked.reference||passageReference(picked.book,picked.chapter,picked.from,picked.to)};
  const seq=++previewSeq.current;
  const lesson=lessonItemFor(spec.reference);
  if(lesson){setPreview({status:'ready',reference:spec.reference,item:lesson,why:spec.why});return;}
  setPreview({status:'loading',reference:spec.reference,why:spec.why});
  try{const item=await loadPassage(spec);if(seq===previewSeq.current)setPreview({status:'ready',reference:spec.reference,item,why:spec.why});}
  catch(error){if(seq===previewSeq.current)setPreview({status:'error',reference:spec.reference,error:error?.message||'That passage could not be loaded.'});}
 },[]);

 const releaseWake=()=>{try{wakeRef.current?.release();}catch{/* ignore */}wakeRef.current=null;};
 const releaseAudioSession=()=>{audioSessionRef.current?.release();audioSessionRef.current=null;};
 const releaseMic=()=>{captureRef.current?.close();captureRef.current=null;};
 const holdAudioSession=()=>{if(practiceFlags().sessionOff)return;if(!audioSessionRef.current){audioSessionRef.current=holdPracticeAudioSession();setSessionType(audioSessionRef.current.type);}};
 // Every line carries @ms since Start, so clip and listening events share one timeline.
 const addDiag=useCallback(line=>{const at=Date.now()-t0Ref.current;setDiag(list=>[...list,`${line} @${at}`].slice(-DIAG_LINES));},[]);

 // Opens the persistent microphone. Call synchronously inside a tap.
 const openMic=useCallback(()=>{
  releaseMic();
  captureRef.current=createWebVoiceCapture({onDiag:addDiag});
  void captureRef.current.open();
 },[addDiag]);

 const start=useCallback(async(forceTyping=false,set=null)=>{
  // Must run synchronously in the tap, before any await: unlocks sound on phones.
  const player=primeAudio();
  controllerRef.current?.stop();
  const usePersistent=persistent&&!forceTyping;
  setVoiceStatus(null);setDiag([]);t0Ref.current=Date.now();listenedRef.current=false;
  // The persistent path keeps the spike's exact setup: no audio-session hold.
  if(usePersistent)openMic();else{releaseMic();if(!forceTyping)holdAudioSession();}
  // Static pre-generated clips, when present (no server or keys needed).
  clipsRef.current||=loadPracticeClipUrls(OG1_PRACTICE_LINES);
  const clipUrls=await clipsRef.current;
  const mode=forceTyping?'typing':usePersistent?'persistent':await practiceSpeechMode();
  setSpeechMode(mode);
  let latest=loadProgress(storage());
  // A chosen passage is practiced as chosen; the lesson round follows the schedule.
  const items=set?.items||selectRound(OG1_PRACTICE_ITEMS,latest,{limit:5});
  setPracticeSet({kind:set?.kind||'lesson',items:set?.items||null});
  const controller=createPracticeController({
   items,
   speak:createAshSpeaker({player,onStatus:setVoiceStatus,clipUrls,onDiag:addDiag,skipClip:line=>!CLIP_LINES.has(line)||(flags.noClip&&listenedRef.current)}),
   listen:usePersistent?createCaptureListener({
    // Delegates to the current capture, which Resume re-opens inside its tap.
    capture:{open:()=>captureRef.current?captureRef.current.open():Promise.resolve({error:'not-capturing'}),recordTurn:o=>captureRef.current?captureRef.current.recordTurn(o):Promise.resolve({error:'not-capturing'})},
    transcriber:createServerTranscriber(),onDiag:addDiag,
   }):(()=>{
    const listen=createUtteranceListener({mode,onDiag:addDiag,sessionType:()=>{try{return navigator.audioSession?.type||null;}catch{return null;}}});
    return opts=>listen(opts).then(heard=>{listenedRef.current=true;return heard;});
   })(),
   listenGapMs:LISTEN_GAP_MS,
   onChange:setView,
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

 const mood=practiceMood({phase,inputMode:view?.inputMode,lastDiag:diag[diag.length-1]});
 const problem=voiceProblem({mode:speechMode,voice:voiceStatus,error:view?.voiceError,tap});
 const captions=view?.captions||[];
 const spoken=captions[captions.length-1];
 const earlier=captions.slice(0,-1);
 const ownerDiag=view&&<details className="pwj-owner">
  <summary>Voice check and owner diagnostics</summary>
  <VoiceCheck mode={speechMode} voice={voiceStatus} error={view.voiceError} muted={s?.muted} tap={tap} diag={diag} session={sessionType} flags={flags.label}/>
 </details>;

 return <main className={'pwj'+(active?' pwj-is-live':'')}>
  <Header live={active} onStop={active?()=>c?.stop():null}/>
  {!active&&(phase==='done'||phase==='stopped')&&<section className="pwj-hero" aria-labelledby="pwj-result">
   <div className="pwj-hero-body pwj-hero-solo">
    <p className="pwj-eyebrow" id="pwj-result">{phase==='done'?'Round complete':'Practice stopped'}</p>
    {phase==='done'&&summary&&<p className="pwj-summary" role="status">You practiced {summary.practiced} {summary.practiced===1?'passage':'passages'}: {summary.exact} word for word{summary.learning?`, ${summary.learning} still learning`:''}{summary.unclear?`, ${summary.unclear} not heard clearly`:''}.</p>}
    <div className="pwj-row">
     <button type="button" className="pwj-primary" onClick={()=>start(false,practiceSet?.items?practiceSet:null)}>Practice again</button>
     <button type="button" className="pwj-quiet" onClick={()=>{controllerRef.current=null;setView(null);setPracticeSet(null);}}>Choose something else</button>
    </div>
   </div>
  </section>}

  {!view&&today&&<section className="pwj-hero pwj-today" aria-labelledby="pwj-today-title">
   {/Deuteronomy 6:4$/.test(today.reference)&&<div className="pwj-hero-art" aria-hidden="true"/>}
   <div className={'pwj-hero-body'+(/Deuteronomy 6:4$/.test(today.reference)?'':' pwj-hero-solo')}>
    <p className="pwj-eyebrow">Today’s verse · KJV</p>
    <h2 className="pwj-hero-title" id="pwj-today-title">{today.reference}</h2>
    <blockquote className="pwj-verse">{today.kjvText}</blockquote>
    <p className="pwj-from">From the standard: OG.1 · {PRACTICE_STUDIES[0]?.topics.find(t=>t.id==='OG.1')?.title}</p>
    <div className="pwj-row">
     <button type="button" className="pwj-primary" onClick={()=>start(false,{kind:'today',items:[today]})}>Say it with Jeremiah</button>
     <button type="button" className="pwj-quiet" onClick={()=>start(true,{kind:'today',items:[today]})}>Type instead</button>
    </div>
    <p className="pwj-note">Read it, then Jeremiah says the reference and listens. Keep this screen on; with earbuds, wait for him to finish before you speak.</p>
   </div>
  </section>}

  {!active&&<div className="pwj-more">
   {round.length>0&&<section className="pwj-panel" aria-labelledby="pwj-lesson-title">
    <p className="pwj-kicker">From your lesson</p>
    <h2 id="pwj-lesson-title">OG.1 · The One True God</h2>
    <ol className="pwj-round" aria-label="Next lesson verses">{round.map(i=><li key={i.id}>{i.reference}</li>)}</ol>
    <div className="pwj-row">
     <button type="button" className="pwj-primary" onClick={()=>start(false)}>Practice lesson verses</button>
     <button type="button" className="pwj-quiet" onClick={()=>start(true)}>By typing</button>
    </div>
   </section>}

   <section className="pwj-panel" aria-labelledby="pwj-standards-title">
    <p className="pwj-kicker">Scripture by standard</p>
    <h2 id="pwj-standards-title">Practice the passages each standard names</h2>
    <p className="pwj-muted">Word-for-word memory practice. The teaching for each standard is in its lesson.</p>
    {PRACTICE_STUDIES.map(study=><StandardTopics key={study.id} study={study} onPick={spec=>{setChoosing(false);void openPassage(spec);}} active={preview?.reference}/>)}
   </section>

   {preview&&<PassagePreview preview={preview} onClose={()=>{previewSeq.current++;setPreview(null);}}
     onStart={typing=>start(typing,{kind:'passage',items:[preview.item]})}/>}

   <section className="pwj-panel pwj-choose" aria-labelledby="pwj-choose-title">
    {choosing?<ChoosePassage onPreview={spec=>void openPassage(spec)} onClose={()=>setChoosing(false)}/>:
     <button type="button" className="pwj-quiet pwj-wide" id="pwj-choose-title" onClick={()=>setChoosing(true)}>Choose your own Scripture</button>}
   </section>
  </div>}

  {active&&item&&<section className={'pwj-stage pwj-mood-'+mood} aria-label="Practice with Jeremiah">
   <div className="pwj-stage-top">
    <p className="pwj-ref">{item.reference}{item.excerpt?<span className="pwj-tag"> · lesson excerpt</span>:null}</p>
    <ol className="pwj-steps" aria-label={`Verse ${s.index+1} of ${s.items.length}`}>{s.items.map((it,i)=><li key={it.id} className={i<s.index?'is-done':i===s.index?'is-now':''}/>)}</ol>
   </div>

   <div className="pwj-presence" aria-hidden="true">
    <span className="pwj-ring pwj-ring-a"/><span className="pwj-ring pwj-ring-b"/><span className="pwj-arc"/>
    <span className="pwj-mono">J</span>
   </div>
   <p className="pwj-mood" role="status" aria-live="polite">{s.muted&&mood==='speaking'?'Jeremiah (muted)':MOOD_LABEL[mood]}</p>

   <figure className="pwj-voice">
    {earlier.length>0&&<p className="pwj-earlier">{earlier[earlier.length-1]}</p>}
    {spoken&&<blockquote className="pwj-spoken" key={captions.length}>{spoken}</blockquote>}
    <figcaption className="pwj-sr">What Jeremiah said</figcaption>
   </figure>
   <ol className="pwj-sr" aria-label="What Jeremiah said">{captions.map((line,i)=><li key={i}>{line}</li>)}</ol>

   {s.lastCheck&&s.lastCheck.status!=='exact'&&s.lastCheck.differences?.length>0&&<p className="pwj-diff"><span>Check</span> {s.lastCheck.differences.slice(0,3).map(d=>d.type==='changed'?`“${d.expected}” (heard “${d.given}”)`:d.type==='missing'?`missing “${d.expected}”`:`extra “${d.given}”`).join('; ')}</p>}
   {problem&&<p className="pwj-notice" role="alert">{problem}</p>}
   {item.sourceId==='kjv'&&<p className="pwj-aside">Jeremiah’s voice is recorded for lesson verses. For this passage his words appear here, and he still listens.</p>}

   {tap&&phase==='listening'&&<button type="button" className="pwj-primary pwj-answer" onClick={()=>c?.listenNow()}>Answer (tap, then speak)</button>}
   {typing&&phase==='listening'&&<form className="pwj-type" onSubmit={e=>{e.preventDefault();if(c?.submitTyped(typed))setTyped('');}}>
    <label htmlFor="pwj-typed">Type the verse from memory</label>
    <textarea id="pwj-typed" rows={3} value={typed} onChange={e=>setTyped(e.target.value)} autoComplete="off" spellCheck={false}/>
    <button type="submit" className="pwj-primary">Check</button>
   </form>}
   {speechMode==='persistent'&&!typing&&!tap&&phase==='listening'&&<button type="button" className="pwj-link pwj-finished" onClick={()=>captureRef.current?.finishTurn()}>Finished? Tap here (optional)</button>}

   <div className="pwj-dock" role="group" aria-label="Practice controls">
    {phase==='paused'?<button type="button" className="pwj-primary" onClick={()=>{if(view?.inputMode!=='typing'){if(speechMode==='persistent')openMic();else holdAudioSession();}c?.resume();}}>Resume</button>:<button type="button" onClick={()=>c?.pause()}>Pause</button>}
    <button type="button" onClick={()=>s.muted?c?.unmute():c?.mute()} aria-pressed={s.muted}>{s.muted?'Unmute':'Mute'}<span className="pwj-sr"> Jeremiah</span></button>
    <button type="button" onClick={()=>c?.skip()}>Skip<span className="pwj-sr"> verse</span></button>
    {speechMode!=='typing'&&<button type="button" onClick={()=>typing?c?.useVoice():c?.useTyping()}>{typing?(view.voiceError?'Try voice again':'Use voice'):'Type'}<span className="pwj-sr">{typing?'':' instead'}</span></button>}
   </div>
  </section>}

  <footer className="pwj-foot">
   {ownerDiag}
   <button type="button" className="pwj-link" onClick={()=>{clearProgress(storage());setProgress(loadProgress(storage()));}}>Clear practice progress on this device</button>
  </footer>
 </main>;
}

function StandardTopics({study,onPick,active}){
 const [open,setOpen]=useState(null);
 const topic=study.topics.find(t=>t.id===open);
 return <div className="pwj-study">
  <h3>{study.title}</h3>
  <ul className="pwj-chips" aria-label={study.title+' standards'}>
   {study.topics.map(t=><li key={t.id}><button type="button" aria-expanded={open===t.id} onClick={()=>setOpen(open===t.id?null:t.id)}><b>{t.id}</b> {t.title}{t.lesson&&<span className="pwj-badge">Lesson</span>}</button></li>)}
  </ul>
  {topic&&<ul className="pwj-passages" aria-label={topic.id+' passages'}>
   {topic.passages.map(p=><li key={p.reference}><button type="button" aria-current={active===p.reference||undefined} onClick={()=>onPick(p)}>
    <span className="pwj-pref">{p.reference}</span>{p.why&&<span className="pwj-why">{p.why}</span>}
   </button></li>)}
  </ul>}
 </div>;
}

function PassagePreview({preview,onStart,onClose}){
 return <section className="pwj-panel pwj-preview" aria-live="polite" aria-labelledby="pwj-preview-title">
  <p className="pwj-kicker">Passage</p>
  <h2 id="pwj-preview-title">{preview.reference}</h2>
  {preview.status==='loading'&&<p className="pwj-muted">Loading the KJV text…</p>}
  {preview.status==='error'&&<p className="pwj-error" role="alert">{preview.error}</p>}
  {preview.status==='ready'&&<>
   <blockquote className="pwj-verse pwj-verse-paper">{preview.item.kjvText}</blockquote>
   <div className="pwj-row">
    <button type="button" className="pwj-primary" onClick={()=>onStart(false)}>Say it with Jeremiah</button>
    <button type="button" className="pwj-quiet" onClick={()=>onStart(true)}>Type instead</button>
   </div>
  </>}
  <button type="button" className="pwj-link" onClick={onClose}>Close</button>
 </section>;
}

// Book, chapter and verse range from the KJV source; the verse lists come
// from the loaded chapter, so only verses that exist can be chosen.
function ChoosePassage({onPreview,onClose}){
 const [bookId,setBookId]=useState('');
 const [chapter,setChapter]=useState('');
 const [verses,setVerses]=useState(null); // null | 'loading' | {error} | [{verse,text}]
 const [from,setFrom]=useState('');
 const [to,setTo]=useState('');
 const book=BIBLE_BOOKS.find(b=>String(b.bookId)===bookId);
 const seq=useRef(0);
 // Loads in the change handler (not an effect), so a stale load never wins.
 const pick=(nextBookId,nextChapter)=>{
  const id=++seq.current;
  setBookId(nextBookId);setChapter(nextChapter);setVerses(null);setFrom('');setTo('');
  const b=BIBLE_BOOKS.find(x=>String(x.bookId)===nextBookId);
  if(!b||!nextChapter)return;
  setVerses('loading');
  loadBibleChapter('kjv',b,Number(nextChapter)).then(d=>{if(id===seq.current)setVerses(d.verses);},()=>{if(id===seq.current)setVerses({error:'The KJV text for this passage can’t be loaded on this build right now (the connection, or a build that serves only lesson chapters). Lesson verses still work.'});});
 };
 const list=Array.isArray(verses)?verses:[];
 const end=to||from;
 let problem=null;
 if(list.length&&from){try{passageItem({book,chapter:Number(chapter),from:Number(from),to:Number(end),verses:list});}catch(e){problem=e.message;}}
 return <form className="pwj-picker" onSubmit={e=>{e.preventDefault();if(book&&from&&!problem)onPreview({book,chapter:Number(chapter),from:Number(from),to:Number(end)});}}>
  <p className="pwj-kicker">Choose your own Scripture · KJV</p>
  <div className="pwj-fields">
   <label>Book<select value={bookId} onChange={e=>pick(e.target.value,'')}>
    <option value="">Choose…</option>
    {['OT','NT'].map(t=><optgroup key={t} label={t==='OT'?'Old Testament':'New Testament'}>{BIBLE_BOOKS.filter(b=>b.testament===t).map(b=><option key={b.bookId} value={b.bookId}>{b.name}</option>)}</optgroup>)}
   </select></label>
   <label>Chapter<select value={chapter} disabled={!book} onChange={e=>pick(bookId,e.target.value)}>
    <option value="">–</option>{book&&Array.from({length:book.chapters},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}
   </select></label>
   <label>From verse<select value={from} disabled={!list.length} onChange={e=>{setFrom(e.target.value);if(to&&Number(to)<Number(e.target.value))setTo('');}}>
    <option value="">–</option>{list.map(v=><option key={v.verse} value={v.verse}>{v.verse}</option>)}
   </select></label>
   <label>To verse<select value={to} disabled={!from} onChange={e=>setTo(e.target.value)}>
    <option value="">(just {from||'one'})</option>{list.filter(v=>v.verse>Number(from)&&v.verse<Number(from)+PASSAGE_LIMITS.maxVerses).map(v=><option key={v.verse} value={v.verse}>{v.verse}</option>)}
   </select></label>
  </div>
  {verses==='loading'&&<p className="pwj-muted">Loading the KJV chapter…</p>}
  {verses?.error&&<p className="pwj-error" role="alert">{verses.error}</p>}
  {problem&&<p className="pwj-error" role="alert">{problem}</p>}
  <p className="pwj-muted">Up to {PASSAGE_LIMITS.maxVerses} verses in a row, short enough to say in one answer.</p>
  <div className="pwj-row">
   <button type="submit" className="pwj-primary" disabled={!book||!from||Boolean(problem)}>Preview passage</button>
   <button type="button" className="pwj-quiet" onClick={onClose}>Cancel</button>
  </div>
 </form>;
}

function Header({live=false,onStop=null}){
 return <header className="pwj-head">
  <div className="pwj-brand"><span className="pwj-monogram" aria-hidden="true">J</span><span>JEREMIAH<small>Practice · Prototype</small></span></div>
  {onStop?<button type="button" className="pwj-stop" onClick={onStop}>Stop</button>:null}
  {!live&&<h1 className="pwj-title">Practice with Jeremiah</h1>}
 </header>;
}
