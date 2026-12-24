import {useEffect,useRef,useState} from 'react';

const WHY={words:'He keeps skipping words in one part. Try again in a minute.','owner-only':'Sign in again from Profile, then try again.',budget:'Today’s talking limit is used up. Try again tomorrow.','provider-limit':'OpenAI’s spending limit is reached, so he can’t record right now.'};
let kept=[]; // the parts already made, so trying again never pays for them twice

export default function HearHimRead(){
 const [step,setStep]=useState('');const [error,setError]=useState('');const [file,setFile]=useState(null);const [url,setUrl]=useState('');
 const gone=useRef(false);
 useEffect(()=>{gone.current=false;return()=>{gone.current=true;};},[]);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 async function make(){
  setError('');let total=kept.total||0;
  try{
   const LOST='No connection. Try again and he’ll pick up where he stopped.';
   const ask=async(action,n,body)=>{
    const r=await fetch(`/api/jeremiah/live-voice?action=${action}&part=${n}`,{method:'POST',credentials:'same-origin',...(body?{body,headers:{'Content-Type':'audio/mpeg'}}:{})}).catch(()=>{throw new Error(LOST);});
    const j=r.ok?null:await r.json().catch(()=>({}));
    if(!r.ok&&j.reason!=='words')throw new Error(WHY[j.reason]||'That part didn’t record. Try again and he’ll pick up where he stopped.');
    return r;
   };
   for(let n=kept.length+1;!total||n<=total;n++){
    for(let go=1;;go++){
     setStep(go>1?'He skipped some words. Recording that part again…':total?`Recording part ${n} of ${total}…`:'Recording…');
     const r=await ask('bible-read',n);total=kept.total=Number(r.headers.get('X-Parts'))||n;
     const part=await r.blob().catch(()=>{throw new Error(LOST);});
     if(gone.current)return;
     setStep(`Checking every word of part ${n}…`);
     if((await ask('bible-check',n,part)).ok){kept[n-1]=part;break;}
     if(gone.current)return;
     if(go===3)throw new Error(WHY.words);
    }
   }
   const f=new File([new Blob(kept,{type:'audio/mpeg'})],'John 3 Cedar.mp3',{type:'audio/mpeg'});
   setFile(f);setUrl(URL.createObjectURL(f));
  }catch(e){if(!gone.current)setError(e.message);}
  if(!gone.current)setStep('');
 }
 async function save(){
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});}catch{/* they closed it */}return;}
  const a=document.createElement('a');a.href=url;a.download=file.name;a.click();
 }
 return <section className="ac-taught" aria-labelledby="ac-read">
  <h2 id="ac-read">Hear him read</h2>
  <p>Jeremiah reads John 3 in Cedar. Each part is checked against the King James, and recorded again if he skips anything. He records it in two long parts, a minute or so each, for around 10 cents. Keep this page open. You’ll hear verses 20 and 21 twice; the second time is a running start, and gets cut.</p>
  {url?<><audio className="ac-audio" controls src={url}/><button type="button" className="ac-copy" onClick={save}>Save or send it</button></>
   :<button type="button" className="ac-copy" onClick={make} disabled={!!step}>{step||(kept.length?'Keep recording':'Record John 3')}</button>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
