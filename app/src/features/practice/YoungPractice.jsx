import {useEffect,useRef,useState} from 'react';
import BrandLogo from '../../shared/brand/BrandLogo.jsx';
import {OG1_PRACTICE_ITEMS} from '../../core/practice/og1Practice.js';
import {loadPracticeClipUrls} from '../../core/practice/practiceClips.js';
import {FIXED_LINES,hintFullLine,hintThroughLine} from '../../core/practice/practiceLines.js';
import {createAshSpeaker,primeAudio} from './practiceVoice.js';
import './YoungPractice.css';

const references=['Deuteronomy 6:4','John 1:1','1 Timothy 2:5'];
const verses=references.map(reference=>OG1_PRACTICE_ITEMS.find(item=>item.reference===reference));
const doneLine=FIXED_LINES.done;
const clips=[FIXED_LINES.yourTurn,doneLine,...verses.flatMap(verse=>[
  hintFullLine(verse),...verse.phrases.map((_,index)=>hintThroughLine(verse,index)),
])];

export default function YoungPractice(){
 const [verse,setVerse]=useState(verses[0]);
 const [step,setStep]=useState(-1);
 const [showVerse,setShowVerse]=useState(false);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [urls,setUrls]=useState(null);
 const audio=useRef(null);
 const run=useRef(null);
 useEffect(()=>{
  let active=true;
  loadPracticeClipUrls(clips).then(value=>{if(active)setUrls(value);});
  return ()=>{active=false;run.current?.abort();audio.current?.pause();};
 },[]);

 const listening=step===-1;
 const repeating=step>=0&&step<verse.phrases.length;
 const recalling=step===verse.phrases.length;
 const finished=step>verse.phrases.length;
 const shown= listening||showVerse?verse.kjvText:repeating?verse.phrases.slice(0,step+1).join(' '):null;
 const currentLine=repeating?hintThroughLine(verse,step):hintFullLine(verse);

 async function speak(lines){
  run.current?.abort();
  const current=new AbortController();
  run.current=current;
  if(!audio.current)audio.current=primeAudio();
  setBusy(true);
  setMessage('');
  const say=createAshSpeaker({player:audio.current,clipUrls:urls,textOnly:()=>true});
  for(const line of lines){
   if(current.signal.aborted)break;
   if(!urls?.has(line)||await say(line,{signal:current.signal})!=='ended'){
    if(!current.signal.aborted)setMessage('Sound is unavailable. Ask a grown-up to read with you.');
    break;
   }
  }
  if(!current.signal.aborted)setBusy(false);
 }

 function next(){
  setShowVerse(false);
  const following=step+1;
  setStep(following);
  if(following<verse.phrases.length)void speak([hintThroughLine(verse,following),FIXED_LINES.yourTurn]);
  else void speak([recalling?doneLine:FIXED_LINES.yourTurn]);
 }

 function select(reference){
  run.current?.abort();
  audio.current?.pause();
  setVerse(verses.find(item=>item.reference===reference));
  setStep(-1);
  setShowVerse(false);
  setBusy(false);
  setMessage('');
 }

 return <main className="young-practice brand-surface">
  <header className="young-header"><BrandLogo/><a href="#practice">Back to Practice</a></header>
  <section className="young-card" aria-labelledby="young-title">
   <p className="young-reference">{verse.reference} · KJV</p>
   <h1 id="young-title">{listening?'Listen':repeating?'Say it with Jeremiah':recalling?'Try it on your own':'You practiced the verse!'}</h1>
   {shown&&<blockquote>{shown}</blockquote>}
   {recalling&&!showVerse&&<p>Say the verse from memory.</p>}
   {finished&&<p>You can hear it again or practice another verse with a grown-up.</p>}
   <p className="young-status" aria-live="polite">{busy?'Listen…':message|| (repeating?'Your turn. Say what you heard.':'')}</p>
   <div className="young-actions">
    {!finished&&<button type="button" className="young-primary" disabled={busy||!urls}
     onClick={()=>listening?void speak([currentLine]):next()}>
     {listening?'Hear the verse':recalling?'I tried it':step+1===verse.phrases.length?'Try the whole verse':'Next part'}
    </button>}
    {listening&&<button type="button" disabled={busy||!urls} onClick={next}>Practice in parts</button>}
    {repeating&&<button type="button" disabled={busy} onClick={()=>void speak([currentLine,FIXED_LINES.yourTurn])}>Hear it again</button>}
    {recalling&&<button type="button" disabled={busy} onClick={()=>{setShowVerse(true);void speak([hintFullLine(verse)]);}}>Hear the verse again</button>}
    {finished&&<button type="button" className="young-primary" disabled={busy} onClick={()=>select(verse.reference)}>Practice again</button>}
   </div>
  </section>
  <details className="young-grownup">
   <summary>For a grown-up</summary>
   <label htmlFor="young-verse">Choose a verse</label>
   <select id="young-verse" value={verse.reference} onChange={e=>select(e.target.value)}>
    {verses.map(item=><option key={item.reference}>{item.reference}</option>)}
   </select>
   <p>Have your child say each part aloud. The microphone stays off and practice is ungraded.</p>
  </details>
 </main>;
}
