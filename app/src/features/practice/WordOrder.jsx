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

export default function WordOrder({text,onRead,onArrange,onRecall}){
 const words=useMemo(()=>text.trim().split(/\s+/),[text]);
 const [used,setUsed]=useState([]);
 const [miss,setMiss]=useState(null);
 const [round,setRound]=useState(0);
 const end=useRef(null);
 const [recall,setRecall]=useState(false);
 const [revealed,setRevealed]=useState(0);
 const n=used.length;
 const done=n===words.length;
 const width=Math.ceil(words.length/Math.ceil(words.length/10));
 const start=Math.floor(Math.min(n,words.length-1)/width)*width;
 const keys=useMemo(()=>shuffle(words.slice(start,start+width),start),[words,start,width,round]);
 function take(i){
  if(done||used.includes(i))return;
  if(token(words[i]).toLowerCase()!==token(words[n]).toLowerCase()){
   setMiss(i);return;
  }
  setMiss(null);setUsed(prev=>prev.concat(i));
  if(n+1===words.length){
   onArrange();
   requestAnimationFrame(()=>end.current?.focus());
  }
 }
 function reset(){setRecall(false);setRevealed(0);setUsed([]);setMiss(null);setRound(r=>r+1)}
 return <section className="word-order" aria-label="Build the verse">
  <div className="order-status">
   <span>{done?(recall?'Recall':'Verse complete'):n+' / '+words.length+' words'}</span>
   <progress value={n} max={words.length} aria-label="Words placed"/>
   <button type="button" onClick={done?reset:onRead}>{done?'Try again':'Read first'}</button>
  </div>
  <div className="order-line" role="status" aria-live="polite">
   {recall?<p className="recall-words">{words.map((w,i)=><span key={i} className={i<revealed?'shown':'hint'}>{i<revealed?w:w.replace(/([a-zA-Z])[a-zA-Z]*/g,'$1')}{' '}</span>)}</p>:n===0?<p>Tap the words in order.</p>:
    <p>{!done&&start>0?'… ':''}{words.slice(done?0:Math.max(0,start-2),n).join(' ')}{!done&&<span className="next-blank" aria-hidden="true"/>}</p>}
   {miss!==null&&<small>Try another word.</small>}
  </div>
  {!done&&<div className="order-keys">
   {keys.map(i=><button type="button" key={i} disabled={used.includes(i)}
    className={miss===i?'is-missed':''} onClick={()=>take(i)}>{token(words[i])}</button>)}
  </div>}
  {done&&<div className="recall-round">
   {recall&&revealed<words.length&&<p>Recite it from the first letters.</p>}
   <button type="button" onClick={()=>{
    if(!recall||revealed===words.length){setRecall(true);setRevealed(0)}
    else setRevealed(revealed+1)
   }}>{!recall||revealed===words.length?'Try with first letters':'Reveal next word'}</button>
   {recall&&revealed<words.length&&<button type="button" onClick={()=>setRevealed(words.length)}>Show verse</button>}
  </div>}
  <button type="button" ref={end} className={'order-start'+(done?' is-ready':'')} onClick={onRecall}>
   {done?'Continue to recall':'Skip to recall'}<span aria-hidden="true"> →</span>
  </button>
 </section>;
}
