import {useEffect,useState} from 'react';
import {listCoaching,removeCoaching} from '../../services/askJeremiah.js';
import {copyText} from '../ask-jeremiah/copyText.js';

// Everything the owner has kept from Coach him. The newest six are in front of
// him before every typed answer (server/coaching.mjs).
const words=l=>[`They said: ${l.question}`,...(l.rounds||[]).flatMap(r=>[`He said: ${r.answer}`,`You told him: ${r.note}`]),`You kept: ${l.kept}`].join('\n');
export default function CoachingList(){
 const [lessons,setLessons]=useState(null);const [note,setNote]=useState('');const [copied,setCopied]=useState(false);
 useEffect(()=>{let on=true;listCoaching().then(r=>{if(on)setLessons(r.lessons||[]);}).catch(()=>{});return()=>{on=false;};},[]);
 if(!lessons)return null;
 async function remove(id){setNote('');try{await removeCoaching(id);setLessons(x=>x.filter(l=>l.id!==id));}catch(e){setNote(e.message);}}
 return <section className="ac-taught" aria-labelledby="ac-taught">
  <h2 id="ac-taught">What you’ve taught him</h2>
  <p>{lessons.length?'The newest six are in front of him before every typed answer. They teach him how to talk, never what to teach.':'Nothing yet. In Chat, tap Coach him under one of his answers.'}</p>
  {lessons.length>0&&<button type="button" className="ac-copy" onClick={async()=>{if(await copyText(lessons.map(words).join('\n\n----\n\n'))){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy all your coaching'}</button>}
  {note&&<p className="nt-problem" role="alert">{note}</p>}
  <ol className="ac-list">{lessons.map(l=><li key={l.id}><h3>{l.question}</h3>{(l.rounds||[]).map((r,i)=><p key={i}><b>You told him:</b> {r.note}</p>)}<p>{l.kept}</p>
   <button type="button" className="ac-remove" onClick={()=>remove(l.id)}>Remove</button></li>)}</ol>
 </section>;
}
