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
   for(let n=kept.length+1;!total||n<=total;n++){
    setStep(total?`Recording part ${n} of ${total}…`:'Recording…');
    let r,j;
    for(let go=1;;go++){
     r=await fetch(`/api/jeremiah/live-voice?action=bible-read&part=${n}`,{method:'POST',credentials:'same-origin'}).catch(()=>{throw new Error('No connection. Try again and he’ll pick up where he stopped.');});
     if(r.ok)break;
     j=await r.json().catch(()=>({}));
     if(j.reason!=='words'||go===4||gone.current)break;
     setStep('He skipped some words. Recording that part again…');
    }
    if(!r.ok){throw new Error(WHY[j.reason]||'That part didn’t record. Try again and he’ll pick up where he stopped.');}
    total=kept.total=Number(r.headers.get('X-Parts'))||n;kept[n-1]=await r.blob();
    if(gone.current)return;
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
  <p>Jeremiah reads John 3 in Cedar. Each part is checked against the King James, and recorded again if he skips anything. It takes a minute or two and costs around 10 to 15 cents.</p>
  {url?<><audio className="ac-audio" controls src={url}/><button type="button" className="ac-copy" onClick={save}>Save or send it</button></>
   :<button type="button" className="ac-copy" onClick={make} disabled={!!step}>{step||(kept.length?'Keep recording':'Record John 3')}</button>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
