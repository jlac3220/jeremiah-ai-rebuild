import {useEffect,useRef,useState} from 'react';
import {requestWakeLock} from '../practice/practiceVoice.js';

const WHY={'owner-only':'Sign in again from Profile, then tap Keep going.',budget:'The recording limit is used up for now. Tap Keep going tomorrow.','provider-limit':'OpenAI’s spending limit is reached, so he can’t record right now.','provider-refused':'OpenAI turned that one down. Send Claude a screenshot.'};
const kept=[]; // the parts already made, so stopping never pays for them twice
let total=0,unsure=0,cost=0;

export default function RecordLines(){
 const [step,setStep]=useState('');const [error,setError]=useState('');const [file,setFile]=useState(null);const [url,setUrl]=useState('');
 const gone=useRef(false);
 useEffect(()=>{gone.current=false;return()=>{gone.current=true;};},[]);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 async function make(){
  setError('');setStep('Recording…');const awake=await requestWakeLock();
  try{
   while(!total||kept.length<total){
    if(total)setStep(`Recording… ${Math.round(kept.length/total*100)}%`);
    const r=await fetch(`/api/jeremiah/live-voice?action=lines-read&part=${kept.length+1}`,{method:'POST',credentials:'same-origin'}).catch(()=>null);
    const no=r?.ok?null:await r?.json().catch(()=>null);
    if(!r?.ok)throw new Error((WHY[no?.reason]&&WHY[no.reason]+(no.code?` (${no.code})`:''))||'He stopped partway. Tap Keep going and he’ll pick up from there.');
    const part=await r.blob().catch(()=>{throw new Error('The connection dropped. Tap Keep going and he’ll pick up from there.');});
    kept.push(part);total=Number(r.headers.get('X-Parts'))||total;unsure+=Number(r.headers.get('X-Unsure'))||0;cost+=(Number(r.headers.get('X-Cost'))||0)/1e6;
    if(gone.current)return;
   }
   const f=new File([new Blob(kept,{type:'audio/mpeg'})],'Jeremiah lines Cedar.mp3',{type:'audio/mpeg'});
   setFile(f);setUrl(URL.createObjectURL(f));
  }catch(e){if(!gone.current)setError(e.message);}
  finally{awake?.release?.().catch?.(()=>{});if(!gone.current)setStep('');}
 }
 async function save(){
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});}catch{/* they closed it */}return;}
  const a=document.createElement('a');a.href=url;a.download=file.name;a.click();
 }
 return <section className="ac-taught" aria-labelledby="ac-lines">
  <h2 id="ac-lines">Record the lesson and Practice</h2>
  <p>{url?`All recorded.${unsure?` I wasn’t sure of ${unsure} ${unsure===1?'line':'lines'}, and marked ${unsure===1?'it':'them'} in the file.`:' Every line was checked.'} It cost about $${cost.toFixed(2)}. Save the file and send it to Claude. Nothing in the app has changed yet.`
   :'Jeremiah says every line of lesson one and Practice in Cedar, in the voice you picked, and each line is checked. It takes several minutes and should cost around $2. Keep this page open.'}</p>
  {url?<><audio className="ac-audio" controls src={url}/><button type="button" className="ac-copy" onClick={save}>Save or send it</button></>
   :<button type="button" className="ac-copy" onClick={make} disabled={!!step}>{step||(kept.length?'Keep going':'Record them all')}</button>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
