import {Fragment,useCallback,useEffect,useRef,useState} from 'react';
import {ROUTES} from '../../app/routes';
import {setBibleReaderIntent} from '../../core/bible/bibleReaderIntent.js';
import {accessLabel,confirmAccess} from '../live/access.js';
import {ownerHere} from '../live/ownerPasskeyClient.js';
import {lengthOf,verseLink} from '../notes/sermonNotes.js';
import {getNote,listNotes} from '../notes/notesStore.js';
import {ask,fromList,problem} from '../extract/extractJob.js';
import Limit from '../extract/Limit.jsx';
import ShareSermon from '../share/ShareSermon.jsx';
import {shareOf} from '../share/sermonShare.js';
import {findNames,HOURS,minutesFor,names,onNames,stopNames} from './findNames.js';
import '../profile/ProfilePage.css';
import '../notes/NotesPage.css';
import '../live/AnswerCheck.css';
import '../extract/ExtractPage.css';
import './LibraryPage.css';

// His whole library in one search (owner, Jan 2 2027): sermons, podcasts, pages, PDFs and
// books, by standard, verse, preacher, church or any word that was said.
const KINDS=[['','Everything'],['sermon','Sermons'],['podcast','Podcasts'],['book','Books'],['pdf','PDFs'],['website','Websites'],['other','Other']];
const KIND={sermon:'Sermon',podcast:'Podcast',book:'Book',pdf:'PDF',website:'Website',other:'Other'};
const study=(op,x={})=>ask('study',{op,...x});
let last={q:'',kind:'',person:'',place:'',state:'',open:0};
const remember=x=>{last={...last,...x};};
const date=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
const Marked=({text})=><>{text.split(/\[\[(.*?)\]\]/g).map((t,i)=>i%2?<mark key={i}>{t}</mark>:<Fragment key={i}>{t}</Fragment>)}</>;
const State=({s})=>s==='noted'?<em className="ex-done">✓ Points ready</em>:s==='text'?<em>Full text, no points yet</em>:<em className="lb-listed">Title only so far</em>;
const about=i=>[i.person,i.place,i.date?date(i.date):'',i.seconds?lengthOf(i.seconds*1000):''].filter(Boolean).join(' · ');
const bookName=b=>b.replace(/\b[a-z]/g,c=>c.toUpperCase()).replace(' Of ',' of ');

export default function LibraryPage({onNavigate}){
 const [openId,setOpenId]=useState(last.open);
 const open=id=>{remember({open:id});setOpenId(id);window.scrollTo(0,0);};
 return <div className="ld-page ld-nav-page pf-page nt-page ex-page lb-page"><div className="ld-content">
  <header className="ld-header page-bar"><h1 className="page-bar-title">Library</h1></header>
  <div className="ac-body"><button type="button" className="nt-back" onClick={()=>openId?open(0):onNavigate(ROUTES.PROFILE)}>‹ {openId?'Search':'Admin'}</button>
   {!ownerHere()?<p>This page isn’t open.</p>:openId?<Item id={openId} onNavigate={onNavigate} onPerson={p=>{remember({q:'',kind:'',place:'',state:'',person:p});open(0);}}/>:<Search onOpen={open} onNavigate={onNavigate}/>}
  </div></div></div>;
}

function Search({onOpen,onNavigate}){
 const [f,setF]=useState({q:last.q,kind:last.kind,person:last.person,place:last.place,state:last.state}),[got,setGot]=useState(null),[busy,setBusy]=useState(true),[why,setWhy]=useState(''),[stats,setStats]=useState(null),turn=useRef(0);
 const look=useCallback(async(x,offset=0)=>{
  const mine=++turn.current;setBusy(true);setWhy('');
  try{const r=await study('find',{...x,offset});if(mine===turn.current)setGot(g=>offset&&g?{...r,rows:[...g.rows,...r.rows]}:r);}
  catch(e){if(mine===turn.current)setWhy(e.reason||'library-off');}
  if(mine===turn.current)setBusy(false);
 },[]);
 useEffect(()=>{const t=setTimeout(()=>{remember(f);void look(f);},f.q===last.q?0:450);return()=>clearTimeout(t);},[f,look]);
 useEffect(()=>{study('stats').then(setStats).catch(()=>{});},[]);
 const set=(k,v)=>setF(o=>({...o,[k]:v})),filtered=f.kind||f.person||f.place||f.state;
 async function confirm(){try{if(await confirmAccess()){await look(f);setStats(await study('stats'));}}catch{/* they can tap again */}}
 const read=got?.read,seen=read?[read.standards.length?`standard ${read.standards.length>3?`${read.standards[0]} to ${read.standards.at(-1)}`:read.standards.join(', ')}`:'',read.ref?`${bookName(read.ref.book)} ${read.ref.chapter}${read.ref.from?`:${read.ref.from}${read.ref.to>read.ref.from?`–${read.ref.to}`:''}`:''}`:'',read.words.length?read.words.map(w=>`“${w.split('|')[0]}”`).join(', '):''].filter(Boolean).join(' + '):'';
 return <><label className="ex-look lb-q">Search everything<input type="search" value={f.q} autoComplete="off" autoCapitalize="none" placeholder="OG.1.2 Bernard, or Acts 2:38" onChange={e=>set('q',e.target.value)}/></label>
  <div className="lb-kinds" role="group" aria-label="Kind">{KINDS.filter(([k])=>!k||!stats||stats.kinds[k]).map(([k,name])=><button type="button" key={k} aria-pressed={f.kind===k} onClick={()=>set('kind',k)}>{name}</button>)}</div>
  {stats&&<div className="lb-picks"><label>Preacher or author<select value={f.person} onChange={e=>set('person',e.target.value)}><option value="">Anyone</option><option value="-">No name yet</option>{stats.people.map(([n,c])=><option key={n} value={n}>{n} ({c})</option>)}</select></label>
   <label>Church or source<select value={f.place} onChange={e=>set('place',e.target.value)}><option value="">Any</option>{stats.places.map(([n,c])=><option key={n} value={n}>{n} ({c})</option>)}</select></label>
   <label className="lb-wide"><input type="checkbox" checked={f.state==='text'} onChange={e=>set('state',e.target.checked?'text':'')}/>Only what’s been read or heard</label></div>}
  {stats&&<Names key={f.place} place={f.place} onOpen={onOpen} onDone={()=>{void look(f);study('stats').then(setStats).catch(()=>{});}}/>}
  {why&&<div className="nt-problem" role="alert">{problem(why)}{why==='owner-only'&&<button type="button" className="ac-copy" onClick={confirm}>{accessLabel()}</button>}</div>}
  {got&&<p className="lb-count" role="status">{busy?'Searching…':`${got.total.toLocaleString()} found${seen?` for ${seen}`:''}`}{filtered&&<button type="button" onClick={()=>setF(o=>({...o,kind:'',person:'',place:'',state:''}))}>Clear filters</button>}</p>}
  {stats&&!stats.items&&<p>Your library is empty so far. Open <a href="#extract">Get ideas</a> and leave it open a minute. Your church lists, scans and PDFs will move in by themselves.</p>}
  <ul className="lb-list">{got?.rows.map(i=><li key={i.id}><button type="button" onClick={()=>onOpen(i.id)}><strong>{i.title}</strong><small>{[KIND[i.kind],about(i)].filter(Boolean).join(' · ')}</small>
   {i.notes.map((n,k)=><span className="lb-note" key={k}>{n.standards.length>0&&<b>{n.standards.join(', ')} </b>}{n.body}</span>)}
   {i.snippet&&!i.notes.length&&<span className="lb-snip">{i.snippet.page?`Page ${i.snippet.page}: `:''}…<Marked text={i.snippet.text}/>…</span>}<State s={i.state}/></button></li>)}</ul>
  {got&&got.rows.length<got.total&&<button type="button" className="ex-pick" disabled={busy} onClick={()=>void look(f,got.rows.length)}>Show more</button>}
  {stats?.items>0&&<p className="nt-care">{stats.items.toLocaleString()} in your library. {stats.text.toLocaleString()} with full text, {stats.noted.toLocaleString()} with points. {stats.words.toLocaleString()} words. Private to you. <button type="button" className="lb-link" onClick={()=>onNavigate(ROUTES.EXTRACT)}>Add more</button></p>}
 </>;
}

// Sermons whose title doesn't say who preached. The price comes first; a tap never spends.
function Names({place,onOpen,onDone}){
 const [x,setX]=useState(null),[sure,setSure]=useState(false),[run,setRun]=useState(names()),done=useRef(onDone);
 useEffect(()=>{done.current=onDone;});
 useEffect(()=>onNames(setRun),[]);
 const going=Boolean(run?.going);
 useEffect(()=>{let on=true;if(!going)study('unnamed',{place}).then(r=>{if(on)setX(r);}).catch(()=>{if(on)setX(null);});return()=>{on=false;};},[place,going]);
 const go=()=>{setSure(false);void findNames(x.left,place).then(()=>done.current());};
 if(run&&(going||run.done>0||run.why))return <section className="lb-names" aria-label="Finding names"><p role="status"><strong>{going?run.stopping?'Stopping after this one…':`Looking for names: ${Math.min(run.done+1,run.total)} of ${run.total}`:`Looked at ${run.done}. Found ${run.found.length}.`}</strong></p>
  {going&&<p>{run.title}. You can use the rest of the app. If you leave it, this waits for you.</p>}
  {!going&&run.why&&<><p>{problem(run.why)}</p>{run.why==='budget'&&<Limit/>}</>}{!going&&run.done>run.found.length&&<p>For the others, no name was shown or said. Open one and tap Add who it is if you know.</p>}
  {run.found.length>0&&<ul>{run.found.slice(0,8).map(n=><li key={n.id}><button type="button" onClick={()=>onOpen(n.id)}><b>{n.name}</b> {n.title}<small>{n.how==='screen'?'Name on the screen':n.how==='said'?'Introduced by name':''}</small></button></li>)}</ul>}
  {going?<button type="button" className="ex-pick" disabled={run.stopping} onClick={stopNames}>Stop</button>:x?.left.length>0&&!sure&&<button type="button" className="ex-pick" onClick={()=>setSure(true)}>Look at the other {x.left.length}</button>}
  {sure&&<Sure x={x} go={go} no={()=>setSure(false)}/>}</section>;
 if(!x?.total)return null;
 return <section className="lb-names" aria-label="Missing names"><p><strong>{x.total.toLocaleString()} {x.total===1?'sermon has':'sermons have'} no preacher’s name{place?` at ${place}`:''}.</strong></p>
  {x.left.length>0?sure?<Sure x={x} go={go} no={()=>setSure(false)}/>:<button type="button" className="ex-pick" onClick={()=>setSure(true)}>Find the names</button>:<p>I’ve looked at all I can. Open one and tap Add who it is if you know.</p>}</section>;
}
function Sure({x,go,no}){
 const hours=minutesFor(x.left)/60,days=Math.ceil(hours/HOURS);
 return <><p>The app watches up to 40 minutes of each YouTube video, for a name on the screen or an introduction. Some won’t have either.</p>
  <p><strong>{x.left.length} to look at, up to {hours<1?'1 hour':`${Math.round(hours)} hours`} of video.</strong> Free on Google’s free plan, which allows about {HOURS} hours a day{days>1?`, so this could take ${days} days`:''}. If you turned on billing with Google, up to about ${Math.max(.05,hours*60*.0018).toFixed(2)}.</p>
  <div className="lb-two"><button type="button" className="nt-gold" onClick={go}>Yes, look</button><button type="button" className="ex-pick" onClick={no}>Not now</button></div></>;
}

// Notes brought back from the library, when this phone doesn't have the full copy.
const fromRows=rows=>rows.length?{sections:rows.map(r=>({heading:r.subject,lines:r.body.split('\n').map(t=>{const ref=r.verses.find(v=>t.startsWith(v));return ref?{kind:'verse',ref,text:t.slice(ref.length+2)}:{kind:'say',text:t};})}))}:null;
function Item({id,onNavigate,onPerson}){
 const [i,setI]=useState(null),[why,setWhy]=useState(''),[q,setQ]=useState(last.q),[inside,setInside]=useState(null),[edit,setEdit]=useState(null),[here,setHere]=useState(null),[busy,setBusy]=useState(false);
 const load=useCallback(()=>study('item',{id}).then(r=>{setI(r.item);if(r.item.device_id)getNote(r.item.device_id).then(n=>setHere(n||null)).catch(()=>{});}).catch(e=>setWhy(e.reason||'library-off')),[id]);
 useEffect(()=>{void load();},[load]);
 if(why&&!i)return <p className="nt-problem" role="alert">{problem(why)}</p>;
 if(!i)return <p>Opening it…</p>;
 const read=v=>{setBibleReaderIntent(v.open,{translation:'kjv',returnRoute:ROUTES.LIBRARY,source:'notes'});onNavigate(ROUTES.BIBLE_SUPPORT);};
 const show=noteId=>{try{sessionStorage.setItem('jeremiah.extract.open',noteId);}catch{/* they can find it in its folder */}onNavigate(ROUTES.EXTRACT);};
 // Opens it in Get ideas, where the price is shown. Nothing is spent here.
 async function fetchIt(){
  setBusy(true);setWhy('');
  try{const had=(await listNotes()).find(n=>n.folder==='Links'&&(i.audio&&n.audio===i.audio||n.entry&&n.entry===i.key));
   show((had||await fromList({title:i.title,audio:i.audio,link:i.link,seconds:i.seconds,date:i.date?Date.parse(i.date):0},{title:i.place,link:i.link,church:i.kind==='sermon'})).id);}
  catch(e){setWhy(e.reason||'storage');setBusy(false);}
 }
 async function look(e){e.preventDefault();if(!q.trim())return;try{setInside((await study('inside',{id,q})).rows);}catch(x){setWhy(x.reason||'library-off');}}
 const outline=i.notes.filter(n=>n.sort==='outline'),points=i.notes.filter(n=>n.sort==='point'),more=i.notes.filter(n=>n.sort==='note'),tube=i.audio.startsWith('youtube:'),few=i.state==='noted'&&['sermon','podcast'].includes(i.kind)&&i.seconds>=600&&i.words<i.seconds/60*15;
 const refs=l=><div className="ac-row">{l.map((ref,k)=>{const v=verseLink(ref);return v?<button type="button" key={k} onClick={()=>read(v)}>{v.reference}</button>:<span key={k}>{ref}</span>;})}</div>;
 return <article className="ex-item"><h2>{i.title}</h2><p className="nt-when">{[KIND[i.kind],i.date?date(i.date):'',i.seconds?lengthOf(i.seconds*1000):'',i.words?`${i.words.toLocaleString()} words`:''].filter(Boolean).join(' · ')}</p>
  {edit?<form className="pp-form" onSubmit={async e=>{e.preventDefault();await study('edit',{id,...edit}).catch(x=>setWhy(x.reason));setEdit(null);await load();}}><label>Preacher or author<input value={edit.person} onChange={e=>setEdit({...edit,person:e.target.value})}/></label><label>Church or source<input value={edit.place} onChange={e=>setEdit({...edit,place:e.target.value})}/></label><button className="nt-gold">Save</button></form>
   :<div className="ac-row">{i.person&&<button type="button" onClick={()=>onPerson(i.person)}>{i.person}</button>}{i.place&&<span>{i.place}</span>}<button type="button" onClick={()=>setEdit({person:i.person,place:i.place})}>{i.person?'Fix the name':'Add who it is'}</button></div>}
  {tube||i.link&&!i.audio?<a className="ex-watch" href={i.link} target="_blank" rel="noreferrer">{tube?'Watch on YouTube':'Open it on their site'}</a>:i.audio?<audio controls preload="none" src={i.audio}>Your browser can’t play this.</audio>:null}
  {here?<button type="button" className="ex-pick" onClick={()=>show(i.device_id)}>{i.state==='noted'?'Open it in Get ideas':'Open it to get its points'}</button>:(i.audio||i.link)&&i.state==='listed'&&<button type="button" className="nt-gold" disabled={busy} onClick={()=>void fetchIt()}>{busy?'Opening it…':'Get its points (shows the price first)'}</button>}
  {why&&<p className="nt-problem" role="alert">{problem(why)}</p>}
  {['sermon','podcast'].includes(i.kind)&&!few&&<ShareSermon share={shareOf({title:i.title,person:i.person,place:i.place,date:i.date||'',link:tube?'https://www.youtube.com/watch?v='+i.audio.slice(8):i.link,outlines:here?.ideas?.outlines?.length?here.ideas.outlines:[fromRows(outline)].filter(Boolean),points:points.map(p=>({point:p.body,fit:p.fit,close:p.too_close,verses:p.verses}))})}/>}
  {few&&<p className="nt-problem">The app only caught {i.words} words of this one, so don’t use these notes yet. Open it in Get ideas and tap Listen again.</p>}
  {i.summary&&<p className="ex-sum">{i.summary}</p>}
  {i.words>0&&<form className="lb-inside" onSubmit={e=>void look(e)}><label className="ex-look">Find in the full text<input type="search" value={q} onChange={e=>setQ(e.target.value)}/></label><button className="ex-pick">Find</button></form>}
  {inside&&(inside.length?<ul className="lb-list">{inside.map(t=><li key={t.n}><p className="lb-snip">{t.page?<b>Page {t.page}. </b>:null}…<Marked text={t.text}/>…</p></li>)}</ul>:<p>Those words aren’t in this one.</p>)}
  {outline.length>0&&<section className="ex-group"><h3>Notes</h3><ul>{outline.map(n=><li key={n.n}><p className="ex-point">{n.subject}</p>{n.body.split('\n').map((l,k)=><p key={k}>{l}</p>)}{refs(n.verses)}</li>)}</ul></section>}
  {points.length>0&&<section className="ex-group"><h3>Points</h3><ul>{points.map(n=><li key={n.n}><p className="ex-point">{n.body}</p>{n.fit==='differs'&&<p className="lb-off"><strong>Doesn’t match your standards.</strong></p>}{n.remark&&<p>{n.remark}</p>}{n.verify&&<p><strong>Check first: </strong>{n.verify}</p>}{n.too_close&&<p><strong>Too close to their words.</strong> Say it fresh before you use it.</p>}{n.standards.length>0&&<p className="ex-std"><b>{n.standards.join(', ')}</b></p>}{refs(n.verses)}</li>)}</ul></section>}
  {more.length>0&&<section className="ex-group"><h3>Everything else it taught</h3><ul>{more.map(n=><li key={n.n}><p><strong>{n.subject}.</strong> {n.body}</p>{refs(n.verses)}</li>)}</ul></section>}
  {i.verses.length>0&&<section className="ex-group"><h3>Verses it uses most</h3>{refs(i.verses.map(v=>`${bookName(v.book)} ${v.chapter}:${v.from}`))}</section>}
 </article>;
}
