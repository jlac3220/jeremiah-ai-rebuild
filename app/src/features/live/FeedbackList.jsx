import {useEffect,useState} from 'react';
import {copyText} from '../ask-jeremiah/copyText.js';
import ToolWait from './ToolWait.jsx';
import {feedbackText} from './feedbackDraft.js';

// What people told him about the app, for the owner. A short summary, then their words.
const door=(action,body={})=>fetch('/api/jeremiah/live-voice?action='+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const Part=({title,items})=>items?.length?<><h4>{title}</h4><ul>{items.map((x,i)=><li key={i}>{x}</li>)}</ul></>:null;
export default function FeedbackList(){
 const [items,setItems]=useState(null),[failed,setFailed]=useState(false);const [copied,setCopied]=useState(false);const [note,setNote]=useState('');
 useEffect(()=>{let on=true;door('talk-feedback-list').then(r=>r.ok?r.json():null).then(j=>{if(on)j?setItems(j.items||[]):setFailed(true);}).catch(()=>{if(on)setFailed(true);});return()=>{on=false;};},[]);
 if(!items)return <ToolWait failed={failed}/>;
 async function remove(id){
  setNote('');const r=await door('talk-feedback-remove',{id}).catch(()=>null);
  if(r?.ok)setItems(x=>x.filter(f=>f.id!==id));else setNote('That didn’t remove. Try again.');
 }
 return <section className="ac-taught" aria-labelledby="ac-feedback">
  <h2 id="ac-feedback">What people told him</h2>
  <p>{items.length?'The summary is Jeremiah’s. Their own words are underneath.':'Nothing yet. People you invite can tap Record on any screen.'}</p>
  {items.length>0&&<button type="button" className="ac-copy" onClick={async()=>{if(await copyText(items.map(feedbackText).join('\n\n----\n\n'))){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy it all'}</button>}
  {note&&<p className="nt-problem" role="alert">{note}</p>}
  <ol className="ac-list ac-feedback">{items.map(f=><li key={f.id}>
   <h3>{f.notes?.gist||f.lines.find(l=>l.who==='you')?.text.slice(0,140)}</h3>
   <small>{f.kind==='thoughts'&&<span>{f.by||'You'}, looking around</span>}<span>{new Date(f.at).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</span><span>{f.minutes} min</span></small>
   {f.notes&&<><Part title="Trouble" items={f.notes.trouble}/><Part title="Wants" items={f.notes.wants}/><Part title="Helped" items={f.notes.helped}/></>}
   <details><summary>Everything that was said</summary>{f.lines.map((l,i)=><p key={i}><b>{l.page||(l.who==='you'?'Them':'Jeremiah')}</b> {l.text}</p>)}</details>
   <div className="ac-row"><button type="button" className="is-remove" onClick={()=>remove(f.id)}>Remove</button></div>
  </li>)}</ol>
 </section>;
}
