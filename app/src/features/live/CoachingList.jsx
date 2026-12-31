import ToolWait from './ToolWait.jsx';
import {useEffect,useState} from 'react';
import {draftGuideline,editGuideline,listCoaching,removeCoaching} from '../../services/askJeremiah.js';
import {copyText} from '../ask-jeremiah/copyText.js';

// Everything the owner has taught him with Coach him. Only the guidelines go to
// Jeremiah (server/coaching.mjs); the answers stay here for the owner.
const words=l=>[`They said: ${l.question}`,...(l.rounds||[]).flatMap(r=>[`He said: ${r.answer}`,`You told him: ${r.note}`]),`The answer you liked: ${l.kept}`,`Guideline: ${l.guide||''}`].join('\n');
function Lesson({lesson:l,onChange,onRemove}){
 const [text,setText]=useState(null);const [busy,setBusy]=useState('');const [error,setError]=useState('');
 async function work(name,job){setBusy(name);setError('');try{await job();}catch(e){setError(e.message);}setBusy('');}
 const save=()=>work('save',async()=>{const r=await editGuideline(l.id,text.trim());onChange({...l,guide:r.guide});setText(null);});
 const rewrite=()=>work('rewrite',async()=>{const r=await draftGuideline({question:l.question,rounds:l.rounds,kept:l.kept});if(r.guide)setText(r.guide);});
 return <li>
  {text===null?(l.guide||'No guideline saved with this one').split(/\n+/).map((g,i)=><h3 key={i}>{g}</h3>)
   :<textarea className="ac-guide" aria-label="Guideline" rows={5} maxLength={400} value={text} onChange={e=>setText(e.target.value)} disabled={!!busy}/>}
  {error&&<p className="nt-problem" role="alert">{error}</p>}
  <div className="ac-row">{text===null
   ?<><button type="button" onClick={()=>setText(l.guide||'')}>Change it</button><button type="button" className="is-remove" onClick={onRemove}>Remove</button></>
   :<><button type="button" onClick={save} disabled={!!busy||!text.trim()}>{busy==='save'?'Saving…':'Save'}</button>
    {l.rounds?.length>0&&<button type="button" onClick={rewrite} disabled={!!busy}>{busy==='rewrite'?'Writing…':'Write it for me'}</button>}
    <button type="button" onClick={()=>setText(null)} disabled={!!busy}>Cancel</button></>}</div>
  <details><summary>Where this came from</summary><p><b>They said:</b> {l.question}</p>{(l.rounds||[]).map((r,i)=><p key={i}><b>You told him:</b> {r.note}</p>)}<p><b>The answer you liked:</b> {l.kept}</p></details>
 </li>;
}
export default function CoachingList(){
 const [lessons,setLessons]=useState(null),[failed,setFailed]=useState(false);const [note,setNote]=useState('');const [copied,setCopied]=useState(false);
 useEffect(()=>{let on=true;listCoaching().then(r=>{if(on)setLessons(r.lessons||[]);}).catch(()=>{if(on)setFailed(true);});return()=>{on=false;};},[]);
 if(!lessons)return <ToolWait failed={failed}/>;
 async function remove(id){setNote('');try{await removeCoaching(id);setLessons(x=>x.filter(l=>l.id!==id));}catch(e){setNote(e.message);}}
 return <section className="ac-taught" aria-labelledby="ac-taught">
  <h2 id="ac-taught">What you’ve taught him</h2>
  <p>{lessons.length?'These are guidelines for how he talks, never what he teaches. He never sees the answers themselves, so he can’t recite them.':'Nothing yet. In Chat, tap Coach him under one of his answers.'}</p>
  {lessons.length>0&&<button type="button" className="ac-copy" onClick={async()=>{if(await copyText(lessons.map(words).join('\n\n----\n\n'))){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy all your coaching'}</button>}
  {note&&<p className="nt-problem" role="alert">{note}</p>}
  <ol className="ac-list">{lessons.map(l=><Lesson key={l.id} lesson={l} onRemove={()=>remove(l.id)} onChange={n=>setLessons(x=>x.map(o=>o.id===n.id?n:o))}/>)}</ol>
 </section>;
}
