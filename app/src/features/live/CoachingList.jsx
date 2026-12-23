import {useEffect,useState} from 'react';
import {listCoaching,removeCoaching} from '../../services/askJeremiah.js';
import {copyText} from '../ask-jeremiah/copyText.js';

// Everything the owner has taught him with Coach him. Only the guidelines go to
// Jeremiah (server/coaching.mjs); the answers stay here for the owner.
const words=l=>[`They said: ${l.question}`,...(l.rounds||[]).flatMap(r=>[`He said: ${r.answer}`,`You told him: ${r.note}`]),`The answer you liked: ${l.kept}`,`Guideline: ${l.guide||''}`].join('\n');
export default function CoachingList(){
 const [lessons,setLessons]=useState(null);const [note,setNote]=useState('');const [copied,setCopied]=useState(false);
 useEffect(()=>{let on=true;listCoaching().then(r=>{if(on)setLessons(r.lessons||[]);}).catch(()=>{});return()=>{on=false;};},[]);
 if(!lessons)return null;
 async function remove(id){setNote('');try{await removeCoaching(id);setLessons(x=>x.filter(l=>l.id!==id));}catch(e){setNote(e.message);}}
 return <section className="ac-taught" aria-labelledby="ac-taught">
  <h2 id="ac-taught">What you’ve taught him</h2>
  <p>{lessons.length?'These are guidelines for how he talks, never what he teaches. He never sees the answers themselves, so he can’t recite them.':'Nothing yet. In Chat, tap Coach him under one of his answers.'}</p>
  {lessons.length>0&&<button type="button" className="ac-copy" onClick={async()=>{if(await copyText(lessons.map(words).join('\n\n----\n\n'))){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy all your coaching'}</button>}
  {note&&<p className="nt-problem" role="alert">{note}</p>}
  <ol className="ac-list">{lessons.map(l=><li key={l.id}><h3>{l.guide||'No guideline saved with this one'}</h3><details><summary>Where this came from</summary><p><b>They said:</b> {l.question}</p>{(l.rounds||[]).map((r,i)=><p key={i}><b>You told him:</b> {r.note}</p>)}<p><b>The answer you liked:</b> {l.kept}</p></details>
   <button type="button" className="ac-remove" onClick={()=>remove(l.id)}>Remove</button></li>)}</ol>
 </section>;
}
