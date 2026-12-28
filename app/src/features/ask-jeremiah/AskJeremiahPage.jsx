import {createOwnerPasskeyClient,ownerHere,passkeySupported} from '../live/ownerPasskeyClient.js';
import {accessLabel,confirmAccess} from '../live/access.js';
import {commonAnswer,loadCommonAnswers} from '../../core/ask/commonAnswers.js';
import {hasReference} from '../../core/bible/hasReference.js';
import {useSyncExternalStore,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {setBibleReaderIntent} from '../../core/bible/bibleReaderIntent.js';
import {ROUTES} from '../../app/routes';
import {askJeremiah} from '../../services/askJeremiah';
import {BrandFlame} from '../../shared/brand/BrandLogo';
import {addMessage,clearConversation as clearTalk,conversationText,getConversation,removeMessage,subscribeConversation,updateMessage} from './conversation.js';
import {verseLink} from '../notes/sermonNotes.js';
import {copyText} from './copyText.js';
import CoachHim from './CoachHim.jsx';
import {getVoice,setVoice,subscribeVoice,tapVoice,tellJeremiah,voiceFlameOn} from '../live/liveVoiceStore.js';
import {flameState} from '../live/liveFlameState.js';
import './AskJeremiahPage.css';
import {noteActivity,takeDiscovery} from '../../core/lastActivity';
import './AskRedesign.css';
import './AskPremium.css';
import './AskThread.css';
import {answerParts} from './answerParts.js';
import PageTip from '../../shared/layout/PageTip.jsx';

// General topics to start from (owner, Dec 14 2026: "think about topics that
// are more general .. one god / born again / tongues / etc"). Each suggests a
// plain question; Jeremiah answers from the standards as always.
const TOPICS=[
 {label:'One God',question:'Why did Jesus say the Lord is one?',
  reference:'Mark 12:29',words:'Hear, O Israel; The Lord our God is one Lord:',follow:'Why quote Deuteronomy here?'},
 {label:'Born again',question:'What does it mean to be born again?',
  reference:'John 3:5',words:'Except a man be born of water and of the Spirit, he cannot enter into the kingdom of God.',follow:'What did Jesus mean by water and the Spirit?'},
 {label:'Repentance',question:'How can I tell if I’ve really repented?',
  reference:'Acts 2:38',words:'Repent, and be baptized every one of you in the name of Jesus Christ for the remission of sins',follow:'What changes when someone repents?'},
 {label:'Baptism',question:'What does the Bible teach about baptism in Jesus’ name?',
  reference:'Acts 8:16',words:'only they were baptized in the name of the Lord Jesus.',follow:'Why did Philip baptize the Samaritans?'},
 {label:'The Holy Ghost',question:'What does the Bible teach about receiving the Holy Ghost?',
  reference:'Acts 2:38',words:'and ye shall receive the gift of the Holy Ghost.',follow:'Who was Peter talking to when he made that promise?'},
 {label:'Tongues',question:'What does the Bible say about speaking in tongues?',
  reference:'Acts 10:46',words:'For they heard them speak with tongues, and magnify God.',follow:'How did Peter know that Cornelius and his household had received the Holy Ghost?'},
 {label:'The name of Jesus',question:'Why is the name of Jesus important?',
  reference:'Acts 4:12',words:'Neither is there salvation in any other: for there is none other name under heaven given among men, whereby we must be saved.',follow:'What had just happened when Peter said this?'},
 {label:'Pentecost',question:'What happened on the day of Pentecost?',
  reference:'Acts 2:4',words:'And they were all filled with the Holy Ghost, and began to speak with other tongues, as the Spirit gave them utterance.',follow:'Why were people from so many nations in Jerusalem?'},
 {label:'The Shema',question:'What is the Shema in Deuteronomy 6:4?',
  reference:'Deuteronomy 6:4',words:'Hear, O Israel: The LORD our God is one LORD:',follow:'How did Jesus connect this verse to loving God?'},
];
export default function AskJeremiahPage({onNavigate}){
 // Talking or typing, it is one conversation (conversation.js).
 const messages=useSyncExternalStore(subscribeConversation,getConversation,getConversation);
 const [copied,setCopied]=useState('');
 async function copy(id,text){if(await copyText(text)){setCopied(id);setTimeout(()=>setCopied(c=>c===id?'':c),1800);}}
 const [draft,setDraft]=useState('');
 const [passage,setPassage]=useState(null);
 useEffect(()=>{
  const choice=takeDiscovery('ask');
  if(typeof choice==='string')setDraft(choice);
  else if(choice?.reference){
   setPassage(choice);
   setDraft('What does '+choice.reference+' mean in context?');
  }
 },[]);
 function readPassage(reference,translation='kjv'){
  sheet.current?.close();
  setBibleReaderIntent(reference,{translation,returnRoute:ROUTES.ASK_JEREMIAH,source:'ask'});
  onNavigate(ROUTES.BIBLE_SUPPORT);
 }
 const [busy,setBusy]=useState(false);
 const [common,setCommon]=useState([]);
 useEffect(()=>{let on=true;loadCommonAnswers().then(a=>{if(on)setCommon(a);});return()=>{on=false;};},[]);
 const [error,setError]=useState('');
 // The owner's passkey opens typed questions too (Dec 23 2026).
 const [confirming,setConfirming]=useState(false);const [needOwner,setNeedOwner]=useState(false);
 // Keep the conversation central even on large screens.
 const [drawerOpen,setDrawerOpen]=useState(false);
 const controller=useRef(null);
 const sheet=useRef(null);
 const voice=useSyncExternalStore(subscribeVoice,getVoice,getVoice);
 const phase=flameState(voice.phase,voice.live);
 const liveLabel=({connecting:'Connecting…',speaking:'Speaking',listening:'Listening',talking:'Listening',thinking:'Thinking…',error:'Try again'})[phase];
 const canTalk=voice.enabled&&voice.ready;
 const thread=useRef(null);const following=useRef(true);
 const input=useRef(null);
 useEffect(()=>{
  const conversation=thread.current;
  if(!conversation)return;
  // While he talks the words keep coming: follow them, unless they have
  // scrolled up to read something.
  if(voice.live){if(following.current)conversation.scrollTop=conversation.scrollHeight;return;}
  try{if(messages.length||busy||error)conversation.lastElementChild?.scrollIntoView({block:'end',behavior:'smooth'});else window.scrollTo(0,0);}catch{/* older browsers */}
 },[messages,busy,error,voice.live]);
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function send(text){
  let question=String(text||'').trim();
  if(!question||busy)return;
  if(passage&&!hasReference(question,passage.reference))question=question+' ('+passage.reference+')';
  noteActivity({kind:'ask',label:question.replace(/\s+/g,' ').slice(0,70)});
  setPassage(null);
  const history=messages.slice(-12).map(m=>({role:m.role,text:m.text}));
  following.current=true;addMessage({role:'user',text:question});
  setDraft('');setError('');setNeedOwner(false);
  // Basic: a common question that opens the conversation gets the approved answer at once.
  const ready=!voiceFlameOn()&&!voice.live&&!history.length&&commonAnswer(common,question);
  if(ready){addMessage({role:'assistant',text:ready.answer,verses:ready.verses,sources:[]});return;}
  setBusy(true);
  const request=new AbortController();controller.current=request;
  try{
   const result=await askJeremiah(question,history,request.signal);
   if(!request.signal.aborted){
    addMessage({role:'assistant',text:result.answer,status:result.status,verses:result.verses||[],sources:result.sources||[]});
    // On a call, he should know what was just typed and answered on the screen.
    tellJeremiah('On their screen they typed: "'+question.slice(0,500)+'" and your written answer was: "'+result.answer.slice(0,800)+'" Do not read it out; carry on from it.');
   }
  }catch(e){
   if(e.name!=='AbortError'&&[401,403,503].includes(e.status)){
    const s=await createOwnerPasskeyClient().status().catch(()=>({}));
    if(request.signal.aborted)return;
    if(s.available&&!s.verified&&!(ownerHere()&&!passkeySupported())){setNeedOwner(true);setError(accessLabel()+', and Jeremiah will answer. Your question is still here.');return;}
   }
   if(e.name!=='AbortError')setError(e.message||'Unable to answer right now. Your question is still here.');
  }finally{
   if(controller.current===request){controller.current=null;setBusy(false);}
  }
 }
 // Coach him is for the signed-in owner only; the server checks again.
 const [owner,setOwner]=useState(false);const [coaching,setCoaching]=useState(null);
 const answered=messages.some(m=>m.role==='assistant');
 useEffect(()=>{
  if(owner||!answered||!voice.ready||!passkeySupported())return undefined;
  let on=true;createOwnerPasskeyClient().status().then(s=>{if(on&&s?.verified)setOwner(true);}).catch(()=>{});
  return()=>{on=false;};
 },[owner,answered,voice.ready,messages.length]);
 const again=()=>{const last=[...getConversation()].reverse().find(m=>m.role==='user');if(!last)return;removeMessage(last.id);send(last.text);};
 async function confirmOwner(){
  setConfirming(true);
  try{if(await confirmAccess())again();}
  catch(e){setError(e.message);}
  finally{setConfirming(false);}
 }
 function clearConversation(){
  controller.current?.abort();controller.current=null;
  setPassage(null);setBusy(false);clearTalk();setVoice({hasTranscript:false});setError('');setNeedOwner(false);setDraft('');
  requestAnimationFrame(()=>input.current?.focus());
 }
 const started=messages.length>0;
 const [topic,setTopic]=useState(TOPICS[0]);
 const [expanded,setExpanded]=useState(false);
 const visibleTopics=expanded?TOPICS:TOPICS.slice(0,2).includes(topic)
  ? TOPICS.slice(0,3) : [TOPICS[0],topic,TOPICS.find(t=>t!==topic&&t!==TOPICS[0])];
 function suggest(question){
  sheet.current?.close();
  setDraft(question);
  input.current?.focus();
 }
 useLayoutEffect(()=>{
  const field=input.current;
  if(!field)return;
  field.style.height='auto';
  field.style.height=field.scrollHeight+'px';
 },[draft,started]);
 const composer=(<div className="aj-composer av-composer">
     {passage&&<div className="ask-attached">
      <button type="button" onClick={()=>readPassage(passage.reference,passage.translation)}>{passage.reference} · {passage.translation.toUpperCase()} ↗︎</button>
      <button type="button" aria-label="Dismiss passage" onClick={()=>{setPassage(null);if(draft==='What does '+passage.reference+' mean in context?')setDraft('')}}>×</button>
      <p>{passage.text}</p>
     </div>}
     {started&&<div className="aj-extras"><button type="button" onClick={()=>copy('all',conversationText())}>{copied==='all'?'Copied':'Copy conversation'}</button></div>}
     <form onSubmit={event=>{event.preventDefault();send(draft)}} aria-label="Ask a question">
      <label htmlFor="aj-question" className="aj-visually-hidden">Your Bible question</label>
      <textarea id="aj-question" ref={input} rows={1} maxLength={passage?1550:1600} value={draft} placeholder={voice.live?"Just talk, or type here…":started?"Reply to Jeremiah…":"Type your question…"} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(draft)}}} disabled={busy}/>
      <button type="submit" disabled={busy||!draft.trim()} aria-label="Send question"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 7-7 7 7M12 5v14"/></svg></button>
     </form>
    </div>);
 return <div className={'aj-page av-page ember'+(started?' is-started':'')}>
  <div className="av-frame">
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
    {!started&&<section className={'ember-room'+(passage||draft.trim()?' has-subject':'')} aria-label="Start a conversation">
     {!passage&&<button type="button" className={'ember-call '+(voice.live?'is-live':'')}
       onClick={()=>canTalk?tapVoice():input.current?.focus()} disabled={phase==='connecting'}
       aria-label={canTalk?(voice.live?'End voice conversation':'Start voice conversation'):'Type a question'}>
       <img src="/brand/ask-glass.webp" alt="" fetchPriority="high" />
       <span className="ember-invitation" aria-live="polite">{canTalk?(liveLabel||'Tap to talk'):'Ask a question'}</span>
       {canTalk&&voice.live&&<small>Tap to end</small>}
       {canTalk&&voice.live&&<span aria-hidden="true" className={'ember-sound '+phase}>{Array.from({length:17},(_,i)=><i key={i} style={{animationDelay:(i%5)*-.22+'s'}}/>)}</span>}
     </button>}
     {passage&&<h2>Let’s talk about<br/>{passage.reference}</h2>}
     <div className="ember-foot">
      <div className="ember-tools">
      {!passage&&!draft.trim()&&!voice.live&&<button type="button" className="ember-browse" onClick={()=>sheet.current?.showModal()}>
       <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h18v13H9l-5 4v-4H3zM7 9h10M7 13h6"/></svg>
       Explore questions <span aria-hidden="true">›</span>
      </button>}
      </div>
      {composer}
     </div>
     <dialog className="jeremiah-sheet" ref={sheet} aria-labelledby="ember-name" onClick={e=>{if(e.target===sheet.current)sheet.current.close()}}>
      <div className="ember-inside">
       <div className="ember-line"><h2 id="ember-name">Explore questions</h2>
        <button type="button" aria-label="Close questions" onClick={()=>sheet.current?.close()}>×</button></div>
     <section className="ask-topics-panel" aria-label="Conversation starters">
      <div className="ask-topic-strip">
       {visibleTopics.map(t=><button type="button" key={t.label} aria-pressed={topic===t} onClick={()=>setTopic(t)}>{t.label}</button>)}
       <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(open=>!open)}>{expanded?'Less':'More'}</button>
      </div>
      <div className="ask-passage" key={topic.reference+topic.label} aria-live="polite">
       <button type="button" className="ask-read" onClick={()=>readPassage(topic.reference)} aria-label={'Read '+topic.reference+' in the Bible'}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round"><path d="M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15"/></svg>
        {topic.reference} <small>KJV</small> <span aria-hidden="true">↗︎</span>
       </button>
       <blockquote>“{topic.words}”</blockquote>
       {[topic.question,topic.follow].map(q=><button type="button" className="ask-angle" key={q} onClick={()=>suggest(q+' ('+topic.reference+')')}>
        {q}<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 19 5 5m0 11V5h11"/></svg>
       </button>)}
      </div>
     </section>

     {common.length>0&&<section className="ask-common" aria-labelledby="ask-common"><h3 id="ask-common">People often ask</h3>
      {common.map(a=><button type="button" key={a.id} onClick={()=>{sheet.current?.close();send(a.question);}}>{a.question}</button>)}</section>}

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

      </div>
     </dialog>
    </section>}
    <div ref={thread} onScroll={e=>{const t=e.currentTarget;following.current=t.scrollHeight-t.scrollTop-t.clientHeight<90;}} hidden={!started} className="aj-thread" tabIndex={0} role="log" aria-label="Conversation" aria-live={voice.live?'off':'polite'} aria-relevant="additions">
     {messages.map((message,at)=><article className={'aj-message aj-message--'+message.role} key={message.id}>
      {message.role==='assistant'&&<span className="aj-message-mark" aria-hidden="true"><BrandFlame/></span>}
      <div className="aj-message-body">
       <span className="aj-visually-hidden">{message.role==='assistant'?'Jeremiah: ':'You: '}</span>
       {message.role==='assistant'
        ?answerParts(message.text).map((line,i)=><p key={i} className={line.question?'aj-asks':undefined}>{line.parts.map((part,n)=>
         part.type==='quote'?<q key={n} className="aj-word">{part.text}</q>
         :part.type==='reference'?<button type="button" key={n} className="aj-ref" onClick={()=>readPassage(part.open)} aria-label={'Read '+part.reference+' in the Bible'}>{part.text}</button>
         :part.text)}</p>)
        :<p>{message.text}</p>}
       {message.verses?.length>0&&<div className="aj-verses">{message.verses.map(r=>{const v=verseLink(r);return v?<button type="button" key={r} onClick={()=>readPassage(v.open)} aria-label={'Read '+r+' in the Bible'}>{r.replace('-','–')}</button>:<span key={r}>{r}</span>;})}</div>}
       {message.flag&&<p className="aj-flag">{message.flag}</p>}
       {message.role==='assistant'&&<div className="aj-under"><button type="button" onClick={()=>copy(message.id,message.text+(message.verses?.length?'\n'+message.verses.join('; ')+' (KJV)':''))}>{copied===message.id?'Copied':'Copy'}</button>
       {owner&&!voice.live&&messages[at-1]?.role==='user'&&coaching!==message.id&&<button type="button" onClick={()=>setCoaching(message.id)}>Coach him</button>}
       {message.sources?.length>0&&<details className="aj-sources" aria-label="Teaching sources"><summary>Where this comes from</summary><ul className="aj-source-list">{message.sources.map(source=><li key={source.id}>{source.title}</li>)}</ul></details>}</div>}
       {owner&&coaching===message.id&&messages[at-1]?.role==='user'&&<CoachHim question={messages[at-1].text} first={message.text}
        history={messages.slice(0,at-1).slice(-12).map(m=>({role:m.role,text:m.text}))}
        onKept={r=>updateMessage(message.id,r)} onClose={()=>setCoaching(null)}/>}
      </div>
     </article>)}
     {busy&&<div className="aj-typing" role="status"><span className="aj-message-mark"><BrandFlame/></span><span>Jeremiah is opening the Word…</span></div>}
     {error&&<div className={'aj-error'+(needOwner?' aj-confirm':'')} role="alert"><p>{error}</p><button type="button" disabled={busy||confirming} onClick={needOwner?confirmOwner:again}>{confirming?'Checking…':needOwner?accessLabel():'Try again'}</button></div>}
    </div>
    {started&&composer}
   </section>
  </div>
 </div>;
}
