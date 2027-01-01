import {useEffect,useState} from 'react';
import {copyText} from '../ask-jeremiah/copyText.js';
import {accessLabel,confirmAccess} from './access.js';
import {INVITE_WORDS,howLink,inviteLink,inviteText,vercelPass,splitLink} from './inviteLink.js';
import {inviteCard} from './inviteCard.js';
import '../profile/ProfilePage.css';
import '../notes/NotesPage.css';
import './AnswerCheck.css';

// Owner only: who he has invited to Jeremiah Live, and how many minutes each one has.
const PASS='jeremiah.invite.pass.v1';
const saved=()=>{try{return localStorage.getItem(PASS)||'';}catch{return '';}};
const WHY={details:'Give a name, and minutes from 0 to 600.',full:'That’s 50 people, the most for now. Take someone off first.',gone:'They’re not on the list any more.'};
async function door(action,body={}){
 const go=()=>fetch('/api/jeremiah/live-voice?action=members-'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 let r=await go();const j=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(new Error(WHY[j.reason]||'That didn’t work. Please try again.'),{reason:j.reason});
 return j;
}
const minutesIn=v=>/^\d{1,3}$/.test(v.trim())?Number(v):NaN;
const day=ms=>new Date(ms).toLocaleDateString([],{month:'long',day:'numeric'});

// A name he typed can be fixed, before or after they join (owner, Dec 31 2026).
function NameForm({p,onSaved,onCancel}){
 const [name,setName]=useState(p.name),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <form className="ac-row pp-edit" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const r=await door('change',{id:p.id,name:name.trim()});onSaved(r.name);}catch(x){setError(x.message);setBusy(false);}}}>
  <label>Name<input value={name} maxLength={40} required autoFocus autoComplete="off" onChange={e=>setName(e.target.value)}/></label><button disabled={busy||!name.trim()}>Save</button><button type="button" onClick={onCancel}>Cancel</button>
  {error&&<p className="nt-problem" role="alert">{error}</p>}</form>;
}
function Waiting({i,onName,onCancel}){
 const [naming,setNaming]=useState(false);
 return <li><h3>{i.name}</h3><p>Hasn’t joined yet. The link works until {day(i.ends)}.</p>
  {naming?<NameForm p={i} onCancel={()=>setNaming(false)} onSaved={name=>{onName(name);setNaming(false);}}/>
   :<div className="ac-row"><button type="button" onClick={()=>setNaming(true)}>Change name</button><button type="button" className="is-remove" onClick={onCancel}>Cancel the invitation</button></div>}</li>;
}
function Person({p,onChange,onRemove}){
 const [edit,setEdit]=useState(null),[naming,setNaming]=useState(false),[sure,setSure]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function work(job){setBusy(true);setError('');try{await job();}catch(e){setError(e.message);}setBusy(false);}
 return <li><h3>{p.name}</h3>
  <p>{p.used} of {p.minutes} minutes used this month</p>
  {error&&<p className="nt-problem" role="alert">{error}</p>}
  {naming?<NameForm p={p} onCancel={()=>setNaming(false)} onSaved={name=>{onChange({...p,name});setNaming(false);}}/>
   :edit!==null?<form className="ac-row pp-edit" onSubmit={e=>{e.preventDefault();void work(async()=>{const r=await door('change',{id:p.id,minutes:minutesIn(edit)});onChange({...p,minutes:r.minutes});setEdit(null);});}}>
    <label>Minutes a month<input inputMode="numeric" value={edit} onChange={e=>setEdit(e.target.value)}/></label><button disabled={busy}>Save</button><button type="button" onClick={()=>setEdit(null)}>Cancel</button></form>
   :sure?<><p>Take {p.name} off? They won’t be able to talk with Jeremiah. Their account and progress stay.</p>
     <div className="ac-row"><button type="button" className="is-remove" disabled={busy} onClick={()=>work(async()=>{await door('remove',{id:p.id});onRemove();})}>Take off</button><button type="button" onClick={()=>setSure(false)}>Keep</button></div></>
   :<div className="ac-row"><button type="button" onClick={()=>setNaming(true)}>Change name</button><button type="button" onClick={()=>setEdit(String(p.minutes))}>Change minutes</button><button type="button" className="is-remove" onClick={()=>setSure(true)}>Take off</button></div>}
 </li>;
}
const words=(name,minutes,link,to)=>({minutes,link,text:inviteText(name,minutes,link,to)});
export default function People({onBack}){
 const [list,setList]=useState(null),[need,setNeed]=useState(false),[note,setNote]=useState('');
 const [name,setName]=useState(''),[minutes,setMinutes]=useState('60'),[pass,setPass]=useState(saved),[busy,setBusy]=useState(false),[made,setMade]=useState(null),[copied,setCopied]=useState(false),[linked,setLinked]=useState(false),[to,setTo]=useState('church'),[card,setCard]=useState(null),[how,setHow]=useState(false);
 // Ready before he taps Send: a phone only opens its share menu straight from the tap.
 const invited=made?.name;
 useEffect(()=>{
  if(!invited)return undefined;
  let on=true,url='';
  inviteCard(invited).then(file=>{if(!on)return;url=URL.createObjectURL(file);setCard({file,url});}).catch(()=>{});
  return()=>{on=false;setCard(null);if(url)URL.revokeObjectURL(url);};
 },[invited]);
 const sendIt=()=>{navigator.share(splitLink(made.text,made.link)).catch(()=>{});};
 const load=()=>door('list').then(r=>{setList(r);setNeed(false);setNote('');}).catch(e=>{if(e.reason==='owner-only')setNeed(true);else setNote(e.message);});
 useEffect(()=>{void load();},[]);
 async function confirm(){try{if(await confirmAccess())await load();}catch(e){setNote(e.message);}}
 const token=vercelPass(pass,window.location.host);
 async function invite(e){
  e.preventDefault();setBusy(true);setNote('');setCopied(false);
  try{
   const who=name.trim(),r=await door('invite',{name:who,minutes:minutesIn(minutes)});
   try{localStorage.setItem(PASS,pass.trim());}catch{/* optional */}
   setMade({name:who,...words(who,minutesIn(minutes),inviteLink(window.location.origin,r.code,token),to),ends:r.ends});setName('');void load();
  }catch(e){if(e.reason==='owner-only')setNeed(true);setNote(e.message);}
  setBusy(false);
 }
 const canShare=typeof navigator!=='undefined'&&Boolean(navigator.share);
 return <div className="ld-page ld-nav-page pf-page nt-page"><div className="ld-content">
  <header className="ld-header page-bar"><h1 className="page-bar-title">People</h1></header>
  <div className="ac-body">
   <button type="button" className="nt-back" onClick={onBack}>‹ Admin</button>
   {need?<><h2>Confirm it’s you</h2><button type="button" className="nt-gold" onClick={confirm}>{accessLabel()}</button></>
   :<><h2>Invite someone to Jeremiah Live</h2>
    <p>You get a link for one person. They make an account, and Jeremiah can talk with them up to the minutes you give. An hour costs you up to about $6.</p>
    <form className="pp-form" onSubmit={invite}>
     <label>Their name<input value={name} maxLength={40} required autoComplete="off" onChange={e=>setName(e.target.value)}/></label>
     <label>Live minutes each month<input inputMode="numeric" value={minutes} required onChange={e=>setMinutes(e.target.value)}/></label>
     <label>Your Vercel shareable link<input type="url" value={pass} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://…?_vercel_share=…" onChange={e=>setPass(e.target.value)}/>
      <small>{pass.trim()?token?'Good. It’s added to every invitation.':'That isn’t the shareable link for this address.':'Without it, Vercel asks them to log in to Vercel and they can’t get in. It’s kept on this device only.'}</small></label>
     <button className="nt-gold" disabled={busy||!name.trim()||Boolean(pass.trim()&&!token)}>{busy?'Making it…':'Make the link'}</button>
    </form>
    <p className="pp-how"><button type="button" onClick={async()=>{if(await copyText(howLink(window.location.origin,token))){setHow(true);setTimeout(()=>setHow(false),1800);}}}>{how?'Copied':'Copy the How it works page'}</button> Send it to anyone. It doesn’t use an invitation. <a href="/#how-it-works" onClick={e=>{e.preventDefault();window.location.hash='how-it-works';window.location.reload();}}>Look at it</a></p>
    {made&&<section className="pp-made" aria-live="polite"><h3>{made.name}’s invitation</h3><p>It works for one person, until {day(made.ends)}. It won’t be shown again.</p>
     <img className="pp-card" src="/welcome/invited.jpg" width="1080" height="1080" alt="Jeremiah. You’re invited. He’ll open the Bible and talk with you. Tap to open the app."/>
     <div className="ac-row ac-approve">{canShare&&<button type="button" className="is-yes" onClick={()=>{navigator.share({url:made.link}).catch(()=>{});}}>Send it</button>}
      <button type="button" className={canShare?'':'is-yes'} onClick={async()=>{if(await copyText(made.link)){setLinked(true);setTimeout(()=>setLinked(false),1800);}}}>{linked?'Copied':'Copy the link'}</button></div>
     <p>The picture is the whole message, and tapping it opens the app. Wait for it to show up in your message before you send.</p>
     <details className="pp-named"><summary>Send it with words instead</summary>
      <div className="pp-to" role="group" aria-label="Who it’s for">{INVITE_WORDS.map(([id,label])=><button key={id} type="button" aria-pressed={to===id} onClick={()=>{setTo(id);setMade(m=>({...m,text:inviteText(m.name,m.minutes,m.link,id)}));}}>{label}</button>)}</div>
      <textarea className="ac-guide" aria-label="Your invitation text" rows={16} value={made.text} onChange={e=>setMade(m=>({...m,text:e.target.value}))}/>
      <p>Keep the link last, with nothing after it, so the picture still shows.</p>
      <div className="ac-row ac-approve">{canShare&&<button type="button" onClick={sendIt}>Send the words and picture</button>}<button type="button" onClick={async()=>{if(await copyText(made.text)){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy the text'}</button>{card&&<a href={card.url} download={card.file.name}>Save a picture with their name</a>}</div>
     </details></section>}</>}
   {note&&<p className="nt-problem" role="alert">{note}</p>}
   {list&&!need&&<section className="ac-taught"><h2>Who can talk with him</h2>
    {!list.people.length&&<p>Only you so far.</p>}
    <ol className="ac-list">{list.people.map(p=><Person key={p.id} p={p} onChange={n=>setList(l=>({...l,people:l.people.map(o=>o.id===n.id?n:o)}))} onRemove={()=>setList(l=>({...l,people:l.people.filter(o=>o.id!==p.id)}))}/>)}</ol>
    {list.waiting.length>0&&<><h2>Waiting</h2><ol className="ac-list">{list.waiting.map(i=><Waiting key={i.id} i={i} onName={name=>setList(l=>({...l,waiting:l.waiting.map(o=>o.id===i.id?{...o,name}:o)}))}
     onCancel={async()=>{try{await door('remove',{id:i.id});setList(l=>({...l,waiting:l.waiting.filter(o=>o.id!==i.id)}));}catch(e){setNote(e.message);}}}/>)}</ol></>}
   </section>}
  </div>
 </div></div>;
}
