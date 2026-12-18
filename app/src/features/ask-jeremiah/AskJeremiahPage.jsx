import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ROUTES} from '../../app/routes';
import {askJeremiah} from '../../services/askJeremiah';
import {BrandFlame} from '../../shared/brand/BrandLogo';
import './AskJeremiahPage.css';
import {noteActivity,takeDiscovery} from '../../core/lastActivity';
import './AskRedesign.css';
import './AskPremium.css';
import PageTip from '../../shared/layout/PageTip.jsx';

const SESSION_KEY='jeremiah.ask.messages.v1';
// General topics to start from (owner, Dec 14 2026: "think about topics that
// are more general .. one god / born again / tongues / etc"). Each suggests a
// plain question; Jeremiah answers from the standards as always.
const TOPICS=[
 {label:'One God',question:'Why did Jesus say the Lord is one?'},
 {label:'Born again',question:'What does it mean to be born again?'},
 {label:'Repentance',question:'How can I tell if I’ve really repented?'},
 {label:'Baptism',question:'What does the Bible teach about baptism in Jesus’ name?'},
 {label:'The Holy Ghost',question:'What does the Bible teach about receiving the Holy Ghost?'},
 {label:'Tongues',question:'What does the Bible say about speaking in tongues?'},
 {label:'The name of Jesus',question:'Why is the name of Jesus important?'},
 {label:'Pentecost',question:'What happened on the day of Pentecost?'},
 {label:'The Shema',question:'What is the Shema in Deuteronomy 6:4?'},
];
function restoreConversation(){
 try{
  const saved=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'[]');
  return Array.isArray(saved)?saved.filter(m=>['user','assistant'].includes(m.role)&&typeof m.text==='string').slice(-30):[];
 }catch{return [];}
}
export default function AskJeremiahPage({onNavigate}){
 const [messages,setMessages]=useState(restoreConversation);
 const [draft,setDraft]=useState('');
 useEffect(()=>{
  const question=takeDiscovery('ask');
  if(question)setDraft(question);
 },[]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 // Standards drawer: open beside the chat on desktop, collapsed elsewhere.
 const [drawerOpen,setDrawerOpen]=useState(()=>{try{return window.matchMedia('(min-width: 1100px)').matches;}catch{return false;}});
 const controller=useRef(null);
 const thread=useRef(null);
 const input=useRef(null);
 useEffect(()=>{try{sessionStorage.setItem(SESSION_KEY,JSON.stringify(messages.slice(-30)));}catch{/* session storage optional */}},[messages]);
 useEffect(()=>{
  const conversation=thread.current;
  if(!conversation)return;
  conversation.scrollTop=messages.length?conversation.scrollHeight:0;
  // On phones the whole page scrolls (no inner box): bring the newest message into view.
  try{if(messages.length||busy||error)conversation.lastElementChild?.scrollIntoView({block:'end',behavior:'smooth'});else window.scrollTo(0,0);}catch{/* older browsers */}
 },[messages,busy,error]);
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function send(text){
  if(String(text||'').trim())noteActivity({kind:'ask',label:String(text).trim().replace(/\s+/g,' ').slice(0,70)});
  const question=String(text||'').trim();
  if(!question||busy)return;
  const history=messages.slice(-6).map(m=>({role:m.role,text:m.text}));
  setMessages(prev=>[...prev,{id:Date.now()+'-u',role:'user',text:question}]);
  setDraft('');setError('');setBusy(true);
  const request=new AbortController();controller.current=request;
  try{
   const result=await askJeremiah(question,history,request.signal);
   if(!request.signal.aborted)setMessages(prev=>[...prev,{
    id:Date.now()+'-a',role:'assistant',text:result.answer,
    status:result.status,sources:result.sources||[]
   }]);
  }catch(e){
   if(e.name!=='AbortError')setError(e.message||'Unable to answer right now. Your question is still here.');
  }finally{
   if(controller.current===request){controller.current=null;setBusy(false);}
  }
 }
 function clearConversation(){
  controller.current?.abort();controller.current=null;
  setBusy(false);setMessages([]);setError('');setDraft('');
  requestAnimationFrame(()=>input.current?.focus());
 }
 const lastQuestion=[...messages].reverse().find(m=>m.role==='user')?.text;
 const started=messages.length>0;
 const [firstTopic,setFirstTopic]=useState(0);
 useLayoutEffect(()=>{
  const field=input.current;
  if(!field)return;
  field.style.height='auto';
  field.style.height=field.scrollHeight+'px';
 },[draft,started]);
 const composer=(<div className="aj-composer av-composer">
     <form onSubmit={event=>{event.preventDefault();send(draft)}} aria-label="Ask a question">
      <label htmlFor="aj-question" className="aj-visually-hidden">Your Bible question</label>
      <textarea id="aj-question" ref={input} rows={1} maxLength={1600} value={draft} placeholder="Ask a Bible question…" onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(draft)}}} disabled={busy}/>
      <button type="submit" disabled={busy||!draft.trim()} aria-label="Send question"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg></button>
     </form>
    </div>);
 return <div className={'aj-page av-page'+(started?' is-started':'')}>
  <div className="av-frame">
   <details className="av-drawer" open={drawerOpen} onToggle={e=>setDrawerOpen(e.currentTarget.open)}>
    <summary><span className="av-drawer-icon" aria-hidden="true">≡</span><span>Teaching standards</span></summary>
    <div className="av-drawer-body">
     <span className="aj-overline">HOW JEREMIAH ANSWERS</span>
     <p><strong>The Word comes first.</strong> Answers come from Jeremiah’s approved teaching material, with the King James Bible as the primary text.</p>
     <ul className="av-standards">
      <li><span>OG</span><div><strong>The One True God</strong><small>From Deuteronomy 6:4 to the apostles</small></div></li>
      <li><span>NB</span><div><strong>The New Birth</strong><small>Repentance, baptism, the Holy Ghost</small></div></li>
     </ul>
     <p className="av-drawer-note">If a subject is not in the standards yet, Jeremiah says so instead of guessing.</p>
    </div>
   </details>
   <section className="aj-chat av-chat" aria-label="Ask Jeremiah conversation">
    <header className="av-header page-bar">
     <div className="av-topline">
      <button type="button" className="av-home" onClick={()=>onNavigate(ROUTES.HOME)} aria-label="Jeremiah home"><BrandFlame/><span>Jeremiah</span></button>
      {started&&<button type="button" className="aj-reset" onClick={clearConversation} aria-label="New conversation">New</button>}
     </div>
     {/* No flame or mic in the header (owner, Dec 14 2026). */}
     <div className="av-identity">
      <div className="av-title">
       <h1>Ask Jeremiah</h1><PageTip page="ask"/>
      </div>
     </div>
    </header>
    {!started&&<section className="ask-start" aria-labelledby="ask-prompt">
     <BrandFlame/>
     <h2 id="ask-prompt">What’s on your mind?</h2>
     {composer}
     <div className="ask-examples">
      <div className="ask-example-head">
       <h3>Suggested questions</h3>
       <button type="button" onClick={()=>setFirstTopic(i=>(i+3)%TOPICS.length)} aria-label="Show more suggested questions">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
         <path d="M20 10a8.2 8.2 0 0 0-14-4L3 9m0-6v6h6M4 14a8.2 8.2 0 0 0 14 4l3-3m0 6v-6h-6"/>
        </svg>More
       </button>
      </div>
      <div className="ask-examples-list" aria-live="polite">
       {TOPICS.slice(firstTopic,firstTopic+3).map(({question})=><button key={question} type="button"
        onClick={()=>{setDraft(question);input.current?.focus()}}>
        {question}
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
         <path d="M19 19 5 5m0 11V5h11"/>
        </svg>
       </button>)}
      </div>
     </div>
    </section>}
    <div ref={thread} hidden={!started} className="aj-thread" tabIndex={0} role="log" aria-label="Conversation" aria-live="polite" aria-relevant="additions">
     {messages.map(message=><article className={'aj-message aj-message--'+message.role} key={message.id}>
      {message.role==='assistant'&&<span className="aj-message-mark" aria-hidden="true"><BrandFlame/></span>}
      <div className="aj-message-body">
       {message.role==='assistant'&&<div className="aj-message-byline">JEREMIAH</div>}
       <p>{message.text}</p>
       {message.role==='assistant'&&message.sources?.length>0&&<details className="aj-sources" aria-label="Teaching sources"><summary>Explore the teaching sources</summary><div className="aj-source-list">{message.sources.map(source=><span key={source.id} className="aj-source" title={source.title}>{source.title} · {source.id}</span>)}</div></details>}
      </div>
     </article>)}
     {busy&&<div className="aj-typing" role="status"><span className="aj-message-mark"><BrandFlame/></span><span>Jeremiah is considering your question<span className="aj-typing-dots">···</span></span></div>}
     {error&&<div className="aj-error" role="alert"><p>{error}</p><button type="button" disabled={busy} onClick={()=>{setMessages(prev=>prev.slice(0,-1));send(lastQuestion)}}>Try again</button></div>}
    </div>
    {started&&composer}
   </section>
  </div>
 </div>;
}
