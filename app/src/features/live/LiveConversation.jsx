import {useEffect,useRef,useState} from 'react';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {createVoicePreviewClient,latencySummary,trialReport} from './voicePreviewClient.js';
import {createTurnDetector,endSilenceForSurface,rms} from './handsFree.js';
import {createOwnerPasskeyClient,passkeySupported} from './ownerPasskeyClient.js';
import {startAskVoiceCapture} from './askVoiceCapture.js';
import {surfaceOffered} from './liveSurfaces.js';
import './JeremiahLiveMock.css';

// The gated, server-authorized "Talk with Jeremiah" conversation, reusable on
// every surface (assignment #81 7412625248; brief #91 7412509786): Ask
// Jeremiah (#live-voice), Lessons (OG1LessonPlayer) and Scripture Practice.
// `surface` is sent when the session opens; the SERVER validates it, narrows
// what Jeremiah may teach to it, applies the lesson-assessment and practice
// recall holds, and seals it into the session. A surface the server does not
// publish stays unavailable here: there is no fallback to unrestricted voice.
//
// Hands-free (#81 7390915920): after Start, the microphone listens; a turn
// starts when the learner speaks and is sent after a short silence
// (handsFree.js). Speaking while Jeremiah talks interrupts him. Mute stops
// listening; End stops the microphone. Typing is always optional: a typed
// turn goes into the SAME gated session (same authorizer, same approved
// speech). If the microphone is unavailable the conversation continues by
// typing and the learner can try voice again. Every word Jeremiah speaks was
// approved by the server's safety gate before his voice was generated.
// Nothing is stored.
const REASONS={
 'not-ready':'The server is not ready for a real conversation yet.',
 'owner-only':'Only the signed-in owner can use this preview.',
 'trial_ceiling':'The preview’s trial budget is used up.',
 'session':'The session expired. Start again.',
 'surface-unavailable':'Live conversation isn’t available here.',
 'too-long':'That recording ran long. Could you try the question in two parts?',
 'typed-text':'That message is empty or too long (500 characters at most).',
};
const BLOCKERS={
 'safety-scripts-unreviewed':'Safety and redirect wording not yet approved by the owner',
 'no-independent-safety-acceptance':'Independent safety acceptance not yet recorded',
 'no-api-key':'Provider key not configured',
 'no-teacher-model':'Teacher model not configured',
 'no-transcription-price':'Verified speech-recognition price missing',
 'no-tts-price':'Verified voice price missing',
 'no-teacher-price':'Verified teacher price missing',
 'no-signing-secret':'Session signing not configured',
 'paid-not-approved':'Owner paid-trial approval not yet recorded',
 'approval-expired':'The owner’s paid-trial approval has expired',
 'approval-no-expiry':'The paid-trial approval has no expiry',
 'voice-unverified':'Marin voice compatibility not yet verified',
 'voice-not-allowed':'Configured voice is not approved',
 'voice-not-approved':'Configured voice differs from the approved voice',
 'voice-rejected':'The provider rejected the Marin voice; voice is stopped',
 'pricing-unverified':'Verified prices not yet recorded in the approval',
 'budget-exceeds-approval':'Budget setting is above the approved $3 cap',
 'teacher-model-not-approved':'Teacher model differs from the approved model',
 'owner-test-expired':'The owner’s private-test authorization has expired',
};
const MP4='audio/mp4;codecs=mp4a.40.2';
const nowMs=()=>performance.now();
// Plays only audio the server returned for the current turn. stream() uses
// Media Source Extensions (ManagedMediaSource on iOS 17.1+) so playback
// starts on the first approved bytes; without MSE it buffers the same bytes
// and plays them when the stream ends.
function browserPlayer(){
 const onIOS=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const reusable=onIOS?new Audio():null;
 let audio=null,url=null,generation=0;
 function prepare(){
  if(!reusable)return;
  stop();
  // Unlock the same audio element during the user's Start gesture.
  audio=reusable;
  audio.src='data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
  audio.play().catch(()=>{});
 }
 const stop=()=>{generation++;if(audio){audio.pause();audio.onplaying=null;audio=null;}if(url){URL.revokeObjectURL(url);url=null;}};
 const onceOnPlaying=(el,fn)=>{let once=false;el.onplaying=()=>{if(!once){once=true;fn();}};};
 function play(bytes,{onPlaying}){stop();url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));audio=reusable||new Audio();audio.src=url;onceOnPlaying(audio,onPlaying);return audio.play().catch(()=>{});}
 function stream({onPlaying}){
  const MS=typeof window!=='undefined'?(window.ManagedMediaSource||window.MediaSource):null;
  if(onIOS||!MS||!MS.isTypeSupported?.('audio/mpeg')){const parts=[];const streamGeneration=generation;return {push:b=>parts.push(b),end:()=>{if(parts.length&&streamGeneration===generation){const n=parts.reduce((a,p)=>a+p.length,0),all=new Uint8Array(n);let o=0;for(const p of parts){all.set(p,o);o+=p.length;}play(all,{onPlaying});}}};}
  stop();
  const ms=new MS(),el=new Audio();el.disableRemotePlayback=true;url=URL.createObjectURL(ms);el.src=url;audio=el;onceOnPlaying(el,onPlaying);
  const queue=[];let sb=null,ended=false;
  const pump=()=>{if(audio!==el||!sb||sb.updating)return;if(queue.length){try{sb.appendBuffer(queue.shift());}catch{/* dropped */}}else if(ended&&ms.readyState==='open'){try{ms.endOfStream();}catch{/* closed */}}};
  ms.addEventListener('sourceopen',()=>{try{sb=ms.addSourceBuffer('audio/mpeg');sb.addEventListener('updateend',pump);pump();}catch{/* unsupported */}});
  el.play().catch(()=>{});
  return {push(b){if(audio===el){queue.push(b);pump();}},end(){ended=true;pump();}};
 }
 // True while Jeremiah's approved audio is audibly playing (echo guard).
 const isPlaying=()=>Boolean(audio&&!audio.paused&&!audio.ended&&audio.currentTime>0);
 return {prepare,stop,play,stream,isPlaying};
}

const ASK_STARTERS=['I’ve been wondering about…','Could we talk about…'];
const ASK_FOLLOW_UPS=['Where does that come from?','Why does that matter?'];

const SURFACE_OFF={
 lesson:'Live conversation isn’t available for this lesson yet. Keep going with the lesson; your typed answers work as usual.',
 practice:'Live conversation isn’t available for this passage yet. Practice works as usual by voice or typing.',
 ask:'Live conversation isn’t available here yet. Typing to Ask Jeremiah always works.',
};
export default function LiveConversation({surface={kind:'ask'},compact=false,onStatus}){
 const [phase,setPhase]=useState('checking');
 const [status,setStatus]=useState(null);
 const [lines,setLines]=useState([]);
 const [error,setError]=useState('');
 const [stats,setStats]=useState(null);
 const [results,setResults]=useState([]);
 const [muted,setMuted]=useState(false);
 const [hearing,setHearing]=useState(false);
 // Voice off for this conversation (no microphone, permission refused, the
 // device stopped, or this browser can't record): typing carries on.
 const [voiceOff,setVoiceOff]=useState('');
 const [typed,setTyped]=useState('');
 // Owner trial evidence (#81 7414709458): counts and timings only, copied by hand.
 const [reportNote,setReportNote]=useState('');
 const [usageBusy,setUsageBusy]=useState(false);
 const [usageError,setUsageError]=useState('');
 async function refreshUsage(){
  const active=client.current;
  setUsageBusy(true);setUsageError('');
  try{
   const next=await active.status();
   if(active!==client.current)return;
   if(next.status===200&&next.ledger)setStatus(next);
   else setUsageError('Trial usage is unavailable. Reload the preview and verify your passkey to try again.');
  }catch{
   if(active===client.current)setUsageError('Trial usage could not be loaded. Try refreshing it again.');
  }finally{setUsageBusy(false);}
 }
 function copyTrialReport(){
  const report=trialReport(client.current?.results()||[],{userAgent:navigator.userAgent,interruptions:client.current?.interruptions?.()||[],at:new Date().toISOString()});
  const text=JSON.stringify(report);
  window.__jeremiahTrialReport=report;
  if(!navigator.clipboard?.writeText){setReportNote(text);return;}
  navigator.clipboard.writeText(text).then(()=>setReportNote('Trial report copied. Paste it into #81.'),()=>setReportNote(text));
 }
 const client=useRef(null),player=useRef(null),stream=useRef(null),rec=useRef(null),mic=useRef(null),mutedRef=useRef(false),phaseRef=useRef('checking'),typedRef=useRef(null);
 const openingRef=useRef(false);
 const canRecord=typeof window!=='undefined'&&typeof window.MediaRecorder!=='undefined'&&window.MediaRecorder.isTypeSupported?.(MP4);
 const go=p=>{phaseRef.current=p;setPhase(p);};
 const surfaceKey=JSON.stringify(surface||{kind:'ask'});
 const silenceSettings=endSilenceForSurface(surface?.kind||'ask');

 function emit(e){
  if(e.type==='thinking')go('thinking');
  if(e.type==='talking')go('listening');
  if(e.type==='answer'){setLines(l=>[...l,...(e.entry.heard?[{who:'you',text:e.entry.heard}]:[]),...(e.entry.captions?[{who:'jeremiah',text:e.entry.captions,decision:e.entry.decision,verseReferences:e.entry.verseReferences}]:[])]);if(phaseRef.current!=='listening')go('ready');}
  if(e.type==='onset'){if(phaseRef.current!=='listening')go('speaking');setStats(latencySummary(client.current.results()));}
  if(e.type==='answer'||e.type==='onset'||e.type==='discarded')setResults(client.current.results());
  if(e.type==='error'){
   if(e.reason==='surface-unavailable'){stopListening();go('surface-off');return;}
   if(e.reason==='duration-unverified'){stopListening();setVoiceOff('Jeremiah could not read this microphone recording. You can type your question or try voice again.');go('ready');return;}
   setError(REASONS[e.reason]||'Something went wrong ('+e.reason+').');
   if(e.turnId===undefined&&phaseRef.current==='thinking'){stopListening();go('idle');return;}
   if(phaseRef.current!=='listening')go('ready');
  }
  if(e.type==='ended')go('ended');
 }
 // Password-free owner check (passkey); shown only where the server offers it.
 const [owner,setOwner]=useState(null);
 const [ownerBusy,setOwnerBusy]=useState(false);
 const [pendingFp,setPendingFp]=useState('');
 const passkey=useRef(null);
 function refresh(){
  return Promise.all([passkey.current.status().catch(()=>({available:false})),client.current.status()])
   .then(([o,s])=>{setOwner(o);setStatus(s);onStatus?.(s);go(s.status===200&&s.available?(surfaceOffered(s,surface)?'idle':'surface-off'):'unavailable');}).catch(()=>go('unavailable'));
 }
 async function ownerStep(kind){
  setOwnerBusy(true);setError('');
  try{const r=await (kind==='enroll'?passkey.current.enroll():passkey.current.verify());if(r?.pending&&r.fingerprint)setPendingFp(r.fingerprint);await refresh();}
  catch(e){setError(e?.name==='NotAllowedError'?'Passkey check was cancelled.':'Passkey check failed ('+(e?.reason||e?.name||'error')+').');}
  finally{setOwnerBusy(false);}
 }
 useEffect(()=>{
  player.current=browserPlayer();
  client.current=createVoicePreviewClient({player:player.current,emit});
  passkey.current=createOwnerPasskeyClient();
  refresh();
  return ()=>{stopListening();client.current?.end();};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[surfaceKey]);

 // ---- recording: one MediaRecorder per turn, started at the first voiced frame (pre-roll) ----
 function beginRecording(){
  if(rec.current||!stream.current)return;
  const chunks=[];const r=new MediaRecorder(stream.current,{mimeType:MP4});
  r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  r.onstop=()=>{if(r.keep){const speechEnd=Number.isFinite(r.speechEnd)?r.speechEnd:nowMs();client.current.submit(new Blob(chunks,{type:MP4}),{speechEnd,recordingMs:r.ms});}};
  r.keep=false;r.ms=0;r.speechEnd=null;r.start();rec.current=r;
 }
 function finishRecording(keep,ms=0,speechEnd=null){const r=rec.current;rec.current=null;if(!r)return;r.keep=keep;r.ms=ms;r.speechEnd=speechEnd;if(r.state!=='inactive')r.stop();}

 // ---- microphone level loop -> turn detector ----
 function startListening(){
  if(surface?.kind==='ask'&&status?.acceptance?.mode==='owner-private-test'){
   mic.current=startAskVoiceCapture({
    stream:stream.current,
    isPlaying:()=>player.current.isPlaying(),
    suspended:()=>mutedRef.current||openingRef.current||phaseRef.current==='ended',
    onStart:()=>{setError('');setHearing(true);client.current.beginTalking();},
    onTurn:(blob,timing)=>{
     if(!timing.superseded)setHearing(false);
     client.current.submit(blob,timing).catch(()=>{
      if(timing.superseded)return;
      setError('The connection dropped. Could you try again?');
      go('ready');
     });
    },
    onRetry:message=>{setHearing(false);setError(message);go('ready');},
    onFault:()=>{stopListening();setVoiceOff('The microphone stopped. You can type or try voice again.');go('ready');},
   });
   return;
  }
  const Ctx=window.AudioContext||window.webkitAudioContext;
  const ctx=new Ctx();ctx.resume?.();
  const src=ctx.createMediaStreamSource(stream.current);
  const an=ctx.createAnalyser();an.fftSize=1024;src.connect(an);
  const buf=new Float32Array(an.fftSize);const det=createTurnDetector(silenceSettings);
  const id=setInterval(()=>{
   if(mutedRef.current||openingRef.current||phaseRef.current==='ended')return;
   an.getFloatTimeDomainData(buf);
   const e=det.frame(rms(buf),nowMs(),{jeremiahSpeaking:player.current.isPlaying()});
   if(!e)return;
   if(e.type==='pending')beginRecording();
   else if(e.type==='cancel'){finishRecording(false);}
   else if(e.type==='start'){setHearing(true);client.current.beginTalking();}
   else if(e.type==='end'){setHearing(false);finishRecording(true,e.durationMs,e.lastVoiceAt);}
   else if(e.type==='discard'){setHearing(false);finishRecording(false);if(phaseRef.current==='listening')go('ready');}
  },20);
  mic.current={ctx,id,det};
 }
 function stopListening(){
  finishRecording(false);
  if(mic.current){
   if(mic.current.stop)mic.current.stop();
   else{clearInterval(mic.current.id);mic.current.ctx.close?.().catch?.(()=>{});}
   mic.current=null;
  }
  stream.current?.getTracks().forEach(t=>{t.onended=null;t.stop();});stream.current=null;setHearing(false);
 }
 // Microphone for this conversation. On failure voice is off and typing
 // continues; the learner can try again at any time.
 async function openMic(){
  if(!canRecord){setVoiceOff('This browser can’t record audio for Jeremiah. Type to him below, or use Safari or a current Chrome.');return false;}
  try{stream.current=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}
  catch{setVoiceOff('The microphone isn’t available, so voice is off. Type to Jeremiah below, or allow the microphone and try voice again.');return false;}
  stream.current.getAudioTracks?.().forEach(t=>{t.onended=()=>{stopListening();setVoiceOff('The microphone stopped. Type to Jeremiah below, or try voice again.');};});
  setVoiceOff('');
  try{startListening();return true;}
  catch{stopListening();setVoiceOff('The microphone could not start. You can type or try voice again.');return false;}
 }
 async function start({voice=true}={}){
  if(openingRef.current)return;
  openingRef.current=true;
  try{
   if(voice)player.current.prepare();
   setError('');setLines([]);setResults([]);setStats(null);mutedRef.current=false;setMuted(false);
   const voiceReady=voice?await openMic():false;
   if(!voice)setVoiceOff('Voice is off for this conversation. You can turn it on at any time.');
   go('thinking');
   await client.current.open(surface,{textOnly:!voiceReady});
  }finally{openingRef.current=false;}
 }
 async function retryVoice(){player.current.prepare();setError('');if(await openMic()&&phaseRef.current==='ready')go('ready');}
 function toggleMute(){
  const m=!mutedRef.current;mutedRef.current=m;setMuted(m);
  if(m){finishRecording(false);mic.current?.det?.reset();mic.current?.cancel?.();setHearing(false);if(phaseRef.current==='listening')go('ready');}
 }
 function end(){stopListening();client.current.end();}
 function sendTyped(e){
  e?.preventDefault?.();
  const t=typed.trim();if(!t)return;
  setTyped('');submitText(t);
 }
 function submitText(text){
  finishRecording(false);mic.current?.det?.reset();mic.current?.cancel?.();setHearing(false);
  setError('');client.current.submitText(text);
 }

 const isAsk=(surface?.kind||'ask')==='ask';
 const lastDecision=lines.at(-1)?.decision;
 const showStarters=isAsk&&['ready','speaking'].includes(phase)&&!typed&&!error
  &&(!lastDecision||['opening-greeting','social','teach'].includes(lastDecision));
 const starters=lastDecision==='teach'?ASK_FOLLOW_UPS:ASK_STARTERS;
 const safetyReply=lastDecision==='safety'||lastDecision==='safety-continue';
 const ownerTest=status?.acceptance?.mode==='owner-private-test';
 const live=['ready','speaking','listening','thinking'].includes(phase);
 const listeningLabel=voiceOff?'Type your question below.':isAsk?'I’m listening.':'Listening. Ask your question.';
 const statusText=muted&&!['idle','ended'].includes(phase)?'Microphone muted. Tap Unmute to talk, or type.':{idle:'Ready when you are.',listening:'Listening…',thinking:'Jeremiah is preparing an answer…',speaking:voiceOff?'Jeremiah is speaking. Type to interrupt.':'Jeremiah is speaking. Just talk to interrupt.',ready:listeningLabel,ended:'Conversation ended.'}[phase];
 return <div className={'jl-conversation'+(compact?' is-compact':'')} data-surface={surface?.kind||'ask'} data-phase={phase}>
  <p className="jl-mock-note" role="note">Jeremiah is an AI Bible teaching tool.{ownerTest&&<> Private owner preview.</>}</p>
  {phase==='checking'&&<p className="jl-hint" role="status">Checking whether the preview is switched on…</p>}
  {phase==='surface-off'&&<section className="jl-card" aria-labelledby="jv-surface-off">
   <p className="jl-eyebrow">Not available here</p>
   <h2 id="jv-surface-off">Voice conversation is off here</h2>
   <p className="jl-hint" data-testid="surface-off">{SURFACE_OFF[surface?.kind]||SURFACE_OFF.ask}</p>
  </section>}
  {phase==='unavailable'&&<section className="jl-card" aria-labelledby="jv-off">
   <p className="jl-eyebrow">Not available</p>
   <h2 id="jv-off">{owner?.available&&!owner.verified?"Owner check needed":"The voice preview is off"}</h2>
   {status?.blockers?.length?<ul>{status.blockers.map(b=><li key={b}>{BLOCKERS[b]||b}</li>)}</ul>:owner?.available&&!owner.verified?<p className="jl-hint">Only the owner can talk here. Confirm it’s you with this device’s passkey (Face ID, Touch ID or device PIN). No password.</p>:<p className="jl-hint">This deployment does not serve the voice preview.</p>}
   {owner?.available&&!owner.verified&&<div className="jl-controls">
    {!passkeySupported()?<p className="jl-hint">This browser can’t use passkeys. Use Safari or a current Chrome.</p>
     :owner.enrolled||owner.approvalSet?<button type="button" className="jl-primary" disabled={ownerBusy} onClick={()=>ownerStep('verify')}>Verify it’s you (passkey)</button>
     :pendingFp?<div className="jl-hint" role="status"><p>Passkey created on this device, but it does nothing until you approve it. Its fingerprint (not a secret) is:</p><p><strong data-testid="owner-fingerprint">{pendingFp}</strong></p><p>In Vercel, set the Preview variable <code>JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT</code> to exactly this fingerprint for this branch, redeploy, then return here and verify.</p></div>
     :owner.enrollOpen?<button type="button" className="jl-primary" disabled={ownerBusy} onClick={()=>ownerStep('enroll')}>Set up owner passkey on this device</button>
     :<p className="jl-hint">Owner passkey setup is closed.</p>}
   </div>}
   {error&&phase==='unavailable'&&<p className="jl-hint" role="alert">{error}</p>}
  </section>}
  {!['checking','unavailable','surface-off'].includes(phase)&&<section className={'jl-stage jl-phase-'+phase} aria-label="Conversation">
   <VoicePresence mood={muted&&phase!=='speaking'?'paused':phase==='speaking'?'speaking':(phase==='listening'||hearing)?'listening':phase==='thinking'?'thinking':phase==='ended'?'paused':phase==='ready'?(voiceOff?'typing':'listening'):'tap'}/>
   <p className="jl-status" role="status" aria-live="polite">{statusText}</p>
   {!canRecord&&phase==='idle'&&<p className="jl-hint">This browser can’t record AAC audio. You can still type to Jeremiah.</p>}
   <div className="jl-controls">
    {(phase==='idle'||phase==='ended')&&<button type="button" className="jl-primary" disabled={!canRecord} onClick={()=>start()}>{phase==='ended'?'Start a new conversation':'Start conversation'}</button>}
    {(phase==='idle'||phase==='ended')&&<button type="button" className="jl-quiet" onClick={()=>start({voice:false})}>Type instead</button>}
    {live&&!voiceOff&&<button type="button" className="jl-primary" aria-pressed={muted} onClick={toggleMute}>{muted?'Unmute':'Mute'}</button>}
    {live&&voiceOff&&canRecord&&<button type="button" className="jl-primary" onClick={retryVoice}>Try voice again</button>}
    {phase!=='idle'&&phase!=='ended'&&<button type="button" className="jl-end" onClick={end}>End</button>}
   </div>
   {live&&safetyReply&&<button type="button" className="jl-quiet" disabled={phase==='thinking'} onClick={()=>submitText('Return to the lesson')}>Return to the lesson</button>}
   {voiceOff&&live&&<p className="jl-hint" role="status" data-testid="voice-off">{voiceOff}</p>}
   {live&&<form className="jl-type" onSubmit={sendTyped} aria-label="Type to Jeremiah">
    {showStarters&&<div className="jl-starters" role="group" aria-label="Suggested things to say">
     {starters.map(starter=><button key={starter} type="button" className="jl-quiet" onClick={()=>{
      setTyped(starter.endsWith('…')?starter.slice(0,-1)+' ':starter);typedRef.current?.focus();
     }}>{starter}</button>)}
    </div>}
    <label htmlFor={'jl-typed-'+(surface?.kind||'ask')}>{voiceOff?'Type to Jeremiah':'Or type to Jeremiah'}</label>
    <div className="jl-type-row">
     <input id={'jl-typed-'+(surface?.kind||'ask')} ref={typedRef} type="text" maxLength={500} autoComplete="off" value={typed} onChange={e=>setTyped(e.target.value)} placeholder="Type a question…"/>
     <button type="submit" className="jl-quiet" disabled={!typed.trim()}>Ask</button>
    </div>
   </form>}
   {error&&<p className="jl-hint" role="alert">{error}</p>}
  </section>}
  {status?.ledger&&status?.caps&&<section className="jl-card" aria-label="Trial usage">
   <p className="jl-eyebrow">Trial usage</p>
   <p className="jl-hint" role="status">
    <strong>{status.ledger.attempts} of {status.caps.attempts}</strong> provider attempts · <strong>${status.ledger.usd} of ${status.caps.usd}</strong> reserved
   </p>
   <button type="button" className="jl-quiet" disabled={usageBusy} onClick={refreshUsage}>{usageBusy?'Checking usage…':'Refresh trial usage'}</button>
   {usageError&&<p className="jl-hint" role="alert">{usageError}</p>}
  </section>}
  {lines.length>0&&<section className="jl-card jl-captions" aria-label="Captions">
   <p className="jl-eyebrow">Captions <span>(exactly the approved text)</span></p>
   <ol>{lines.map((c,i)=><li key={i} className={'jl-line jl-'+c.who}><span className="jl-who">{c.who==='you'?'You (as heard)':'Jeremiah'}</span><span className="jl-text">{c.text}</span>{Boolean(c.verseReferences?.length)&&<span className="jl-hint">Scripture · {c.verseReferences.join(" · ")}</span>}{c.decision&&<span className="jl-source">{c.decision}</span>}</li>)}</ol>
  </section>}
  {results.some(r=>r.server)&&<details className="jl-card" aria-label="Response timing">
   <summary className="jl-eyebrow">Measured response time (real calls)</summary>
   {stats&&<p className="jl-hint">End of speech → first audio: p50 {stats.p50} ms · p90 {stats.p90} ms · p95 {stats.p95} ms · n={stats.n}. Hands-free turns include a brief pause to tell when you’re done speaking.</p>}
   <button type="button" className="jl-quiet" data-testid="copy-trial-report" onClick={copyTrialReport}>Copy trial report</button>
   {reportNote&&<p className="jl-hint" role="status">{reportNote}</p>}
   <ol className="jl-timing">{results.filter(r=>r.turnId>0).map(r=><li key={r.turnId}><strong>Turn {r.turnId}</strong> · {r.decision} · {r.endToEndMs!=null?r.endToEndMs+' ms to audio':'no audio'}{r.server?.marks&&<span> · server: transcript {r.server.marks.transcriptFinal??'–'} · authorized {r.server.marks.authorized??'–'} · first TTS bytes {r.server.marks.ttsFirstBytes??'–'} · ready {r.server.marks.responseReady??'–'} ms{r.server.scriptCache==='hit'?' (cached script)':''}</span>}</li>)}</ol>
  </details>}
 </div>;
}
