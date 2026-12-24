// Off the page while every line has its recording. Back on when a new lesson adds lines.
import {useEffect,useRef,useState} from 'react';
import {requestWakeLock} from '../practice/practiceVoice.js';

const WHY={'owner-only':'Sign in again from Profile, then tap Keep going.',budget:'The recording limit is used up for now. Tap Keep going tomorrow.','provider-limit':'OpenAI’s spending limit is reached, so he can’t record right now.','provider-refused':'OpenAI turned that one down. Send Claude a screenshot.'};
// The parts already made, kept on this device, so stopping or reloading never pays twice.
let job={set:'',total:0,unsure:0,cost:0,parts:[]};
const db=()=>new Promise((ok,no)=>{const r=indexedDB.open('jeremiah-recording',1);r.onupgradeneeded=()=>r.result.createObjectStore('job');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
const store=async(mode,ask)=>{try{const d=await db();return await new Promise((ok,no)=>{const q=ask(d.transaction('job',mode).objectStore('job'));q.onsuccess=()=>{ok(q.result);d.close();};q.onerror=()=>no(q.error);});}catch{return null;}};
const saveJob=()=>store('readwrite',s=>s.put(job,'lines'));

export default function RecordLines(){
 const [step,setStep]=useState('');const [error,setError]=useState('');const [file,setFile]=useState(null);const [url,setUrl]=useState('');
 const [ready,setReady]=useState(false);const gone=useRef(false);
 useEffect(()=>{gone.current=false;return()=>{gone.current=true;};},[]);
 useEffect(()=>{let on=true;(async()=>{if(!job.parts.length){const j=await store('readonly',s=>s.get('lines'));if(j?.parts?.length)job=j;}if(on){setReady(true);if(job.total&&job.parts.length>=job.total)finish();}})();return()=>{on=false;};},[]);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 function finish(){
  const f=new File([new Blob(job.parts,{type:'audio/mpeg'})],'Jeremiah lines Cedar.mp3',{type:'audio/mpeg'});
  setFile(f);setUrl(URL.createObjectURL(f));
 }
 async function again(){job={set:'',total:0,unsure:0,cost:0,parts:[]};await store('readwrite',s=>s.delete('lines'));setFile(null);setUrl('');}
 async function make(){
  setError('');setStep('Recording…');const awake=await requestWakeLock();
  try{
   while(!job.total||job.parts.length<job.total){
    if(job.total)setStep(`Recording… ${Math.round(job.parts.length/job.total*100)}%`);
    const r=await fetch(`/api/jeremiah/live-voice?action=lines-read&part=${job.parts.length+1}`,{method:'POST',credentials:'same-origin'}).catch(()=>null);
    const no=r?.ok?null:await r?.json().catch(()=>null);
    if(!r?.ok)throw new Error((WHY[no?.reason]&&WHY[no.reason]+(no.code?` (${no.code}${no.says?': '+no.says:''})`:''))||'He stopped partway. Tap Keep going and he’ll pick up from there.');
    const part=await r.arrayBuffer().catch(()=>{throw new Error('The connection dropped. Tap Keep going and he’ll pick up from there.');});
    const set=r.headers.get('X-Set')||'';
    // The lines were changed since he started: begin again with the new ones.
    if(job.set&&set!==job.set){job={set:'',total:0,unsure:0,cost:0,parts:[]};continue;}
    job={set,total:Number(r.headers.get('X-Parts'))||job.total,unsure:job.unsure+(Number(r.headers.get('X-Unsure'))||0),cost:job.cost+(Number(r.headers.get('X-Cost'))||0)/1e6,parts:[...job.parts,part]};await saveJob();
    if(gone.current)return;
   }
   finish();
  }catch(e){if(!gone.current)setError(e.message);}
  finally{awake?.release?.().catch?.(()=>{});if(!gone.current)setStep('');}
 }
 async function save(){
  if(navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});}catch{/* they closed it */}return;}
  const a=document.createElement('a');a.href=url;a.download=file.name;a.click();
 }
 return <section className="ac-taught" aria-labelledby="ac-lines">
  <h2 id="ac-lines">Record the lesson and Practice</h2>
  <p>{url?`All recorded.${job.unsure?` I wasn’t sure of ${job.unsure} ${job.unsure===1?'line':'lines'}, and marked ${job.unsure===1?'it':'them'} in the file.`:' Every line was checked.'} It cost about $${job.cost.toFixed(2)}. Save the file and send it to Claude. Nothing in the app has changed yet.`
   :'Jeremiah says every line of lesson one and Practice in Cedar, in the voice you picked, and each line is checked. It takes several minutes and should cost around $2. Keep this page open while he works. What he finishes is saved on this phone.'}</p>
  {url?<><audio className="ac-audio" controls src={url}/><button type="button" className="ac-copy" onClick={save}>Save or send it</button><button type="button" className="ac-copy" onClick={again}>Record them again</button></>
   :<button type="button" className="ac-copy" onClick={make} disabled={!!step||!ready}>{step||(job.parts.length?'Keep going':'Record them all')}</button>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
