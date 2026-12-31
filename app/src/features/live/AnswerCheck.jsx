import {useEffect,useRef,useState} from 'react';
import {askJeremiah} from '../../services/askJeremiah.js';
import {copyText} from '../ask-jeremiah/copyText.js';
import {createOwnerPasskeyClient} from './ownerPasskeyClient.js';
import {accessLabel,confirmAccess} from './access.js';
import {ANSWER_QUESTIONS,readRight} from './answerQuestions.js';
import '../notes/NotesPage.css';
import CoachingList from './CoachingList.jsx';
import HisVoice from './HisVoice.jsx';
import HearHimRead from './HearHimRead.jsx';
import FeedbackList from './FeedbackList.jsx';
import ShortCall from './ShortCall.jsx';
import BasicAnswers from './BasicAnswers.jsx';
import AnswerWays from './AnswerWays.jsx';
import {toolName} from './ownerTools.js';
import './AnswerCheck.css';

// Owner only, preview builds only. The menu is the Admin side of his Profile (OwnerMenu.jsx);
// each tool opens here, on its own page.
const PAGES={feedback:FeedbackList,basic:BasicAnswers,coaching:CoachingList,ways:AnswerWays,ending:ShortCall,voice:HisVoice,read:HearHimRead,questions:null};
const here=()=>{const t=window.location.hash.split('/')[1]||'';return Object.hasOwn(PAGES,t)?t:'';};
// Asks Jeremiah every question fresh, through
// the same typed door and mind he uses everywhere, so a change is judged on all
// of them and not on the last call. Opened from Profile; not in the menu.
const mark=r=>r===true?'Read the right standards':r===false?'Read the wrong standards':'';
export default function AnswerCheck({onBack}){
 const [results,setResults]=useState([]);const [state,setState]=useState('ready');const [note,setNote]=useState('');const [copied,setCopied]=useState(false);
 const stop=useRef(false);
 const [tool,setTool]=useState(here),[turn,setTurn]=useState(0);
 useEffect(()=>{
  const move=()=>{setTool(here());window.scrollTo(0,0);},again=()=>setTurn(n=>n+1);
  window.addEventListener('hashchange',move);window.addEventListener('jeremiah:tools-open',again);
  return()=>{window.removeEventListener('hashchange',move);window.removeEventListener('jeremiah:tools-open',again);};
 },[]);
 const leave=useRef(onBack);leave.current=onBack;
 useEffect(()=>{if(!tool)leave.current();},[tool]);
 async function run(from=results.length){
  stop.current=false;setNote('');setState('running');
  const done=from?[...results]:[];if(!from)setResults([]);
  for(let i=done.length;i<ANSWER_QUESTIONS.length&&!stop.current;i++){
   const q=ANSWER_QUESTIONS[i],began=Date.now();
   try{
    const a=await askJeremiah(q.ask,[]);
    done.push({ask:q.ask,answer:a.answer,verses:a.verses||[],sources:a.sources||[],right:readRight(q,a.sources),seconds:Math.round((Date.now()-began)/100)/10});
    setResults([...done]);
   }catch(e){
    if([401,403,503].includes(e.status)){
     const s=await createOwnerPasskeyClient().status().catch(()=>({}));
     if(s.available&&!s.verified){setState('owner');return;}
    }
    setNote(`Stopped at question ${i+1}: ${e.message}`);setState('ready');return;
   }
  }
  setState('ready');
 }
 async function confirm(){try{if(await confirmAccess())void run();}catch(e){setNote(e.message);}}
 const graded=results.filter(r=>r.right!==null),right=graded.filter(r=>r.right).length;
 const all=results.length===ANSWER_QUESTIONS.length;
 const pace=results.length?Math.round(results.reduce((n,r)=>n+r.seconds,0)/results.length*10)/10:0;
 const report=()=>`Jeremiah answer check\n${results.length} questions. Right standards: ${right} of ${graded.length}. Average ${pace} seconds.\n\n`+results.map((r,i)=>`${i+1}. ${r.ask}\n${r.answer}\n[${[r.verses.join('; '),'read '+(r.sources.map(s=>s.id).join(', ')||'nothing'),mark(r.right),r.seconds+'s'].filter(Boolean).join(' | ')}]`).join('\n\n');
 const Tool=PAGES[tool];
 return <div className="ld-page ld-nav-page pf-page nt-page"><div className="ld-content">
  <header className="ld-header page-bar"><h1 className="page-bar-title">{toolName(tool)}</h1></header>
  <div className="ac-body">
   <button type="button" className="nt-back" onClick={onBack}>‹ Admin</button>
   {Tool&&<div className="ac-one" key={tool+turn}><Tool/></div>}
   {tool==='questions'&&<>
   <h2>{results.length?`${results.length} of ${ANSWER_QUESTIONS.length} asked`:`${ANSWER_QUESTIONS.length} real questions, one after another`}</h2>
   <p>{results.length?`He read the right standards on ${right} of ${graded.length}. Average ${pace} seconds each.`:'Jeremiah answers each one fresh. It takes a few minutes and uses his Live budget, so keep this page open.'}</p>
   {state==='running'?<button type="button" className="nt-gold" onClick={()=>{stop.current=true;}}>Stop after this one</button>
    :state==='owner'?<button type="button" className="nt-gold" onClick={confirm}>{accessLabel()}</button>
    :<button type="button" className="nt-gold" onClick={()=>run(all?0:results.length)}>{all?'Ask them all again':results.length?'Keep going':'Start'}</button>}
   {results.length>0&&<button type="button" className="ac-copy" onClick={async()=>{if(await copyText(report())){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy all the answers'}</button>}
   {note&&<p className="nt-problem" role="alert">{note}</p>}
   <ol className="ac-list">{results.map((r,i)=><li key={i}><h3>{r.ask}</h3><p>{r.answer}</p>
    <small>{r.verses.length>0&&<b>{r.verses.join('; ')}</b>}{r.right!==null&&<span className={r.right?'':'is-off'}>{mark(r.right)}</span>}<span>{r.seconds}s</span></small></li>)}</ol>
   {state==='running'&&<p role="status">Asking: {ANSWER_QUESTIONS[results.length]?.ask}</p>}
   </>}
  </div>
 </div></div>;
}
