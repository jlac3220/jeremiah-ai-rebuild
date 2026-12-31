import {useEffect,useState} from 'react';
import {bibleWords,forgetCommonAnswers,notKjv} from '../../core/ask/commonAnswers.js';
import ToolWait from './ToolWait.jsx';
import {listBasicAnswers,saveBasicAnswer} from '../../services/askJeremiah.js';

// The owner reads each common answer once and approves it, in his own words if he likes.
// Approved ones are what Basic says. Nothing else on this page reaches anybody.
let bible;
async function offKjv(text){
 if(!/[“"]/.test(text))return '';
 bible||=import('../../core/practice/bibleSearch.js').then(m=>m.loadBibleText()).then(bibleWords);
 try{return notKjv(text,await bible)[0]||'';}catch{bible=null;throw new Error('I couldn’t load the Bible to check the quotations. Please try again.');}
}
function Answer({a,onChange}){
 const [text,setText]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function save(status,answer){
  setBusy(true);setError('');
  try{
   const off=await offKjv(answer);
   if(off)throw new Error(`These words are in quotation marks but aren’t word for word KJV: “${off}”. Fix them, or take the quotation marks off.`);
   const r=await saveBasicAnswer({id:a.id,status,answer});setText(null);onChange({...a,status:r.status,answer:r.answer});
  }catch(e){setError(e.message);}
  setBusy(false);
 }
 const ok=a.status==='approved';
 return <li className={ok?'is-approved':''}>
  <h3>{a.question}</h3>
  {text===null?<p>{a.answer}</p>:<textarea className="ac-guide" aria-label={'Your answer to '+a.question} rows={9} maxLength={1200} value={text} onChange={e=>setText(e.target.value)} disabled={busy}/>}
  <small><b>{a.verses.join('; ')}</b><span>{a.standards.join(', ')}</span></small>
  {error&&<p className="nt-problem" role="alert">{error}</p>}
  <div className="ac-row ac-approve">{text!==null
   ?<><button type="button" className="is-yes" disabled={busy||text.trim().length<20} onClick={()=>save('approved',text)}>{busy?'Saving…':'Save and approve'}</button><button type="button" disabled={busy} onClick={()=>setText(null)}>Cancel</button></>
   :ok?<><span role="status">Approved</span><button type="button" onClick={()=>setText(a.answer)}>Change it</button><button type="button" className="is-remove" disabled={busy} onClick={()=>save('draft',a.answer)}>Take it back</button></>
   :<><button type="button" className="is-yes" disabled={busy} onClick={()=>save('approved',a.answer)}>{busy?'Saving…':'Approve'}</button><button type="button" onClick={()=>setText(a.answer)}>Change it</button></>}</div>
 </li>;
}
export default function BasicAnswers(){
 const [answers,setAnswers]=useState(null),[all,setAll]=useState(false),[failed,setFailed]=useState(false);
 useEffect(()=>{let on=true;listBasicAnswers().then(r=>{if(on)setAnswers(r.answers||[]);}).catch(()=>{if(on)setFailed(true);});return()=>{on=false;};},[]);
 if(!answers?.length)return <ToolWait failed={failed||Boolean(answers)}/>;
 const done=answers.filter(a=>a.status==='approved').length;
 // What is still to read comes first, but a row never jumps while he is on this page.
 const shown=all?answers:answers.slice(0,3);
 const change=n=>{forgetCommonAnswers();setAnswers(x=>x.map(o=>o.id===n.id?n:o));};
 return <section className="ac-taught" aria-labelledby="ac-basic">
  <h2 id="ac-basic">Basic answers</h2>
  <p>{done} of {answers.length} approved. These are the questions people ask most, answered from your standards. Once you approve one, Basic gives that answer at no cost. The rest stay here.</p>
  <ol className="ac-list">{shown.map(a=><Answer key={a.id} a={a} onChange={change}/>)}</ol>
  {answers.length>3&&<button type="button" className="ac-copy" aria-expanded={all} onClick={()=>setAll(v=>!v)}>{all?'Show fewer':`Show all ${answers.length}`}</button>}
 </section>;
}
