import {useMemo,useRef,useState} from 'react';

// Work in small groups, retaining the source's exact spelling and punctuation
// in the assembled text. Aided practice never writes mastery evidence.
const token=word=>word.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g,'')||word;
function shuffle(words,start){
 const keys=words.map((_,i)=>start+i);
 for(let i=keys.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [keys[i],keys[j]]=[keys[j],keys[i]];
 }
 if(keys.length>1&&keys.every((k,i)=>k===i+start))keys.reverse();
 return keys;
}

// The second step of the verse path. It ends in one place: the next step.
export default function WordOrder({text,nextLabel,onNext}){
 const words=useMemo(()=>text.trim().split(/\s+/),[text]);
 const [used,setUsed]=useState([]);
 const [miss,setMiss]=useState(null);
 const [peek,setPeek]=useState(false);
 const end=useRef(null);
 const n=used.length;
 const done=n===words.length;
 const width=Math.ceil(words.length/Math.ceil(words.length/10));
 const start=Math.floor(Math.min(n,words.length-1)/width)*width;
 const keys=useMemo(()=>shuffle(words.slice(start,start+width),start),[words,start,width]);
 function take(i){
  if(done||used.includes(i))return;
  if(token(words[i]).toLowerCase()!==token(words[n]).toLowerCase()){
   setMiss(i);return;
  }
  setMiss(null);setPeek(false);setUsed(prev=>prev.concat(i));
  if(n+1===words.length)requestAnimationFrame(()=>end.current?.focus());
 }
 return <section className="word-order" aria-label="Put the verse in order">
  <div className="order-status">
   <span>{done?'Verse complete':n+' / '+words.length+' words'}</span>
   <progress value={n} max={words.length} aria-label="Words placed"/>
   {!done&&<button type="button" onClick={()=>setPeek(!peek)} aria-pressed={peek}>{peek?'Hide verse':'Peek'}</button>}
  </div>
  <div className="order-line" role="status" aria-live="polite">
   {peek?<p>{text}</p>:n===0?<p>Tap the words in order.</p>:
    <p>{!done&&start>0?'… ':''}{words.slice(done?0:Math.max(0,start-2),n).join(' ')}{!done&&<span className="next-blank" aria-hidden="true"/>}</p>}
   {miss!==null&&<small>Try another word.</small>}
  </div>
  {!done&&<div className="order-keys">
   {keys.map(i=><button type="button" key={i} disabled={used.includes(i)}
    className={miss===i?'is-missed':''} onClick={()=>take(i)}>{token(words[i])}</button>)}
  </div>}
  {done?<button type="button" ref={end} className="order-start is-ready" onClick={onNext}>{nextLabel}<span aria-hidden="true"> →</span></button>
   :<button type="button" className="recall-link" onClick={onNext}>Skip this step</button>}
 </section>;
}
