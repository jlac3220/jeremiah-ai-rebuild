import {useEffect,useRef,useState} from 'react';

const WHY={'owner-only':'Sign in again from Profile, then try again.',budget:'The recording limit is used up for now.','provider-limit':'OpenAI’s spending limit is reached.'};
const TRY=['If Jesus is God, who was he praying to?','My friend keeps asking me how Jesus could pray to himself and I never know what to say.','I grew up being told Jesus and the Father are two people. So who was he talking to in the garden?'];
const WAYS=[['set','1. All recorded','Set words before and after. Every person hears the same thing.'],['mixed','2. Fresh opener, recorded answer','He makes up the first and last sentence for you. The answer is the same recording as number 1.'],['fresh','3. All fresh','He makes up the whole reply, the way Chat does.']];

export default function AnswerWays(){
 const [question,setQuestion]=useState(TRY[0]);const [clips,setClips]=useState({});const [busy,setBusy]=useState(false);const [errors,setErrors]=useState({});
 const urls=useRef([]);useEffect(()=>()=>urls.current.forEach(u=>URL.revokeObjectURL(u)),[]);
 async function make(){
  setBusy(true);setClips({});setErrors({});urls.current.forEach(u=>URL.revokeObjectURL(u));urls.current=[];
  await Promise.all([['recorded',['set','mixed']],['fresh',['fresh']]].map(async([way,ids])=>{
   const r=await fetch('/api/jeremiah/live-voice?action=answer-ways&way='+way,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({question})}).catch(()=>null);
   const j=await r?.json().catch(()=>null);
   if(!r?.ok||!j?.clips){const why=WHY[j?.reason]||`This one didn’t come through${j?.code?` (${j.code})`:''}. Try again.`;setErrors(e=>({...e,...Object.fromEntries(ids.map(i=>[i,why]))}));return;}
   const got=Object.fromEntries(j.clips.map(c=>{const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(c.audio),x=>x.charCodeAt(0))],{type:'audio/mpeg'}));urls.current.push(url);return [c.id,{...c,url}];}));
   setClips(c=>({...c,...got}));
  }));
  setBusy(false);
 }
 const any=busy||Object.keys(clips).length>0||Object.keys(errors).length>0;
 return <section className="ac-taught ac-ways" aria-labelledby="ac-ways">
  <h2 id="ac-ways">One answer, three ways</h2>
  <p>For Basic. Ask it your own way, then hear how each one feels. Keep the question about who Jesus was praying to, since that’s the only answer recorded so far. A few cents each time.</p>
  <label htmlFor="ac-ways-q">The question</label>
  <textarea id="ac-ways-q" rows={3} maxLength={500} value={question} onChange={e=>setQuestion(e.target.value)}/>
  <div className="ac-tries">{TRY.map((t,i)=><button key={t} type="button" aria-pressed={question===t} onClick={()=>setQuestion(t)}>{['Plain','For a friend','Personal'][i]}</button>)}</div>
  <button type="button" className="ac-copy" onClick={make} disabled={busy||!question.trim()}>{busy?'Making them…':any?'Make them again':'Make all three'}</button>
  {any&&WAYS.map(([id,name,about])=>{const c=clips[id];return <div key={id} className="ac-way"><h3>{name}</h3><p>{about}</p>
   {c?<><audio className="ac-audio" controls preload="metadata" src={c.url} aria-label={name}/>
    <p className="ac-said">{c.words.map((w,i)=><span key={i} className={w.made?'is-made':''}>{w.text} </span>)}</p>
    <p className="ac-small">{c.wait?`He’d need about ${Math.max(1,Math.round(c.wait/1000))} seconds before he starts.`:'Starts right away.'}</p></>:<p role={errors[id]?'alert':'status'}>{errors[id]||'Recording…'}</p>}
  </div>;})}
 </section>;
}
