import {useEffect,useRef,useState} from 'react';
import {ROUTES} from '../../app/routes';
import {askJeremiah} from '../../services/askJeremiah';
import {LIVE_MOCK_PREVIEW_BUILD} from '../live/liveRoute.js';
import {BrandFlame} from '../../shared/brand/BrandLogo';
import VoicePresence from '../../shared/voice/VoicePresence';
import {AskReturnBar} from './ContinueInAsk.jsx';
import {peekHandoff,takeHandoff,readReturn,beginReturn,dismissReturn,returnRoute} from './askHandoff.js';
import './AskJeremiahPage.css';
import './AskRedesign.css';

const SESSION_KEY='jeremiah.ask.messages.v1';
const STARTERS=[
 {tag:'OG',label:'The One True God',reference:'Deuteronomy 6:4',question:'What does Deuteronomy 6:4 teach about the one God?'},
 {tag:'NB',label:'The New Birth',reference:'John 3:5',question:'Why does Scripture teach that we need to be born again?'},
 {tag:'NB',label:'Baptism in Jesus’ name',reference:'Acts 2:38',question:'What do the New Birth standards teach about baptism in Jesus’ name?'},
 {tag:'NB',label:'Receiving the Holy Ghost',reference:'Acts 2:4',question:'What do the standards teach about receiving the Holy Spirit?'}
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
  if(conversation)conversation.scrollTop=messages.length?conversation.scrollHeight:0;
 },[messages,busy,error]);
 useEffect(()=>()=>controller.current?.abort(),[]);
 // Handoff from a lesson or Practice (#127): only the learner's chosen
 // question arrives, and it is sent once. The deferred take keeps a
 // development double-mount from sending it twice.
 const [returnTo,setReturnTo]=useState(()=>peekHandoff()?.from||readReturn());
 useEffect(()=>{
  const t=setTimeout(()=>{const h=takeHandoff();if(h){setReturnTo(h.from);send(h.question);}},0);
  return ()=>clearTimeout(t);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 function goBack(){
  const from=beginReturn();setReturnTo(null);
  if(!from)return;
  // Practice lives outside the app shell (App.jsx): the hash switches to it.
  if(returnRoute(from)==='practice'){window.location.hash='practice';return;}
  onNavigate(ROUTES.CLASSROOM_LESSON);
 }
 async function send(text){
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
      {started&&<button type="button" className="aj-reset" onClick={clearConversation}>New conversation</button>}
     </div>
     <div className="av-identity">
      <VoicePresence mood={busy?'thinking':'preparing'} className="av-presence"/>
      <div className="av-title">
       <h1>Ask Jeremiah</h1>
       <p>Your Bible teacher. Scripture first, King James Version.</p>
      </div>
     </div>
     {LIVE_MOCK_PREVIEW_BUILD&&<TalkEntry/>}
     <AskReturnBar from={returnTo} onBack={goBack} onDismiss={()=>{dismissReturn();setReturnTo(null);}}/>
    </header>
    <div ref={thread} className="aj-thread" tabIndex={0} role="log" aria-label="Conversation" aria-live="polite" aria-relevant="additions">
     {!started&&<div className="aj-welcome av-welcome">
      <h2>What would you like to understand?</h2>
      <p>Type your question below in your own words, or begin with one of these.</p>
      <div className="aj-starters av-starters" aria-label="Suggested questions">{STARTERS.map(s=><button type="button" key={s.label} onClick={()=>send(s.question)} disabled={busy}><span className="av-starter-tag">{s.tag}</span><span className="av-starter-copy"><strong>{s.label}</strong><small>{s.reference}</small></span><span aria-hidden="true">↗</span></button>)}</div>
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
