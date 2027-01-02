import {useCallback,useEffect,useState} from 'react';
import {ask,problem} from './extractJob.js';
const $=c=>c%100?`$${(c/100).toFixed(2)}`:`$${c/100}`;
// The limit, what has counted against it, and his own button to raise it.
export default function Limit({onRaised}){
 const [l,setL]=useState(null),[why,setWhy]=useState(''),[busy,setBusy]=useState(false),[said,setSaid]=useState('');
 const load=useCallback(()=>ask('limit',{op:'get'}).then(r=>setL(r.limit)).catch(e=>setWhy(e.reason)),[]);
 useEffect(()=>{void load();},[load]);
 if(why)return <p className="nt-problem" role="alert">{problem(why)}</p>;
 if(!l)return <p role="status">Checking your limit…</p>;
 // Whichever is closer to full is the one to raise.
 const which=l.month.limit-l.month.used<l.day.limit-l.day.used?'month':'day',x=l[which],when=which==='day'?'today':'this month';
 async function add(c){setBusy(true);try{const r=await ask('limit',{op:'set',which,extra:x.extra+c});setL(r.limit);setSaid(`Done. Your limit ${when} is ${$(r.limit[which].limit)}.`);onRaised?.();}catch(e){setWhy(e.reason);}setBusy(false);}
 const steps=[500,1000].filter(c=>x.limit+c<=x.most);
 return <div className="ex-limit"><p>{said||`Counted ${when}: ${$(x.used)} of ${$(x.limit)}.`}</p>
  {!said&&(steps.length?<div className="lb-two">{steps.map(c=><button type="button" key={c} className="ex-pick" disabled={busy} onClick={()=>void add(c)}>Add {$(c)} for {when}</button>)}</div>:<p>That’s the most the app allows {when}.</p>)}
  {!said&&<p className="nt-care">This counts the most each step could cost, so your real bill is usually lower. {which==='day'?'It starts over each evening.':'It starts over next month.'} Adding to it doesn’t add money at OpenAI.</p>}</div>;
}
