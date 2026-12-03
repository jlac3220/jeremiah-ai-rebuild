import {useEffect,useReducer,useRef,useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import VoicePresence from '../../shared/voice/VoicePresence.jsx';
import {initialLiveSession,reduceLiveSession,livePresenceMood,liveStatusText,isActivePhase} from './liveSession.js';
import {createMockLiveTransport} from './mockLiveTransport.js';
import './JeremiahLiveMock.css';

// Jeremiah Live owner trial screen: MOCK PREVIEW (issue #91, assignment #81
// 7381987874). Reachable only at #live-mock in preview builds (liveRoute.js).
// It is driven entirely by the deterministic mock transport: no microphone
// request, no WebRTC, no network, no audio, no grading or progress. The
// "Simulate" controls stand in for the learner's voice so the owner can see
// interruption, delegation, standby and failure states truthfully labelled.
export default function JeremiahLiveMock(){
 const [state,dispatch]=useReducer(reduceLiveSession,undefined,()=>initialLiveSession({mock:true}));
 const [captionsOn,setCaptionsOn]=useState(true);
 const [consented,setConsented]=useState(false);
 const [elapsed,setElapsed]=useState(0);
 const transport=useRef(null);

 useEffect(()=>()=>transport.current?.end(),[]);
 useEffect(()=>{
  if(!isActivePhase(state.phase)||!state.startedAt)return undefined;
  const id=setInterval(()=>setElapsed(Math.floor((Date.now()-state.startedAt)/1000)),1000);
  return ()=>clearInterval(id);
 },[state.phase,state.startedAt]);

 const start=()=>{
  transport.current?.end();
  dispatch({type:'reset'});
  setElapsed(0);
  transport.current=createMockLiveTransport({emit:dispatch});
  dispatch({type:'start'});
  transport.current.connect();
 };
 const end=()=>transport.current?.end();
 const t=transport.current;
 const open=isActivePhase(state.phase);
 const live=open||state.phase==='connecting';
 const mood=livePresenceMood(state);
 const mmss=`${Math.floor(elapsed/60)}:${String(elapsed%60).padStart(2,'0')}`;

 return <div className="jl">
  <header className="jl-head">
   <div className="jl-head-bar"><BrandLogo/><span className="jl-pill">Mock preview</span></div>
   <h1>Jeremiah Live</h1>
   <p>A natural spoken conversation about the Shema. Owner trial screen.</p>
  </header>
  <main className="jl-body">
   <p className="jl-mock-note" role="note"><strong>Simulated.</strong> No microphone, no network and no real voice are connected. Every state on this screen comes from a scripted mock.</p>

   {state.phase==='idle'&&<section className="jl-card jl-consent" aria-labelledby="jl-consent-title">
    <p className="jl-eyebrow">Before you start</p>
    <h2 id="jl-consent-title">An adult, owner-only conversation</h2>
    <ul>
     <li>Not graded. Nothing you say changes your progress or answers a recall question.</li>
     <li>In the real version, Jeremiah hears your microphone only after you press Start, and you can mute or end at any time.</li>
     <li>The app keeps no recording or transcript.</li>
    </ul>
    <label className="jl-check"><input type="checkbox" checked={consented} onChange={e=>setConsented(e.target.checked)}/> I understand. Show me the mock conversation.</label>
   </section>}

   <section className={'jl-stage jl-phase-'+state.phase} aria-label="Conversation">
    <VoicePresence mood={mood}/>
    <p className="jl-status" role="status" aria-live="polite">{liveStatusText(state)}</p>
    <p className="jl-meta">
     <span className="jl-chip" data-phase={state.phase}>{state.mock?'Mock · ':''}{state.phase.replace('-',' ')}</span>
     {state.muted&&<span className="jl-chip jl-chip-muted">Mic muted</span>}
     {(open||state.phase==='ended')&&state.startedAt&&<span className="jl-time" title="Local display only, not a spending limit">{mmss}</span>}
    </p>

    <div className="jl-controls">
     {!live&&<button type="button" className="jl-primary" disabled={state.phase==='idle'&&!consented} onClick={start}>{state.phase==='idle'?'Start conversation':'Start again'}</button>}
     {live&&<button type="button" className="jl-quiet" aria-pressed={state.muted} onClick={()=>state.muted?t?.unmute():t?.mute()}>{state.muted?'Unmute':'Mute'}</button>}
     {live&&<button type="button" className="jl-end" onClick={end}>{state.phase==='connecting'?'Cancel':'End'}</button>}
    </div>
    <label className="jl-toggle"><input type="checkbox" checked={captionsOn} onChange={e=>setCaptionsOn(e.target.checked)}/> Captions</label>
   </section>

   {captionsOn&&state.captions.length>0&&<section className="jl-card jl-captions" aria-label="Captions" aria-live="off">
    <p className="jl-eyebrow">Captions <span>(mock text, not proof of audio)</span></p>
    <ol>{state.captions.map((c,i)=><li key={i} className={'jl-line jl-'+c.who+(c.interrupted?' jl-cut':'')}>
     <span className="jl-who">{c.who==='you'?'You (simulated)':'Jeremiah'}</span>
     <span className="jl-text">{c.text}{c.interrupted&&<em> (stopped)</em>}</span>
     {c.source&&<span className="jl-source">{c.source}</span>}
    </li>)}</ol>
   </section>}

   {open&&<section className="jl-card jl-sim" aria-label="Simulate">
    <p className="jl-eyebrow">Simulate the learner</p>
    <div className="jl-sim-grid">
     <button type="button" className="jl-quiet" disabled={state.muted||state.phase!=='jeremiah-speaking'} onClick={()=>t?.speakOver()}>Speak over Jeremiah</button>
     <button type="button" className="jl-quiet" disabled={state.muted||!['listening','standby'].includes(state.phase)} onClick={()=>t?.askQuestion()}>Ask about the Shema</button>
     <button type="button" className="jl-quiet" disabled={state.phase!=='listening'} onClick={()=>t?.goQuiet()}>Stay quiet (standby)</button>
     <button type="button" className="jl-quiet" onClick={()=>t?.dropConnection()}>Drop the connection</button>
    </div>
    {state.muted&&<p className="jl-hint">Muted: the simulated voice is off too, just as a real muted microphone would be.</p>}
   </section>}

   {state.phase==='ended'&&state.interruptions>0&&<p className="jl-hint">Interruptions handled: {state.interruptions}.</p>}
  </main>
 </div>;
}
