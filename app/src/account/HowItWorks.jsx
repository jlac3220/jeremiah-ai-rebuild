import {useEffect,useRef,useState} from 'react';
import {VOICE_START_EVENT} from '../features/live/liveVoiceStore.js';
import {JOHN_3_5,wordsLit} from './johnThreeFive.js';
import './HowItWorks.css';

// What someone sees first when they open an invitation (owner, Dec 29 2026: "create a cool
// 'how it works' page for them to click"). They can hear him before they make an account.
const DOES=[
 {pic:'talk',name:'Talk with him',say:'Ask what a verse means, or what the Bible says about something you’re carrying. He listens and answers out loud. You can type instead.'},
 {pic:'lessons',name:'Take a lesson',say:'The first one is One God. He teaches it one chapter at a time, asks you questions, and keeps your place.'},
 {pic:'practice',name:'Learn Scripture by heart',say:'Say a verse from memory. He tells you what you missed and brings it back when you need it again.'},
 {pic:'bible',name:'Read the Bible',say:'The whole King James Bible is here, and he can read some chapters to you.'},
];
export default function HowItWorks({invited,onStart,onSignIn}){
 const audio=useRef(null),frame=useRef(0),[state,setState]=useState('ready'),[lit,setLit]=useState(0);
 useEffect(()=>{
  const a=audio.current,quiet=()=>a?.pause();
  window.addEventListener(VOICE_START_EVENT,quiet);window.scrollTo(0,0);
  return()=>{window.removeEventListener(VOICE_START_EVENT,quiet);cancelAnimationFrame(frame.current);quiet();};
 },[]);
 function follow(){const a=audio.current;if(!a)return;setLit(wordsLit(a.currentTime));if(!a.paused)frame.current=requestAnimationFrame(follow);}
 function hear(){
  const a=audio.current;if(!a)return;
  if(!a.paused){a.pause();return;}
  a.currentTime=0;setLit(0);
  a.play().then(()=>{setState('playing');follow();}).catch(()=>setState('failed'));
 }
 const start=invited?'Accept your invitation':'Make an account';
 return <main className="hiw">
  <header className="hiw-top">
   <img className="hiw-scene" src="/images/discovery/nicodemus.webp" alt="Nicodemus and Jesus talking by lamplight" width="583" height="435"/>
   <div className="hiw-lead">
    <h1>Sit down with Jeremiah</h1>
    <p>He’s a Bible teacher you can talk with out loud.</p>
   </div>
   <button type="button" className={'hiw-flame'+(state==='playing'?' is-on':'')} onClick={hear}>
    <img src="/brand/jeremiah-glass.svg" alt="" width="472" height="630"/>
    <span>{state==='playing'?'Stop':state==='done'?'Hear it again':'Tap the flame to hear him'}</span>
   </button>
   <audio ref={audio} src="/welcome/john-3-5.mp3" preload="auto" onPause={()=>setState(s=>s==='playing'?'ready':s)} onEnded={()=>{setLit(JOHN_3_5.length);setState('done');}}/>
   {state==='failed'&&<p className="hiw-note" role="alert">The sound didn’t start. Tap the flame again.</p>}
   <blockquote className={state==='playing'||state==='done'?'is-read':''}>
    <p>{JOHN_3_5.map((w,i)=><span key={i} className={i<lit?'is-lit':''}>{w} </span>)}</p>
    <cite>John 3:5, KJV</cite>
   </blockquote>
  </header>

  {/* Owner, Dec 31 2026: "emphasize the red button much more". */}
  <section className="hiw-red" aria-labelledby="hiw-red"><div>
   <h2 id="hiw-red"><i aria-hidden="true"/>Look for the red button</h2>
   <p>It’s on the right edge of the screen once you’re in. Press it and tell us what you think.</p>
   <figure><img src="/welcome/record.webp" alt="The app’s home screen, with a red button on the right edge that says Record what you think" width="780" height="560" loading="lazy"/><span aria-hidden="true"/></figure>
   <ol><li><strong>Press it.</strong> Tap it, or swipe it out, then tap Record.</li>
    <li><strong>Look around and talk.</strong> Say what you like, what’s confusing and what doesn’t work.</li>
    <li><strong>Send it.</strong> Tap Stop, read it over, and send it.</li></ol>
   <p>Use it as often as you like. It’s the best way to help make this better.</p>
  </div></section>

  <section className="hiw-steps" aria-labelledby="hiw-steps">
   <h2 id="hiw-steps">How it works</h2>
   <ol>
    <li><h3>{invited?'Accept your invitation':'Make an account'}</h3><p>Use your email and a password. It keeps your lessons and verses for you.</p></li>
    <li><h3>Turn him on</h3><p>Go to Profile and choose Jeremiah Live.</p></li>
    <li><h3>Tap the flame and say hello</h3><p>Allow the microphone, then talk like you would to anyone across the table. Tap the flame again when you’re done.</p></li>
   </ol>
  </section>

  <section className="hiw-does" aria-labelledby="hiw-does">
   <h2 id="hiw-does">What you can do with him</h2>
   <ul>{DOES.map(d=><li key={d.pic}><img src={`/welcome/${d.pic}.webp`} alt={`The ${d.name.toLowerCase()} screen`} width="520" height="1040" loading="lazy"/><div><h3>{d.name}</h3><p>{d.say}</p></div></li>)}</ul>
  </section>

  <section className="hiw-ask" aria-labelledby="hiw-ask">
   <h2 id="hiw-ask">Not sure what to say?</h2>
   <p>Try one of these.</p>
   <ul><li>“Is there one God or three?”</li><li>“What does it mean to be born again?”</li><li>“Help me understand Acts 2:38.”</li></ul>
  </section>

  <footer className="hiw-end">
   <p className="hiw-remind"><i aria-hidden="true"/>Don’t forget the red button.</p>
   <p>Apostles’ Doctrine • Pentecostal Experience</p>
   {!invited&&<p className="hiw-small">Talking with Jeremiah out loud is by invitation right now. Ask the person who sent you this page.</p>}
   <button type="button" className="hiw-link" onClick={onSignIn}>Already have an account? Sign in</button>
  </footer>
  <div className="hiw-bar"><button type="button" onClick={onStart}>{start}</button></div>
 </main>;
}
