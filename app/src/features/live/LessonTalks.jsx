import {useRef,useState} from 'react';
import {dropTalk,readTalks,talkText,versesLine} from '../../core/classroom/lessonTalks.js';

const local=()=>{try{return window.localStorage;}catch{return null;}};
const FOUND={strong:'This answer counted.',partial:'Partly there.',weak:'Not yet.',unscored:'Saved, not graded.'};
const when=t=>new Date(t.began).toLocaleString([],{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});

// Opened from the paused lesson. Read it, send it, or throw it away.
export default function LessonTalks(){
 const sheet=useRef(null);const [talks,setTalks]=useState(()=>readTalks(local()));const [note,setNote]=useState('');
 async function copy(t){
  try{await navigator.clipboard.writeText(talkText(t));setNote('Copied. Paste it to Claude.');}catch{setNote('Copying was blocked. Try Send instead.');}
 }
 async function send(t){
  const file=new File([talkText(t)],`Lesson one ${new Date(t.began).toISOString().slice(0,10)}.txt`,{type:'text/plain'});
  if(!navigator.canShare?.({files:[file]}))return copy(t);
  try{await navigator.share({files:[file]});}catch(e){if(e?.name!=='AbortError')await copy(t);}
 }
 if(!talks.length)return null;
 return <><button type="button" onClick={()=>{setTalks(readTalks(local()));setNote('');sheet.current?.showModal();}}>What was said</button>
  <dialog ref={sheet} className="jeremiah-sheet aloud-talks" aria-labelledby="aloud-talks-title" onClick={e=>{if(e.target===sheet.current)sheet.current.close();}}><div className="ember-inside">
   <div className="ember-line"><h2 id="aloud-talks-title">What was said</h2><button type="button" aria-label="Close" onClick={()=>sheet.current?.close()}>×</button></div>
   <p>The words are saved on this device only. The sound isn’t kept.</p>
   {note&&<p role="status"><strong>{note}</strong></p>}
   {talks.map((t,i)=><details key={t.id} open={i===0}><summary>{when(t)}<small>{t.minutes} min</small></summary>
    <div className="aloud-acts"><button type="button" onClick={()=>send(t)}>Send</button><button type="button" onClick={()=>copy(t)}>Copy</button><button type="button" onClick={()=>{dropTalk(local(),t.id);const left=readTalks(local());setTalks(left);if(!left.length)sheet.current?.close();}}>Delete</button></div>
    {t.parts.map((p,n)=><section key={n}><h3>{p.title}</h3>{p.lines.map((l,k)=><p key={k}><b>{l.who==='you'?'You':'Jeremiah'}</b> {l.text}</p>)}{versesLine(p)&&<p><i>{versesLine(p)}</i></p>}{(p.checks||[]).map((c,k)=><p key={'c'+k}><i>{c.coached&&<b>Coached. </b>}{FOUND[c.verdict]||c.verdict}</i></p>)}</section>)}
   </details>)}
  </div></dialog></>;
}
