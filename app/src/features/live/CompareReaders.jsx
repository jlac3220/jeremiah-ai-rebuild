import {useEffect,useRef,useState} from 'react';

const WHY={'owner-only':'Sign in again from Profile.',budget:'Today’s talking limit is used up.','provider-limit':'OpenAI’s spending limit is reached.','provider-refused':'OpenAI turned this one down.',retired:'This one is shut off now.'};
const READERS=[{id:'now',name:'Today’s',about:'ends January 6'},{id:'new',name:'New',about:'what OpenAI points to next'},{id:'full',name:'New, larger',about:'its bigger brother'}];
const PIECES=['From the lesson','John 3:5–8','From Practice'];
const clips={}; // kept while the app is open, so coming back never pays twice

export default function CompareReaders(){
 const [,redraw]=useState(0);const [step,setStep]=useState('');const [errors,setErrors]=useState({});
 const gone=useRef(false);
 useEffect(()=>{gone.current=false;return()=>{gone.current=true;};},[]);
 async function make(){
  const bad={};setErrors({});
  for(let n=1;n<=PIECES.length;n++){
   setStep(`Recording ${n} of ${PIECES.length}…`);
   await Promise.all(READERS.map(async({id})=>{
    if(clips[id+n])return;
    const r=await fetch(`/api/jeremiah/live-voice?action=voice-compare&with=${id}&part=${n}`,{method:'POST',credentials:'same-origin'}).catch(()=>null);
    const blob=r?.ok?await r.blob().catch(()=>null):null;
    if(blob)clips[id+n]={url:URL.createObjectURL(blob),said:r.headers.get('X-Said'),cost:Number(r.headers.get('X-Cost'))||0,seconds:blob.size/48000};
    else bad[id+n]=WHY[(await r?.json().catch(()=>null))?.reason]||'This one didn’t come through.';
   }));
   if(gone.current)return;
   redraw(x=>x+1);
  }
  setErrors(bad);setStep('');
 }
 const any=Object.keys(clips).length>0,missing=READERS.some(r=>PIECES.some((_,i)=>!clips[r.id+(i+1)]));
 const priced=[1,2,3].map(n=>clips['new'+n]).filter(c=>c?.cost),secs=priced.reduce((t,c)=>t+c.seconds,0);
 return <section className="ac-taught" aria-labelledby="ac-compare">
  <h2 id="ac-compare">Compare his readers</h2>
  <p>Cedar reads the same three pieces on today’s recording model and on the ones that carry on after January 6. Listen for which one sounds like Jeremiah. It takes about a minute and a few cents.</p>
  {any&&PIECES.map((title,i)=><div className="ac-compare" key={title}><h3>{title}</h3>
   {READERS.map(r=>{const c=clips[r.id+(i+1)],e=errors[r.id+(i+1)];return <div key={r.id}>
    <p><b>{r.name}</b> {r.about}</p>
    {c?<><audio className="ac-audio" controls preload="metadata" src={c.url} aria-label={`${title}, ${r.name}`}/>{c.said==='no'&&<p>He may have changed a word here.</p>}</>:<p>{e||'Waiting…'}</p>}
   </div>;})}</div>)}
  {secs>5&&!step&&<p>The new one costs about ${(priced.reduce((t,c)=>t+c.cost,0)/1e6/secs*3600).toFixed(2)} for each hour of reading.</p>}
  {(missing||step)&&<button type="button" className="ac-copy" onClick={make} disabled={!!step}>{step||(any?'Try the missing ones':'Make the clips')}</button>}
 </section>;
}
