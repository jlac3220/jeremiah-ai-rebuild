import {useEffect,useRef,useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {createVoicePreviewClient,latencySummary} from './voicePreviewClient.js';
import './JeremiahLiveMock.css';

// Jeremiah Live voice preview: owner-only, adult, Shema only (assignment #81
// 7383683310). Reachable only at #live-voice in preview builds (liveRoute.js).
// Push to talk: Jeremiah hears nothing until Talk is held, and the recording
// stops when it is released. Every word Jeremiah speaks was approved by the
// server's safety gate before the voice was generated. Nothing is stored.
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
};
const MP4='audio/mp4';
const nowMs=()=>performance.now();
function browserPlayer(){
 let audio=null,url=null;
 const stop=()=>{if(audio){audio.pause();audio.onplaying=null;audio=null;}if(url){URL.revokeObjectURL(url);url=null;}};
 return {stop,play(bytes,{onPlaying}){stop();url=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));audio=new Audio(url);let once=false;audio.onplaying=()=>{if(!once){once=true;onPlaying();}};return audio.play().catch(()=>{});}};
}

export default function JeremiahVoicePreview(){
 const [phase,setPhase]=useState('checking');
 const [status,setStatus]=useState(null);
 const [lines,setLines]=useState([]);
 const [error,setError]=useState('');
 const [stats,setStats]=useState(null);
 const [results,setResults]=useState([]);
 const client=useRef(null),rec=useRef(null),stream=useRef(null),started=useRef(0);
 const canRecord=typeof window!=='undefined'&&typeof window.MediaRecorder!=='undefined'&&window.MediaRecorder.isTypeSupported?.(MP4);

 function emit(e){
  if(e.type==='thinking')setPhase('thinking');
  if(e.type==='talking')setPhase('listening');
  if(e.type==='answer'){setLines(l=>[...l,...(e.entry.heard?[{who:'you',text:e.entry.heard}]:[]),...(e.entry.captions?[{who:'jeremiah',text:e.entry.captions,decision:e.entry.decision}]:[])]);setPhase('ready');}
  if(e.type==='onset'){setPhase('speaking');setStats(latencySummary(client.current.results()));}
  if(e.type==='answer'||e.type==='onset'||e.type==='discarded')setResults(client.current.results());
  if(e.type==='error'){setError(REASONS[e.reason]||'Something went wrong ('+e.reason+').');setPhase('ready');}
  if(e.type==='ended')setPhase('ended');
 }
 useEffect(()=>{
  client.current=createVoicePreviewClient({player:browserPlayer(),emit});
  client.current.status().then(s=>{setStatus(s);setPhase(s.status===200&&s.available?'idle':'unavailable');}).catch(()=>setPhase('unavailable'));
  return ()=>{client.current?.end();stream.current?.getTracks().forEach(t=>t.stop());};
 },[]);

 async function start(){
  setError('');
  try{stream.current=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});}
  catch{setError('Microphone permission is needed for a voice conversation.');return;}
  setPhase('thinking');
  await client.current.open();
 }
 function talkDown(){
  if(!stream.current||rec.current)return;
  client.current.beginTalking();
  const chunks=[];const r=new MediaRecorder(stream.current,{mimeType:MP4});
  r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  r.onstop=()=>{const speechEnd=nowMs();client.current.submit(new Blob(chunks,{type:MP4}),{speechEnd,recordingMs:speechEnd-started.current});};
  started.current=nowMs();r.start();rec.current=r;
  // Hard stop at 15 s (the server refuses longer turns).
  setTimeout(()=>{if(rec.current===r)talkUp();},15000);
 }
 function talkUp(){const r=rec.current;rec.current=null;if(r&&r.state!=='inactive')r.stop();}
 function end(){talkUp();client.current.end();stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;}

 return <div className="jl">
  <header className="jl-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">Owner voice preview</span></div>
   <h1>Jeremiah Live</h1>
   <p>Owner-only spoken conversation about the Shema. Adult trial; not graded; nothing is stored.</p>
  </header>
  <main className="jl-body">
   <p className="jl-mock-note" role="note"><strong>Controlled speech.</strong> Jeremiah’s every sentence is checked and approved by the server before his voice is generated. Off-topic questions get one short redirect.</p>
   {phase==='checking'&&<p className="jl-hint" role="status">Checking whether the preview is switched on…</p>}
   {phase==='unavailable'&&<section className="jl-card" aria-labelledby="jv-off">
    <p className="jl-eyebrow">Not available</p>
    <h2 id="jv-off">The voice preview is off</h2>
    {status?.blockers?.length?<ul>{status.blockers.map(b=><li key={b}>{BLOCKERS[b]||b}</li>)}</ul>:<p className="jl-hint">This deployment does not serve the voice preview.</p>}
    {status?.ledger&&<p className="jl-hint">Trial spend so far: ${status.ledger.usd.toFixed(2)} of ${status.caps?.usd?.toFixed(2)} ({status.ledger.attempts} provider calls).</p>}
   </section>}
   {phase!=='checking'&&phase!=='unavailable'&&<section className={'jl-stage jl-phase-'+phase} aria-label="Conversation">
    <VoicePresence mood={phase==='speaking'?'speaking':phase==='listening'?'listening':phase==='thinking'?'thinking':phase==='ended'?'paused':'tap'}/>
    <p className="jl-status" role="status" aria-live="polite">{{idle:'Ready when you are.',listening:'Listening… release to send.',thinking:'Jeremiah is preparing an answer…',speaking:'Jeremiah is speaking. Hold Talk to interrupt.',ready:'Hold Talk to speak.',ended:'Conversation ended.'}[phase]}</p>
    {!canRecord&&<p className="jl-hint">This browser can’t record MP4 audio. Use Safari or a current Chrome.</p>}
    <div className="jl-controls">
     {phase==='idle'&&<button type="button" className="jl-primary" disabled={!canRecord} onClick={start}>Start conversation</button>}
     {['ready','speaking','listening','thinking'].includes(phase)&&<button type="button" className="jl-primary" onPointerDown={talkDown} onPointerUp={talkUp} onPointerLeave={talkUp} onKeyDown={e=>{if(e.key===' '&&!e.repeat){e.preventDefault();talkDown();}}} onKeyUp={e=>{if(e.key===' '){e.preventDefault();talkUp();}}}>{phase==='listening'?'Release to send':'Hold to talk'}</button>}
     {phase!=='idle'&&phase!=='ended'&&<button type="button" className="jl-end" onClick={end}>End</button>}
    </div>
    {error&&<p className="jl-hint" role="alert">{error}</p>}
   </section>}
   {lines.length>0&&<section className="jl-card jl-captions" aria-label="Captions">
    <p className="jl-eyebrow">Captions <span>(exactly the approved text)</span></p>
    <ol>{lines.map((c,i)=><li key={i} className={'jl-line jl-'+c.who}><span className="jl-who">{c.who==='you'?'You (as heard)':'Jeremiah'}</span><span className="jl-text">{c.text}</span>{c.decision&&<span className="jl-source">{c.decision}</span>}</li>)}</ol>
   </section>}
   {results.some(r=>r.server)&&<section className="jl-card" aria-label="Response timing">
    <p className="jl-eyebrow">Measured response time (real calls)</p>
    {stats&&<p className="jl-hint">End of speech → first audio: p50 {stats.p50} ms · p90 {stats.p90} ms · p95 {stats.p95} ms · n={stats.n}</p>}
    <ol className="jl-timing">{results.filter(r=>r.turnId>0).map(r=><li key={r.turnId}><strong>Turn {r.turnId}</strong> · {r.decision} · {r.endToEndMs!=null?r.endToEndMs+' ms to audio':'no audio'}{r.server?.marks&&<span> · server: transcript {r.server.marks.transcriptFinal??'–'} · authorized {r.server.marks.authorized??'–'} · first TTS bytes {r.server.marks.ttsFirstBytes??'–'} · ready {r.server.marks.responseReady??'–'} ms{r.server.scriptCache==='hit'?' (cached script)':''}</span>}</li>)}</ol>
   </section>}
  </main>
 </div>;
}
