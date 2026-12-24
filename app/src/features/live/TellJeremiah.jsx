import {useEffect,useRef,useState} from 'react';
import {createRealtimeTalk} from './realtimeTalkClient.js';
import {createOwnerPasskeyClient,passkeyProblem,passkeySupported} from './ownerPasskeyClient.js';
import {flameState} from './liveFlameState.js';
import {borrowFlame,voiceBusy} from './liveVoiceStore.js';
import {keepDraft,readDraft,saidSomething,spoken} from './feedbackDraft.js';
import '../profile/ProfilePage.css';
import '../notes/NotesPage.css';
import './AnswerCheck.css';

// Tell Jeremiah what you think of the app (owner, Dec 24 2026). A short call where he
// asks and listens. Nothing is sent until the person has read it and says so.
const local=()=>{try{return window.localStorage;}catch{return null;}};
const HELLO='Hi, it’s Jeremiah. I’d love to hear what the app has been like for you, good or bad. What have you tried so far?';
const LINE={connecting:'Connecting…',speaking:'Jeremiah is talking',thinking:'One moment…',talking:'Listening…',listening:'Your turn',error:'Tap to try again'};

export default function TellJeremiah({createTalk=createRealtimeTalk}){
 const [phase,setPhase]=useState('idle');const [note,setNote]=useState('');const [needOwner,setNeedOwner]=useState(false);
 const [draft,setDraft]=useState(()=>readDraft(local()));const [sending,setSending]=useState(false);const [sent,setSent]=useState(false);
 const talk=useRef(null),began=useRef(0);
 const hold=d=>{keepDraft(local(),d);setDraft(d);};
 function connect(){
  if(voiceBusy()){setNote('A sermon is recording, so Jeremiah can’t listen here. Finish the recording first.');return;}
  setNote('');setSent(false);setNeedOwner(false);talk.current?.close();began.current=Date.now();
  let lines=[];const keep=()=>{const said=spoken(lines);if(saidSomething(said))hold({lines:said,minutes:Math.max(1,Math.round((Date.now()-began.current)/60000))});};
  let savedAt=0;
  const t=createTalk({
   mode:'feedback',speakFirst:true,opening:HELLO,tapToTalk:false,checkLines:false,idleEndMs:30000,startedStatus:'',
   onLines:l=>{if(talk.current!==t)return;lines=l;if(Date.now()-savedAt>3000){savedAt=Date.now();keep();}},
   onPhase:p=>{if(talk.current===t)setPhase(p);},
   onStatus:s=>{if(talk.current===t&&/^(Problem|Tap the flame if)/.test(s))setNote(s);},
   onEnded:msg=>{
    if(talk.current!==t)return;
    keep();
    if(msg==='owner-only'){setNeedOwner(true);setNote('This isn’t open to everyone yet. Confirm it’s you first.');}
    else if(msg&&!saidSomething(spoken(lines))&&msg!=='Conversation ended.')setNote(msg);
   },
  });
  talk.current=t;void t.start();
 }
 async function verifyOwner(){try{await createOwnerPasskeyClient().verify();connect();}catch(e){setNote(passkeyProblem(e));}}
 const live=!['idle','ended','error'].includes(phase),view=flameState(phase,live);
 function tap(){
  if(live){talk.current?.end();return;}
  if(needOwner&&passkeySupported()){void verifyOwner();return;}
  connect();
 }
 const tapRef=useRef(tap);tapRef.current=tap;const flame=useRef(null);
 useEffect(()=>{
  const give=borrowFlame(()=>tapRef.current());flame.current=give;
  return ()=>{give.release();const t=talk.current;talk.current=null;t?.close();};
 },[]);
 useEffect(()=>{flame.current?.set({phase,live});},[phase,live]);
 async function send(){
  setSending(true);setNote('');
  try{
   const r=await fetch('/api/jeremiah/live-voice?action=talk-feedback',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(draft)});
   if(!r.ok)throw new Error(r.status===403?'Your sign-in ran out. Tap Talk some more to confirm it’s you, then send it.':'That didn’t send. It’s still here, so try again in a minute.');
   hold(null);setSent(true);
  }catch(e){setNote(/^(Your|That)/.test(e.message)?e.message:'That didn’t send. Check your connection and try again.');}
  setSending(false);
 }
 if(draft&&!live)return <div className="ld-page ld-nav-page pf-page nt-page"><div className="ld-content">
  <header className="ld-header page-bar"><h1 className="page-bar-title">What you said</h1></header>
  <div className="ac-body tj-review">
   <h2>Look it over, then send it</h2>
   <p>These words go to the person who makes the app. Your voice wasn’t saved, and your name isn’t attached. Nothing has been sent yet.</p>
   {note&&<p className="nt-problem" role="alert">{note}</p>}
   <button type="button" className="nt-gold" onClick={send} disabled={sending}>{sending?'Sending…':'Send it'}</button>
   <div className="ac-row"><button type="button" onClick={()=>{needOwner?void verifyOwner():connect();}} disabled={sending}>Start over</button><button type="button" className="is-remove" onClick={()=>{hold(null);setNote('');}} disabled={sending}>Throw it away</button></div>
   <div className="tj-said">{draft.lines.map((l,i)=><p key={i} className={l.who==='you'?'is-you':''}><b>{l.who==='you'?'You':'Jeremiah'}</b> {l.text}</p>)}</div>
  </div>
 </div></div>;
 const label=live?LINE[view]:needOwner?'Confirm it’s you':phase==='error'?LINE.error:sent?'Tell him more':'Start talking';
 return <main className="aloud tj" aria-label="Tell Jeremiah what you think">
  <header className="aloud-top"><h1>{sent?'Thank you':'Tell Jeremiah what you think'}</h1></header>
  <section className="aloud-words" aria-live="polite"><p>{sent?'It’s been sent, just as you said it.':live?'Say it however it comes out. He wants to hear what didn’t work, too.':'He’ll ask a few easy questions about the app. You’ll read it over before anything is sent.'}</p></section>
  <button type="button" className={'aloud-flame is-'+(live?view:'idle')} onClick={tap} disabled={view==='connecting'} aria-label={live?`${label}. Tap to finish`:label}>
   <img src="/brand/ask-glass.webp" alt=""/><strong aria-live="polite">{label}</strong>
   <span aria-hidden="true" className={'ember-sound '+(live?view:'')}>{Array.from({length:17},(_,i)=><i key={i} style={{animationDelay:(i%5)*-.22+'s'}}/>)}</span>
  </button>
  <footer className="aloud-foot">
   {note&&!live&&<p className="aloud-note" role="alert">{note}</p>}
   <button type="button" onClick={()=>{if(live)talk.current?.end();else window.location.hash='profile';}}>{live?'I’m finished':'Back to Profile'}</button>
  </footer>
 </main>;
}
