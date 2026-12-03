import {useEffect,useRef,useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {createVoicePreviewClient,latencySummary} from './voicePreviewClient.js';
import {createTurnDetector,rms} from './handsFree.js';
import {createOwnerPasskeyClient,passkeySupported} from './ownerPasskeyClient.js';
import './JeremiahLiveMock.css';

// "Talk with Jeremiah": owner-only, adult spoken conversation (assignments
// #81 7383683310, 7384207221; hands-free #81 7390915920). Reachable only at
// #live-voice in preview builds (liveRoute.js), linked from Ask Jeremiah.
// Hands-free: after Start, the microphone listens; a turn starts when the
// learner speaks and is sent after a short silence (handsFree.js). Speaking
// while Jeremiah talks interrupts him. Mute stops listening; End stops the
// microphone. Every word Jeremiah speaks was approved by the server's safety
// gate before his voice was generated. Nothing is stored.
const REASONS={
 'not-ready':'The server is not ready for a real conversation yet.',
 'owner-only':'Only the signed-in owner can use this preview.',
 'trial_ceiling':'The preview’s trial budget is used up.',
 'session':'The session expired. Start again.',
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
const MP4='audio/mp4';
const nowMs=()=>performance.now();
// Plays only audio the server returned for the current turn. stream() uses
// Media Source Extensions (ManagedMediaSource on iOS 17.1+) so playback
// starts on the first approved bytes; without MSE it buffers the same bytes
// and plays them when the stream ends.
function browserPlayer(){
 let audio=null,url=null;
 const stop=()=>{if(audio){audio.pause();audio.onplaying=null;audio=null;}if(url){URL.revokeObjectURL(url);url=null;}};
 const onceOnPlaying=(el,fn)=>{let once=false;el.onplaying=()=>{if(!once){once=true;fn();}};};
 function play(bytes,{onPlaying}){stop();url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));audio=new Audio(url);onceOnPlaying(audio,onPlaying);return audio.play().catch(()=>{});}
 function stream({onPlaying}){
  const MS=typeof window!=='undefined'?(window.ManagedMediaSource||window.MediaSource):null;
  if(!MS||!MS.isTypeSupported?.('audio/mpeg')){const parts=[];return {push:b=>parts.push(b),end:()=>{if(parts.length){const n=parts.reduce((a,p)=>a+p.length,0),all=new Uint8Array(n);let o=0;for(const p of parts){all.set(p,o);o+=p.length;}play(all,{onPlaying});}}};}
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
 return {stop,play,stream,isPlaying};
}

export default function JeremiahVoicePreview(){
 const [phase,setPhase]=useState('checking');
 const [status,setStatus]=useState(null);
 const [lines,setLines]=useState([]);
 const [error,setError]=useState('');
 const [stats,setStats]=useState(null);
 const [results,setResults]=useState([]);
 const [muted,setMuted]=useState(false);
 const [hearing,setHearing]=useState(false);
 const client=useRef(null),player=useRef(null),stream=useRef(null),rec=useRef(null),mic=useRef(null),mutedRef=useRef(false),phaseRef=useRef('checking');
 const canRecord=typeof window!=='undefined'&&typeof window.MediaRecorder!=='undefined'&&window.MediaRecorder.isTypeSupported?.(MP4);
 const go=p=>{phaseRef.current=p;setPhase(p);};

 function emit(e){
  if(e.type==='thinking')go('thinking');
  if(e.type==='talking')go('listening');
  if(e.type==='answer'){setLines(l=>[...l,...(e.entry.heard?[{who:'you',text:e.entry.heard}]:[]),...(e.entry.captions?[{who:'jeremiah',text:e.entry.captions,decision:e.entry.decision}]:[])]);if(phaseRef.current!=='listening')go('ready');}
  if(e.type==='onset'){if(phaseRef.current!=='listening')go('speaking');setStats(latencySummary(client.current.results()));}
  if(e.type==='answer'||e.type==='onset'||e.type==='discarded')setResults(client.current.results());
  if(e.type==='error'){setError(REASONS[e.reason]||'Something went wrong ('+e.reason+').');if(phaseRef.current!=='listening')go('ready');}
  if(e.type==='ended')go('ended');
 }
 // Password-free owner check (passkey); shown only where the server offers it.
 const [owner,setOwner]=useState(null);
 const [ownerBusy,setOwnerBusy]=useState(false);
 const [pendingFp,setPendingFp]=useState('');
 const passkey=useRef(null);
 function refresh(){
  return Promise.all([passkey.current.status().catch(()=>({available:false})),client.current.status()])
   .then(([o,s])=>{setOwner(o);setStatus(s);go(s.status===200&&s.available?'idle':'unavailable');}).catch(()=>go('unavailable'));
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
 },[]);

 // ---- recording: one MediaRecorder per turn, started at the first voiced frame (pre-roll) ----
 function beginRecording(){
  if(rec.current||!stream.current)return;
  const chunks=[];const r=new MediaRecorder(stream.current,{mimeType:MP4});
  r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  r.onstop=()=>{if(r.keep){const speechEnd=nowMs();client.current.submit(new Blob(chunks,{type:MP4}),{speechEnd,recordingMs:r.ms});}};
  r.keep=false;r.ms=0;r.start();rec.current=r;
 }
 function finishRecording(keep,ms=0){const r=rec.current;rec.current=null;if(!r)return;r.keep=keep;r.ms=ms;if(r.state!=='inactive')r.stop();}

 // ---- microphone level loop -> turn detector ----
 function startListening(){
  const Ctx=window.AudioContext||window.webkitAudioContext;
  const ctx=new Ctx();ctx.resume?.();
  const src=ctx.createMediaStreamSource(stream.current);
  const an=ctx.createAnalyser();an.fftSize=1024;src.connect(an);
  const buf=new Float32Array(an.fftSize);const det=createTurnDetector();
  const id=setInterval(()=>{
   if(mutedRef.current||phaseRef.current==='ended')return;
   an.getFloatTimeDomainData(buf);
   const e=det.frame(rms(buf),nowMs(),{jeremiahSpeaking:player.current.isPlaying()});
   if(!e)return;
   if(e.type==='pending')beginRecording();
   else if(e.type==='cancel'){finishRecording(false);}
   else if(e.type==='start'){setHearing(true);client.current.beginTalking();}
   else if(e.type==='end'){setHearing(false);finishRecording(true,e.durationMs);}
   else if(e.type==='discard'){setHearing(false);finishRecording(false);if(phaseRef.current==='listening')go('ready');}
  },20);
  mic.current={ctx,id,det};
 }
 function stopListening(){
  finishRecording(false);
  if(mic.current){clearInterval(mic.current.id);mic.current.ctx.close?.().catch?.(()=>{});mic.current=null;}
  stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setHearing(false);
 }

 async function start(){
  setError('');
  try{stream.current=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}
  catch{setError('Microphone permission is needed for a voice conversation.');return;}
  go('thinking');
  startListening();
  await client.current.open();
 }
 function toggleMute(){
  const m=!mutedRef.current;mutedRef.current=m;setMuted(m);
  if(m){finishRecording(false);mic.current?.det.reset();setHearing(false);if(phaseRef.current==='listening')go('ready');}
 }
 function end(){stopListening();client.current.end();}

 const ownerTest=status?.acceptance?.mode==='owner-private-test';
 const statusText=muted&&!['idle','ended'].includes(phase)?'Microphone muted. Tap Unmute to talk.':{idle:'Ready when you are.',listening:'Listening…',thinking:'Jeremiah is preparing an answer…',speaking:'Jeremiah is speaking. Just talk to interrupt.',ready:'Listening. Ask your question.',ended:'Conversation ended.'}[phase];
 return <div className="jl">
  <header className="jl-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">{ownerTest?'Owner private test':'Owner voice preview'}</span></div>
   <a className="jl-back" href="#askJeremiah" onClick={()=>{end();}}>← Ask Jeremiah</a>
   <h1>Talk with Jeremiah</h1>
   <p>A spoken conversation about the Shema (Deuteronomy 6:4, KJV). Just talk: Jeremiah listens, answers, and you can interrupt him. Adult owner trial; not graded; nothing is stored.</p>
  </header>
  <main className="jl-body">
   <p className="jl-mock-note" role="note"><strong>Controlled speech.</strong> Jeremiah’s every sentence is checked and approved by the server before his voice is generated. Off-topic questions get one short redirect.{ownerTest&&<> <strong>Not independently accepted yet:</strong> this is the owner’s private test (until {new Date(status.acceptance.ownerPrivateTest.expiresAt).toLocaleDateString()}).</>}</p>
   {phase==='checking'&&<p className="jl-hint" role="status">Checking whether the preview is switched on…</p>}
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
    {status?.ledger&&<p className="jl-hint">Trial spend so far: ${status.ledger.usd.toFixed(2)} of ${status.caps?.usd?.toFixed(2)} ({status.ledger.attempts} provider calls).</p>}
   </section>}
   {phase!=='checking'&&phase!=='unavailable'&&<section className={'jl-stage jl-phase-'+phase} aria-label="Conversation">
    <VoicePresence mood={muted&&phase!=='speaking'?'paused':phase==='speaking'?'speaking':(phase==='listening'||hearing)?'listening':phase==='thinking'?'thinking':phase==='ended'?'paused':phase==='ready'?'listening':'tap'}/>
    <p className="jl-status" role="status" aria-live="polite">{statusText}</p>
    {!canRecord&&<p className="jl-hint">This browser can’t record MP4 audio. Use Safari or a current Chrome.</p>}
    <div className="jl-controls">
     {phase==='idle'&&<button type="button" className="jl-primary" disabled={!canRecord} onClick={start}>Start conversation</button>}
     {['ready','speaking','listening','thinking'].includes(phase)&&<button type="button" className="jl-primary" aria-pressed={muted} onClick={toggleMute}>{muted?'Unmute':'Mute'}</button>}
     {phase!=='idle'&&phase!=='ended'&&<button type="button" className="jl-end" onClick={end}>End</button>}
    </div>
    {error&&<p className="jl-hint" role="alert">{error}</p>}
   </section>}
   {lines.length>0&&<section className="jl-card jl-captions" aria-label="Captions">
    <p className="jl-eyebrow">Captions <span>(exactly the approved text)</span></p>
    <ol>{lines.map((c,i)=><li key={i} className={'jl-line jl-'+c.who}><span className="jl-who">{c.who==='you'?'You (as heard)':'Jeremiah'}</span><span className="jl-text">{c.text}</span>{c.decision&&<span className="jl-source">{c.decision}</span>}</li>)}</ol>
   </section>}
   {results.some(r=>r.server)&&<details className="jl-card" aria-label="Response timing">
    <summary className="jl-eyebrow">Measured response time (real calls)</summary>
    {stats&&<p className="jl-hint">End of turn detected → first audio: p50 {stats.p50} ms · p90 {stats.p90} ms · p95 {stats.p95} ms · n={stats.n}. Add about 0.85 s of silence detection.</p>}
    <ol className="jl-timing">{results.filter(r=>r.turnId>0).map(r=><li key={r.turnId}><strong>Turn {r.turnId}</strong> · {r.decision} · {r.endToEndMs!=null?r.endToEndMs+' ms to audio':'no audio'}{r.server?.marks&&<span> · server: transcript {r.server.marks.transcriptFinal??'–'} · authorized {r.server.marks.authorized??'–'} · first TTS bytes {r.server.marks.ttsFirstBytes??'–'} · ready {r.server.marks.responseReady??'–'} ms{r.server.scriptCache==='hit'?' (cached script)':''}</span>}</li>)}</ol>
   </details>}
  </main>
 </div>;
}
