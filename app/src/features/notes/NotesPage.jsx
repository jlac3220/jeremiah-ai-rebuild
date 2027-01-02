import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {ROUTES} from '../../app/routes';
import {setBibleReaderIntent} from '../../core/bible/bibleReaderIntent.js';
import {openAppPlace,parseGoTo} from '../live/liveNavigation.js';
import {createOwnerPasskeyClient,passkeyProblem} from '../live/ownerPasskeyClient.js';
import {deleteNote,deletePieces,getNote,getPieces,listNotes,putNote} from './notesStore.js';
import {finishSermon,getRecorder,makeNotes,noteChanged,recoverNotes,startSermon,subscribeRecorder} from './sermonRecorder.js';
import {clock,dayOf,lengthOf,notesAsText,preachersOf,problemText,verseLink} from './sermonNotes.js';
import './NotesPage.css';

// Notes (owner, Dec 22 2026: "record and then summary in notes in a folder in
// the app… it can be in profile"). One folder for now: Sermons.
const OPEN_KEY='jeremiah.notes.open';
const remember=id=>{try{if(id)sessionStorage.setItem(OPEN_KEY,id);else sessionStorage.removeItem(OPEN_KEY);}catch{/* optional */}};
const remembered=()=>{try{return sessionStorage.getItem(OPEN_KEY);}catch{return null;}};

export default function NotesPage({onNavigate}){
 const r=useSyncExternalStore(subscribeRecorder,getRecorder,getRecorder);
 const [notes,setNotes]=useState(null);
 const [openId,setOpenId]=useState(remembered);
 const [failed,setFailed]=useState(false);
 const load=useCallback(()=>listNotes().then(l=>setNotes(l.filter(n=>!['Links','Follow','Scan'].includes(n.folder)))).catch(()=>{setNotes([]);setFailed(true);}),[]);
 useEffect(()=>{recoverNotes().catch(()=>{}).then(load);},[load]);
 useEffect(()=>{void load();},[r.version,load]);
 const show=id=>{remember(id);setOpenId(id);window.scrollTo(0,0);};
 const note=notes?.find(n=>n.id===openId);
 const body=r.recording?<Recording r={r} onFinish={async()=>{const id=await finishSermon();if(id)show(id);}}/>
  :note?<Note key={note.id} note={note} known={preachersOf(notes)} working={r.working===note.id} onBack={()=>show(null)} onNavigate={onNavigate}/>
  :<Folder notes={notes} r={r} failed={failed} onOpen={show}/>;
 return <div className="ld-page ld-nav-page pf-page nt-page"><div className="ld-content">
  <header className="ld-header page-bar">
   <h1 className="page-bar-title">Notes</h1>
  </header>
  {body}
 </div></div>;
}

function Folder({notes,r,failed,onOpen}){
 const saved=(notes||[]).filter(n=>n.state!=='recording');
 return <>
  <section className="nt-start">
   <h2>Record a sermon</h2>
   <p>Set your phone near the front with the screen on. Jeremiah writes the summary and lists the scriptures.</p>
   <button type="button" className="nt-rec" onClick={()=>void startSermon()} disabled={r.starting}><i aria-hidden="true"/>{r.starting?'Starting…':'Record'}</button>
   {r.error&&<p className="nt-problem" role="alert">{r.error}</p>}
   <small>Ask your church first. Recordings and notes are kept on this phone. OpenAI receives the sound and words to write them.</small>
  </section>
  <section className="nt-folder" aria-labelledby="nt-folder-title">
   <h2 id="nt-folder-title"><FolderIcon/>Sermons{saved.length>0&&<span>{saved.length}</span>}</h2>
   {failed?<p className="nt-empty">This browser isn’t letting the app save notes. Turn off private browsing and try again.</p>
    :notes&&!saved.length?<p className="nt-empty">Your sermon notes will be here.</p>
    :<ul>{saved.map(n=><li key={n.id}><button type="button" onClick={()=>onOpen(n.id)}>
     <strong>{n.title}</strong>
     {n.preacher&&<span>{n.preacher}</span>}
     <small>{dayOf(n.createdAt)} · {lengthOf(n.ms)}{r.working===n.id?' · writing notes…':n.state!=='done'?' · notes not made yet':n.verses?.length?` · ${n.verses.length} ${n.verses.length===1?'scripture':'scriptures'}`:''}</small>
    </button></li>)}</ul>}
  </section>
 </>;
}
export const FolderIcon=()=><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.500 5h5l2 2.500h8A1.500 1.500 0 0 1 21 9v9a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 18Z"/></svg>;

function Recording({r,onFinish}){
 const [asking,setAsking]=useState(false);const [ending,setEnding]=useState(false);
 return <section className="nt-live" aria-label="Recording">
  <p className="nt-on"><i aria-hidden="true"/>Recording</p>
  <p className="nt-clock" role="timer">{clock(r.ms)}</p>
  <div className="nt-level" aria-hidden="true">{Array.from({length:21},(_,i)=>{const far=Math.abs(i-10)/10;return <b key={i} style={{transform:`scaleY(${Math.max(.08,Math.min(1,r.level*(1.25-far)))})`}}/>;})}</div>
  {r.warning?<p className="nt-problem" role="alert">{r.warning}</p>
   :<p className="nt-hint">{r.awake===false?'Keep this screen on. If the phone locks, the recording may stop.':'The screen will stay on. You can open the Bible while it records.'}</p>}
  {ending?<p className="nt-hint" role="status">Saving…</p>:asking?<div className="nt-ask"><p>Finish recording?</p>
    <button type="button" className="nt-plain" onClick={()=>setAsking(false)}>Keep recording</button>
    <button type="button" className="nt-gold" onClick={()=>{setEnding(true);void onFinish();}}>Finish</button></div>
   :<button type="button" className="nt-gold" onClick={()=>setAsking(true)}>Finish</button>}
 </section>;
}

function Note({note:n,known,working,onBack,onNavigate}){
 const [busy,setBusy]=useState(false);const [problem,setProblem]=useState('');
 const [copied,setCopied]=useState(false);const [removing,setRemoving]=useState(false);
 const [pieces,setPieces]=useState([]);
 useEffect(()=>{let on=true;getPieces(n.id).then(p=>{if(on)setPieces(p);}).catch(()=>{});return()=>{on=false;};},[n.id,n.state]);
 async function retry(){
  setProblem('');
  if(n.reason==='owner-only'){
   setBusy(true);
   try{await createOwnerPasskeyClient().verify();}catch(e){setProblem(passkeyProblem(e));setBusy(false);return;}
   setBusy(false);
  }
  void makeNotes(n.id);
 }
 async function rename(e){
  const title=e.target.value.trim().slice(0,120);
  if(!title){e.target.value=n.title;return;}
  if(title!==n.title){await change({title,renamed:true});}
 }
 // Read the note again first: Jeremiah may have written to it meanwhile.
 async function change(patch){const now=await getNote(n.id);if(now){await putNote({...now,...patch});noteChanged();}}
 const setPreacher=name=>{const preacher=name.replace(/\s+/g,' ').trim().slice(0,80);if(preacher!==(n.preacher||''))void change({preacher,preacherTyped:Boolean(preacher)});};
 async function share(){
  const text=notesAsText(n);
  if(navigator.share)try{await navigator.share({title:n.title,text});return;}catch(e){if(e?.name==='AbortError')return;}
  try{await navigator.clipboard.writeText(text);setCopied(true);setTimeout(()=>setCopied(false),1800);}catch{setProblem('Sharing isn’t available in this browser.');}
 }
 function read(v){setBibleReaderIntent(v.open,{translation:'kjv',returnRoute:ROUTES.NOTES,source:'notes'});onNavigate(ROUTES.BIBLE_SUPPORT);}
 const practice=v=>void openAppPlace(parseGoTo({target:'passage',reference:v.reference}));
 const done=n.state==='done';
 return <article className="nt-note">
  <button type="button" className="nt-back" onClick={onBack}>‹ Sermons</button>
  <input className="nt-title" aria-label="Title" key={n.title} defaultValue={n.title} onBlur={rename} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} maxLength={120}/>
  <label className="nt-preacher"><span>Preacher</span>
   <input key={n.preacher||''} defaultValue={n.preacher||''} placeholder="Add a name" autoCapitalize="words" autoComplete="off" maxLength={80} onBlur={e=>setPreacher(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></label>
  {!n.preacher&&known.length>0&&<div className="nt-known" role="group" aria-label="Preachers you’ve added before">{known.map(p=><button type="button" key={p} onMouseDown={e=>e.preventDefault()} onClick={()=>setPreacher(p)}>{p}</button>)}</div>}
  <p className="nt-when">{dayOf(n.createdAt)} · {lengthOf(n.ms)}</p>
  {(n.gaps?.length>0||n.cutShort)&&<p className="nt-gap">{n.cutShort?'The app closed while recording, so the end is missing.':`Part was missed at ${n.gaps.slice(0,4).map(s=>clock(s*1000)).join(', ')}, when the screen locked or another app took the microphone.`}</p>}

  {!done&&<div className="nt-wait">
   {working?<p role="status">Jeremiah is writing your notes. You can leave this page, but keep the app open.</p>
    :<><p>{n.reason?problemText(n.reason):'The recording is saved.'}</p>
     <button type="button" className="nt-gold" disabled={busy} onClick={retry}>{busy?'Checking…':n.reason==='owner-only'?'Confirm it’s me':n.reason?'Try again':'Make the notes'}</button></>}
  </div>}

  {done&&<>
   <section><h2>What the preacher said</h2><p className="nt-summary">{n.summary}</p></section>
   {n.points?.length>0&&<section><h2>Main points</h2><ol className="nt-points">{n.points.map((p,i)=><li key={i}>{p}</li>)}</ol></section>}
   {n.verses?.length>0&&<section><h2>Scriptures</h2><ul className="nt-verses">{n.verses.map((x,i)=>{const v=verseLink(x.reference);return <li key={i}>
    <div><strong>{v?.reference||x.reference}</strong>{x.why&&<small>{x.why}</small>}</div>
    {v&&<span><button type="button" onClick={()=>read(v)} aria-label={`Read ${v.reference}`}>Read</button>{v.practice&&<button type="button" onClick={()=>practice(v)} aria-label={`Practice ${v.reference}`}>Practice</button>}</span>}
   </li>;})}</ul></section>}
   <p className="nt-care">Written by Jeremiah from the recording, so check names and verses. These are the preacher’s words, not the app’s lessons.</p>
  </>}
  {problem&&<p className="nt-problem" role="alert">{problem}</p>}

  {pieces.length>0&&<Player pieces={pieces}/>}
  {n.text&&<details className="nt-words"><summary>Every word</summary><p>{n.text}</p></details>}
  <div className="nt-tools">
   {done&&<button type="button" onClick={share}>{copied?'Copied ✓':'Share or copy'}</button>}
   {done&&pieces.length>0&&<button type="button" onClick={async()=>{await deletePieces(n.id);setPieces([]);}}>Delete recording, keep notes</button>}
   {removing?<button type="button" className="nt-danger" onClick={async()=>{onBack();await deleteNote(n.id);noteChanged();}}>Yes, delete all of it</button>
    :!working&&<button type="button" onClick={()=>setRemoving(true)}>Delete note</button>}
  </div>
 </article>;
}

// The recording is saved in short files; play them one after another.
function Player({pieces}){
 const [at,setAt]=useState(0);const [url,setUrl]=useState('');const going=useRef(false);const audio=useRef(null);
 const piece=pieces[Math.min(at,pieces.length-1)];
 useEffect(()=>{const u=URL.createObjectURL(new Blob([piece.data],{type:piece.type}));setUrl(u);return()=>URL.revokeObjectURL(u);},[piece]);
 useEffect(()=>{if(url&&going.current)audio.current?.play().catch(()=>{});},[url]);
 return <section className="nt-player"><h2>Recording</h2>
  <audio ref={audio} controls src={url||undefined} onEnded={()=>{if(at<pieces.length-1){going.current=true;setAt(at+1);}else{going.current=false;setAt(0);}}}/>
  {pieces.length>1&&<label>Part <select value={at} onChange={e=>{going.current=true;setAt(Number(e.target.value));}}>{pieces.map((p,i)=><option key={p.index} value={i}>{i+1} of {pieces.length}</option>)}</select></label>}
 </section>;
}
