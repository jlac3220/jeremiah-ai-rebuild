import {useEffect,useRef,useState} from 'react';
import {ROUTES} from '../../app/routes';
import {askJeremiah} from '../../services/askJeremiah';
import {LIVE_MOCK_PREVIEW_BUILD} from '../live/liveRoute.js';
import {BrandFlame} from '../../shared/brand/BrandLogo';
import VoicePresence from '../../shared/voice/VoicePresence';
import './AskJeremiahPage.css';
import {noteActivity} from '../../core/lastActivity';
import './AskRedesign.css';
import './AskPremium.css';

const SESSION_KEY='jeremiah.ask.messages.v1';
// General topics to start from (owner, Dec 14 2026: "think about topics that
// are more general .. one god / born again / tongues / etc"). Each sends a
// plain question; Jeremiah answers from the standards as always.
const TOPICS=[
 {label:'One God',question:'What does the Bible teach about the one God?'},
 {label:'Born again',question:'What does it mean to be born again?'},
 {label:'Repentance',question:'What does the Bible teach about repentance?'},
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
  setBusy(false);setMessages([]);setError('');setDraft('');input.current?.focus();
 }
 const lastQuestion=[...messages].reverse().find(m=>m.role==='user')?.text;
 const started=messages.length>0;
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
    <header className="av-header">
     <div className="av-topline">
      <button type="button" className="av-home" onClick={()=>onNavigate(ROUTES.HOME)} aria-label="Jeremiah home"><BrandFlame/><span>Jeremiah</span></button>
      {started&&<button type="button" className="aj-reset" onClick={clearConversation} aria-label="New conversation">New</button>}
     </div>
     <div className="av-identity">
      <VoicePresence mood={busy?'thinking':'preparing'} className="av-presence"/>
      <div className="av-title">
       <h1>Ask Jeremiah</h1>
       <p>Your Bible teacher. Scripture first, King James Version.</p>
      </div>
     </div>
     {LIVE_MOCK_PREVIEW_BUILD&&<TalkEntry/>}
    </header>
    <div ref={thread} className="aj-thread" tabIndex={0} role="log" aria-label="Conversation" aria-live="polite" aria-relevant="additions">
     {/* Conversation-first welcome (owner, Dec 14 2026: Ask "kind of generic",
         "don't copy the home page"): Jeremiah opens the conversation and the
         starters are questions you can tap to ask. */}
     {!started&&<div className="aj-welcome av-welcome ask-open">
      <article className="aj-message aj-message--assistant ask-open-msg">
       <span className="aj-message-mark" aria-hidden="true"><BrandFlame/></span>
       <div className="aj-message-body">
        <div className="aj-message-byline">JEREMIAH</div>
        <h2>What would you like to understand?</h2>
        <p>Ask anything in your own words below.</p>
       </div>
      </article>
      <p className="ask-topics-h">Or start with a topic</p>
      <div className="ask-topics" aria-label="Topics">{TOPICS.map(t=><button type="button" key={t.label} className="ask-topic" onClick={()=>send(t.question)} disabled={busy}>{t.label}</button>)}</div>
     </div>}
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
    <div className="aj-composer av-composer">
     <form onSubmit={event=>{event.preventDefault();send(draft)}} aria-label="Ask a question">
      <label htmlFor="aj-question" className="aj-visually-hidden">Your question about the standards</label>
      <textarea id="aj-question" ref={input} rows={1} maxLength={1600} value={draft} placeholder="Ask Jeremiah about Scripture…" onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(draft)}}} disabled={busy}/>
      <button type="submit" disabled={busy||!draft.trim()} aria-label="Send question"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg></button>
     </form>
     <p>Scripture-grounded · Within Jeremiah’s current teaching</p>
     <p className="aj-voice-note" data-voice={LIVE_MOCK_PREVIEW_BUILD?'owner-preview':'unavailable'}>{LIVE_MOCK_PREVIEW_BUILD?'Voice is an owner-only preview and may be off. Typing always works.':'Voice conversation is not available yet. Please type your question.'}</p>
    </div>
   </section>
  </div>
 </div>;
}

// Spoken conversation entry (#81 7390915920). Preview builds only: the
// screen it opens is owner-only and its server route stays closed (404/503)
// until the owner's preview configuration and approvals are in place.
function TalkEntry(){
 return <a className="aj-talk" href="#live-voice" aria-label="Talk with Jeremiah (spoken conversation, owner preview)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>Talk with Jeremiah</span><small>Owner preview</small></a>;
}
