import {useCallback,useEffect,useRef,useState} from 'react';
import {ROUTES} from '../../app/routes';
import {setBibleReaderIntent} from '../../core/bible/bibleReaderIntent.js';
import {copyText} from '../ask-jeremiah/copyText.js';
import {accessLabel,confirmAccess} from '../live/access.js';
import {ownerHere} from '../live/ownerPasskeyClient.js';
import {dayOf,lengthOf,verseLink} from '../notes/sermonNotes.js';
import {getPieces,listNotes,putNote} from '../notes/notesStore.js';
import {addChurch,answerScan,catalogLists,ask,bySource,checkFollows,dropChurch,epKey,fetchPdf,fillLists,findIn,fromList,getScan,goBack,isFollow,KEEP,listenAgain,listFollows,GROUPS,ideasAsText,isRunning,moveItem,newBook,newItem,outdated,pointsFor,problem,runItem,sameLink,savePdf,SCAN_GO,scanAsText,scanStandards,shelfOf,SHELVES,thin,withNew} from './extractJob.js';
import ShareSermon from '../share/ShareSermon.jsx';
import {shareOf} from '../share/sermonShare.js';
import {preacherIn} from './preacher.js';
import Limit from './Limit.jsx';
import {loopedIn} from './unloop.js';
import NoteCheck from './NoteCheck.jsx';
import Outline from './Outline.jsx';
import Subject from './Subject.jsx';
import {forget,syncLibrary} from './scanLibrary.js';
import {addLibrary,isLibrary} from './library.js';
import {lastThatFits} from './pdfPages.js';
import {estimate,finish,money,unfinished} from './searchAll.js';
import {AllProgress,ChooseAll} from './SearchAll.jsx';
import '../profile/ProfilePage.css';
import '../notes/NotesPage.css';
import '../live/AnswerCheck.css';
import './ExtractPage.css';

// The list he was picking from, still there when he comes back from a sermon.
let lastShow=null;const remember=s=>{lastShow=s;};
// Get ideas from a link (owner, Jan 2 2027). Information only: nothing here reaches
// his standards or what Jeremiah teaches until he says so.
const OPEN='jeremiah.extract.open';
const kept=()=>{try{return sessionStorage.getItem(OPEN)||'';}catch{return '';}};
// What he already has from something, said the same way everywhere.
const Mark=({n})=>n?.ideas?<em className="ex-done">✓ Points ready ({n.ideas.points.length})</em>:n?.reason==='pdf-scan'?<em>Saved, can’t be read</em>:n?<em>{isRunning(n.id)?'Working on it…':'Saved, no points yet'}</em>:null;
const nameOf=id=>SHELVES.find(s=>s[0]===id)?.[1];
export default function ExtractPage({onNavigate}){
 const [list,setList]=useState(null),[openId,setOpenId]=useState(kept),[shelf,setShelf]=useState(''),[already,setAlready]=useState(false),[note,setNote]=useState('');
 const load=useCallback(()=>listNotes().then(l=>setList(l.filter(n=>n.folder==='Links'))).catch(()=>{setList([]);setNote('This browser isn’t letting the app save. Turn off private browsing and try again.');}),[]);
 useEffect(()=>{void load();},[load]);
 const [follows,setFollows]=useState([]);
 const again=useCallback(()=>listFollows().then(setFollows).catch(()=>{}),[]);
 useEffect(()=>{void again();if(ownerHere())void checkFollows({onEach:again}).then(setFollows).catch(()=>{});},[again]);
 const visit=id=>{setShelf(id);window.scrollTo(0,0);};
 const open=(id,had=false)=>{setAlready(had);try{sessionStorage.setItem(OPEN,id);}catch{/* optional */}setOpenId(id);void load();window.scrollTo(0,0);};
 // Each finished scan goes to his library for good, and comes back on a new device.
 const scans=list?.filter(n=>n.ideas).length;
 useEffect(()=>{if(scans!==undefined&&ownerHere())void syncLibrary({onEach:load}).catch(()=>{});},[scans,load]);
 const titles=follows.reduce((t,f)=>t+(f.episodes?.length||0),0);
 useEffect(()=>{if(titles&&ownerHere()){const t=setTimeout(()=>void fillLists(undefined,again).catch(()=>{}).then(()=>catalogLists()).catch(()=>{}),4000);return()=>clearTimeout(t);}return undefined;},[titles,again]);
 const item=list?.find(n=>n.id===openId);
 return <div className="ld-page ld-nav-page pf-page nt-page ex-page"><div className="ld-content">
  <header className="ld-header page-bar"><h1 className="page-bar-title">Get ideas</h1></header>
  <div className="ac-body">
   <button type="button" className="nt-back" onClick={()=>{if(item){visit(shelfOf(item));open('');}else if(shelf)visit('');else onNavigate(ROUTES.PROFILE);}}>‹ {item?nameOf(shelfOf(item)):shelf?'Get ideas':'Admin'}</button>
   {!ownerHere()?<p>This page isn’t open.</p>
    :item?<Item key={item.id} n={item} already={already} reload={load} onGone={()=>open('')} onNavigate={onNavigate}/>
    :shelf==='standards'?<Standards list={list||[]} onOpen={open} onNavigate={onNavigate} onDone={()=>visit('')}/>
    :shelf?<Shelf id={shelf} list={list||[]} onOpen={open}/>
    :<Start list={list||[]} follows={follows} again={again} reload={load} onOpen={open} onShelf={visit} onSermons={()=>onNavigate(ROUTES.NOTES)}/>}
   {note&&<p className="nt-problem" role="alert">{note}</p>}
  </div></div></div>;
}

const Rows=({items,onOpen})=><ul>{items.map(n=><li key={n.id}><button type="button" onClick={()=>onOpen(n.id)}><strong>{n.title}</strong><small>{dayOf(n.createdAt)}</small><Mark n={n}/></button></li>)}</ul>;
// "An engine that allows a scan for new standards too" (owner, Jan 2 2027).
function Standards({list,onOpen,onNavigate,onDone}){
 const [scan,setScan]=useState(null),[busy,setBusy]=useState(false),[why,setWhy]=useState(''),[copied,setCopied]=useState(false);
 useEffect(()=>{getScan().then(setScan).catch(()=>{});},[]);
 const fresh=pointsFor(list,scan?.looked||[]).length,every=pointsFor(list).length,old=outdated(list),[redo,setRedo]=useState(false),many=every,cost=n=>money(Math.max(1,Math.ceil(n/SCAN_GO))*0.1);
 async function look(all=false){setBusy(true);setWhy('');try{setScan(await scanStandards(list,all));}catch(e){setWhy(e.reason||'storage');}setBusy(false);}
 async function confirm(){try{if(await confirmAccess())await look();}catch{/* they can tap again */}}
 const read=v=>{setBibleReaderIntent(v.open,{translation:'kjv',returnRoute:ROUTES.EXTRACT,source:'notes'});onNavigate(ROUTES.BIBLE_SUPPORT);};
 const say=async(id,x)=>setScan(await answerScan(id,x)),all=scan?.ideas||[],kept=all.filter(i=>i.say==='yes');
 const card=i=><li key={i.id}><p className="ex-std">{i.kind==='add'?<>Add to <b>{i.near.map(s=>s.id).join(', ')}</b> {i.near[0]?.title}</>:<>New: {i.area}</>}</p><p className="ex-point">{i.title}</p><p>{i.statement}</p><p>{i.why}</p>
  <div className="ac-row">{i.verses.map((ref,k)=>{const v=verseLink(ref);return v?<button type="button" key={k} onClick={()=>read(v)}>{v.reference}</button>:<span key={k}>{ref}</span>;})}</div>
  <div className="ac-row ex-from"><span>From</span>{i.from.map(f=>list.some(n=>n.id===f.id)?<button type="button" key={f.id} onClick={()=>onOpen(f.id)}>{f.title}</button>:<span key={f.id}>{f.title}</span>)}</div>
  <div className="ex-say"><button type="button" aria-pressed={i.say==='yes'} onClick={()=>void say(i.id,i.say==='yes'?'':'yes')}>{i.say==='yes'?'Kept':'Keep it'}</button><button type="button" onClick={()=>void say(i.id,'no')}>Not this</button></div></li>;
 const part=(name,l)=>l.length>0&&<section className="ex-group"><h3>{name}</h3><ul>{l.map(card)}</ul></section>;
 return <><h2>New standards</h2><p>This looks through everything you’ve saved for Bible teaching your standards leave out. You decide. Nothing is added by itself.</p>
  {!many?<p>Get points from a sermon, podcast, page or book first, then come back.</p>:fresh>0?<><button type="button" className="nt-gold" disabled={busy} onClick={()=>void look()}>{busy?'Looking. This takes a minute or so…':`${scan?'Look through what’s new':'Look for new standards'}, about ${cost(fresh)}`}</button><p className="ex-tip ex-since">{fresh} {fresh===1?'note':'notes'} {scan?'since you last looked':'to look through'}.</p></>:<p className="ex-tip ex-since">You’ve looked through everything. Last looked {dayOf(scan?.lookedAt||0)}.</p>}
  {scan&&every>fresh&&!busy&&<div className="ac-row"><button type="button" onClick={()=>void look(true)}>Look through all of it again, about {cost(every)}</button></div>}
  {old.length>0&&(redo?<ChooseAll title="Bring up to date" again things={old.map(n=>n.kind==='pdf'?{...n,done:[]}:{...n,kind:'page'})} note="These get preacher’s notes and a fresh comparison with today’s standards. It uses the words already saved, so nothing is listened to again." onStarted={()=>onDone()} onClose={()=>setRedo(false)}/>:<button type="button" className="ex-pick" onClick={()=>setRedo(true)}>Bring {old.length} older {old.length===1?'scan':'scans'} up to date</button>)}
  {why&&<div className="nt-problem" role="alert">{problem(why)}{why==='owner-only'&&<button type="button" className="ac-copy" onClick={confirm}>{accessLabel()}</button>}</div>}{why==='budget'&&<Limit/>}
  {scan&&!busy&&!all.some(i=>i.say!=='no')&&<p>Nothing new stood out. Your standards already cover it.</p>}
  {part('To look at',all.filter(i=>!i.say))}{part('Kept',kept)}
  {kept.length>0&&<button type="button" className="nt-gold" onClick={async()=>{if(await copyText(scanAsText(kept))){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy what I kept for Claude'}</button>}
  <Subject list={list} onOpen={onOpen} onRead={read}/></>;
}
// One folder, kept together by show, site or book.
function Shelf({id,list,onOpen}){
 const groups=bySource(list,id);
 return <><h2>{nameOf(id)}</h2>
  {['book','sermon'].includes(id)&&<Book shelf={id} onOpen={onOpen}/>}
  {!groups.length&&!['book','sermon'].includes(id)&&<p>Nothing here yet.</p>}
  {groups.map(([source,items])=><section className="ex-show ex-source" key={source}>{source&&<h3>{source}</h3>}<Rows items={items} onOpen={onOpen}/></section>)}
 </>;
}
function Book({shelf,onOpen}){
 const sermon=shelf==='sermon';
 const [f,setF]=useState({book:'',author:'',part:'',words:''}),[show,setShow]=useState(false),[why,setWhy]=useState('');
 const set=k=>e=>setF({...f,[k]:e.target.value});
 const enough=f.book.trim()&&f.words.trim().length>=300;
 async function add(e){e.preventDefault();try{const n=newBook({...Object.fromEntries(Object.entries(f).map(([k,v])=>[k,v.trim()])),shelf});await putNote(n);void runItem(n.id).catch(()=>{});onOpen(n.id);}catch{setWhy('storage');}}
 if(!show)return <button type="button" className="nt-gold" onClick={()=>setShow(true)}>{sermon?'Add a sermon’s words':'Add from a book'}</button>;
 return <form className="pp-form" onSubmit={add}>
  <label>{sermon?'Church':'Book'}<input value={f.book} required onChange={set('book')}/></label>
  <label>{sermon?'Preacher':'Author'}<input value={f.author} onChange={set('author')}/></label>
  <label>{sermon?'Sermon title':'Chapter or pages'}<input value={f.part} onChange={set('part')}/></label>
  <label>{sermon?'What was said':'What it says'}<textarea rows={8} value={f.words} required onChange={set('words')}/></label>
  <p className="ex-tip">Type it, paste it, or point your iPhone at the page: tap inside the box, then choose Scan Text.{f.words&&!enough&&f.book.trim()?' Add a bit more, at least a paragraph.':''}</p>
  {why&&<p className="nt-problem" role="alert">{problem(why)}</p>}
  <button className="nt-gold" disabled={!enough}>Get its points, about {money(estimate([{folder:'Links',kind:'book'}]).low)}</button></form>;
}

function Start({list,follows,again,reload,onOpen,onShelf,onSermons}){
 const [url,setUrl]=useState(''),[busy,setBusy]=useState(false),[why,setWhy]=useState(''),[show,setShowNow]=useState(()=>lastShow),[working,setWorking]=useState(''),[look,setLook]=useState(''),[seek,setSeek]=useState(''),[told,setTold]=useState(''),[all,setAll]=useState(null),[church,setChurch]=useState(''),[adding,setAdding]=useState(''),[picked,setPicked]=useState(''),[filling,setFilling]=useState(false);const picker=useRef(null);
 const setShow=s=>{remember(s);setShowNow(s);};
 // Ask the phone not to clear saved things when it is short of room.
 const keep=()=>{void navigator.storage?.persist?.().catch(()=>{});};
 const pdf=async(data,about)=>{const n=await savePdf(data,about);keep();onOpen(n.id,n.had);};
 async function choose(e){
  const files=[...(e.target.files||[])];e.target.value='';if(!files.length)return;
  setBusy(true);setWhy('');setShow(null);
  let added=0,had=0,one=null;
  for(const [i,f] of files.entries()){
   setTold(files.length>1?`Adding ${i+1} of ${files.length}…`:'Adding it…');
   try{
    if(await isLibrary(f)){const r=await addLibrary(f,(k,n)=>setTold(`Adding ${k} of ${n}…`));added+=r.added;had+=r.had;}
    else{one=await savePdf(await f.arrayBuffer(),{name:f.name.replace(/\.pdf$/i,'')});if(one.had)had++;else added++;}
   }catch(x){setWhy(x.reason||'storage');}
  }
  keep();await reload();setBusy(false);
  if(files.length===1&&one){setTold('');onOpen(one.id,one.had);return;}
  setTold(added||had?`${added} added.${had?` ${had} were already here.`:''}${added?' To get their points, tap Get points from everything unfinished.':''}`:'');
 }
 const begin=async found=>{const had=found.kind==='audio'&&list.find(x=>x.audio===found.audio);if(had){onOpen(had.id,true);return;}keep();const n=newItem(found,url.trim());await putNote(n);onOpen(n.id);};
 async function find(){
  const had=list.find(x=>x.kind!=='audio'&&sameLink(x.link,url.trim()));if(had){onOpen(had.id,true);return;}
  setBusy(true);setWhy('');setShow(null);
  try{const {found}=await ask('find',{url:url.trim()});if(found.kind==='show'){setLook('');const s={...found,link:url.trim()};setShow(s);void fill(s);}else if(found.kind==='pdf')await pdf(await fetchPdf(found.url),{name:found.title,link:url.trim(),source:found.source});else await begin(found);}
  catch(e){setWhy(e.reason||'storage');}
  setBusy(false);
 }
 async function confirm(){try{if(await confirmAccess())await (show?.more&&!url?fill(show):find());}catch{/* they can tap again */}}
 const saved=e=>list.find(x=>e.audio?x.audio===e.audio:sameLink(x.link,e.link));
 const following=show&&isFollow(follows,show.link),fresh=following?.fresh||[],isNew=e=>fresh.some(x=>epKey(x)===epKey(e));
 // Once he has opened a new one it is no longer new.
 const used=async list2=>{if(following){const gone=new Set(list2.map(epKey));await putNote({...following,fresh:fresh.filter(x=>!gone.has(epKey(x)))});await again();}};
 async function take(e){
  setBusy(true);setWhy('');setWorking(epKey(e));
  try{const had=saved(e),n=had||await fromList(e,show);keep();await used([e]);if(!n.ideas)void runItem(n.id).catch(()=>{});onOpen(n.id);}catch(x){setWhy(x.reason||'storage');}
  setBusy(false);setWorking('');
 }
 // A tap never spends anything. It opens the notes he has, or asks what he'd like.
 const tap=e=>{const had=saved(e);if(had?.ideas){void used([e]);onOpen(had.id);}else setPicked(picked===epKey(e)?'':epKey(e));};
 // Brings in every older page on its own, and keeps them so the next time is instant.
 async function fill(s){
  setFilling(true);
  try{
   for(let i=0;s.more&&i<80&&lastShow?.link===s.link;i++){
    const {found}=await ask('find',{url:s.more}),have=new Set(s.episodes.map(epKey)),add=(found.episodes||[]).filter(e=>!have.has(epKey(e)));
    s={...s,episodes:[...s.episodes,...add],more:found.more&&found.more!==s.more?found.more:''};
    if(lastShow?.link===s.link)setShow(s);
   }
   const f=isFollow(await listFollows(),s.link);
   if(f)await putNote({...f,episodes:s.episodes.slice(0,KEEP),seen:[...new Set([...f.seen,...s.episodes.map(epKey)])].slice(-3000),more:s.more,full:!s.more});
   await again();
  }catch(x){setWhy(x.reason||'storage');}
  setFilling(false);return s;
 }
 // The whole list, every page of it, before he is shown a price.
 async function wantAll(){setBusy(true);setWhy('');if(show.more&&!filling)await fill(show);setBusy(false);setAll('show');}
 const undone=unfinished(list);
 const drop=async f=>{setWhy('');try{await dropChurch(f);await again();if(show&&sameLink(show.link,f.link))setShow(null);}catch(x){setWhy(x.reason||'list');}};
 // His churches open at once from what's kept. One that hasn't loaded yet is opened fresh.
 async function openFollow(f){
  setUrl('');setWhy('');setLook('');setAll(null);
  if(f.episodes?.length&&!f.cut){const have=new Set(f.episodes.map(epKey));const s={kind:'show',title:f.title,link:f.link,church:f.church,more:f.more,episodes:[...f.fresh.filter(e=>!have.has(epKey(e))),...f.episodes]};setShow(s);window.scrollTo(0,0);if(s.more)void fill(s);return;}
  setBusy(true);setTold(`Opening ${f.title}…`);
  try{const {found}=await ask('find',{url:f.link,church:f.church});if(found.kind!=='show')throw Object.assign(new Error('list'),{reason:'no-audio'});await putNote({...withNew(f,found.episodes,Date.now(),found.more||'')});await again();const s={...found,church:f.church,title:f.title,link:f.link};setShow(s);window.scrollTo(0,0);void fill(s);}catch(x){setWhy(x.reason||'storage');}
  setTold('');setBusy(false);
 }
 async function addOne(e){
  e.preventDefault();setWhy('');setBusy(true);
  try{const f=await addChurch(church,'',null,adding!=='podcast');setChurch('');setAdding('');keep();await again();void checkFollows({onEach:again}).then(again);setTold(`${f.title} is on your list.`);}catch(x){setWhy(x.reason||'link');}
  setBusy(false);
 }
 const episodes=show?.episodes.filter(e=>e.title.toLowerCase().includes(look.trim().toLowerCase()))||[];
 return <><h2>Paste a link</h2>
  <p>A church’s website, a podcast, a web page or a PDF. You get its main points in fresh words, set beside your standards.</p>
  <form className="pp-form" onSubmit={e=>{e.preventDefault();void find();}}>
   <label>Link<input type="url" value={url} required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="https://" onChange={e=>{setUrl(e.target.value);setWhy('');}}/></label>
   <button className="nt-gold" disabled={busy||!url.trim()}>{busy?'Opening it…':'Open it'}</button>
  </form>
  <input ref={picker} type="file" multiple hidden onChange={choose}/>
  <button type="button" className="ex-pick" disabled={busy} onClick={()=>picker.current?.click()}>Choose PDFs from this device</button>
  {told&&<p className="ex-tip" role="status">{told}</p>}
  <AllProgress reload={reload} onConfirm={confirmAccess}/>
  {why&&<div className="nt-problem" role="alert">{problem(why)}{why==='owner-only'&&<button type="button" className="ac-copy" onClick={confirm}>{accessLabel()}</button>}</div>}{why==='budget'&&<Limit/>}
  {show&&<section className="ex-show"><h2>{show.title}</h2><p>Tap one to watch or hear it, or to get its points. Nothing is spent until you say so.</p>
   <div className="ac-row">{following?<button type="button" onClick={()=>void drop(following)}>Take off my {following.church?'churches':'podcasts'}</button>:<button type="button" onClick={async()=>{keep();await addChurch(show.link,show.title,show);await again();}}>Add to my {show.church?'churches':'podcasts'}</button>}<button type="button" onClick={()=>{setShow(null);setUrl('');}}>Close this list</button></div>
   {all==='show'?<ChooseAll key={look} title="Search all of them" show={show} things={episodes.filter(e=>!saved(e)?.ideas)} note={look.trim()?`Only the ones with “${look.trim()}” in the title.`:show.episodes.length>10?'To search just one subject, type it in Find one by title first.':''} onStarted={()=>{setAll(null);window.scrollTo(0,0);}} onClose={()=>setAll(null)}/>:<button type="button" className="ex-pick" disabled={busy||filling} onClick={()=>void wantAll()}>Search all of them</button>}
   {show.episodes.some(e=>saved(e)?.ideas)&&<p className="ex-tip"><em className="ex-done">✓ You have points from {show.episodes.filter(e=>saved(e)?.ideas).length} of these.</em> Search all skips them.</p>}
   {following&&<p className="ex-tip">On your list for good, and checked every week. You’ll see an alert when there’s something new.</p>}
   {fresh.length>1&&(all==='fresh'?<ChooseAll title="The new ones" show={show} things={fresh.filter(e=>!saved(e)?.ideas)} onStarted={p=>{void used(p);setAll(null);window.scrollTo(0,0);}} onClose={()=>setAll(null)}/>:<button type="button" className="ex-pick" disabled={busy} onClick={()=>setAll('fresh')}>Get points from the {fresh.length} new ones</button>)}
   {show.episodes.length>8&&<label className="ex-look">Find one by title<input value={look} onChange={e=>setLook(e.target.value)}/></label>}
   <ul>{episodes.map(e=><li key={epKey(e)}><button type="button" disabled={busy} aria-expanded={picked===epKey(e)} onClick={()=>tap(e)}><strong>{e.title}</strong><small>{[working===epKey(e)?'Opening it…':!saved(e)&&isNew(e)?'New':'',e.date?dayOf(e.date)+', '+new Date(e.date).getFullYear():'',e.seconds?lengthOf(e.seconds*1000):''].filter(Boolean).join(' · ')}</small><Mark n={saved(e)}/></button>{picked===epKey(e)&&<div className="ex-pickone"><Watch audio={e.audio} link={e.link} onUse={()=>void used([e])}/><button type="button" className="nt-gold" disabled={busy} onClick={()=>void take(e)}>{busy?'Opening it…':`Get its points, about ${money(estimate([e]).low)}`}</button></div>}</li>)}</ul>
   {!episodes.length&&<p>None has those words in its title.</p>}
   {show.more&&<p className="ex-tip" role="status">{filling?`Loading the older ones… ${show.episodes.length} so far.`:`${show.episodes.length} so far.`}</p>}
   {show.more&&!filling&&<button type="button" className="ex-pick" disabled={busy} onClick={()=>void fill(show)}>Show the rest</button>}</section>}
  {!show&&[['church','My churches','Add a church','Church’s website, podcast or YouTube','examplechurch.org'],['podcast','My podcasts','Add a podcast','Link from Apple Podcasts, Spotify or its site','https://']].map(([kind,name,add,ask1,eg])=><section key={kind} className="ex-show ex-folders"><h2>{name}</h2>
   <ul>{follows.filter(f=>f.church===(kind==='church')).map(f=><li key={f.id}><button type="button" disabled={busy} onClick={()=>void openFollow(f)}><strong>{f.title}</strong><small>{f.fresh.length?`${f.fresh.length} new`:f.episodes?.length?`${f.episodes.length}${f.more?'+':''} ready`:f.reason?'Couldn’t load':'Loading…'}</small></button></li>)}</ul>
   {adding===kind?<form className="pp-form ex-church" onSubmit={e=>void addOne(e)}><label>{ask1}<input type="text" inputMode="url" value={church} required autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={eg} onChange={e=>setChurch(e.target.value)}/></label><button className="nt-gold" disabled={busy||!church.trim()}>Add it</button><div className="ac-row"><button type="button" onClick={()=>setAdding('')}>Cancel</button></div></form>
    :<button type="button" className="ex-pick" onClick={()=>{setChurch('');setAdding(kind);}}>{add}</button>}</section>)}
  {!show&&<section className="ex-show ex-folders"><h2>My sources</h2>
   <a className="ex-watch" href="#library">Search your whole library</a>
   {list.length>0&&<label className="ex-look">Search them<input type="search" value={seek} placeholder="A title, verse, standard or word" onChange={e=>setSeek(e.target.value)}/></label>}
   {!seek.trim()&&undone.length>1&&(all==='undone'?<ChooseAll title="Everything unfinished" things={undone} onStarted={()=>{setAll(null);window.scrollTo(0,0);}} onClose={()=>setAll(null)}/>:<button type="button" className="ex-pick" onClick={()=>setAll('undone')}>Get points from everything unfinished ({undone.length})</button>)}
   {!seek.trim()&&<button type="button" className="ex-pick" onClick={()=>onShelf('standards')}>Look for new standards</button>}
   {seek.trim()?findIn(list,seek).length?<Rows items={findIn(list,seek)} onOpen={onOpen}/>:<p>Nothing saved has that in it.</p>:<ul>{SHELVES.map(([id,name])=>{const many=list.filter(n=>shelfOf(n)===id).length;return <li key={id}><button type="button" onClick={()=>onShelf(id)}><strong>{name}</strong><small>{many||'None yet'}</small></button></li>;})}<li><button type="button" onClick={onSermons}><strong>Sermons I recorded</strong><small>In Notes</small></button></li></ul>}</section>}
 </>;
}

// The PDF he saved, to read again or send on.
function Saved({n}){
 const [file,setFile]=useState(null);
 useEffect(()=>{let url='',on=true;getPieces(n.id).then(([p])=>{if(!p||!on)return;const f=new File([p.data],n.file,{type:'application/pdf'});url=URL.createObjectURL(f);setFile({f,url,share:Boolean(navigator.canShare?.({files:[f]}))});}).catch(()=>{});return()=>{on=false;if(url)URL.revokeObjectURL(url);};},[n.id,n.file]);
 if(!file)return null;
 return <div className="ac-row ex-file"><a href={file.url} target="_blank" rel="noreferrer">Open the PDF</a>{file.share?<button type="button" onClick={()=>void navigator.share({files:[file.f]}).catch(()=>{})}>Send or save it</button>:<a href={file.url} download={n.file}>Download it</a>}</div>;
}
// A long PDF, some pages at a time.
function Pages({n,onGo}){
 const all=n.pages.length,next=Math.min(all,Math.max(0,...n.done.map(d=>d.to))+1);
 const [from,setFrom]=useState(String(n.todo?.from||next)),[to,setTo]=useState(String(n.todo?.to||lastThatFits(n.pages,next)));
 const a=Number(from),b=Number(to),sound=Number.isInteger(a)&&Number.isInteger(b)&&a>=1&&b>=a&&b<=all,most=sound?lastThatFits(n.pages,a):0;
 return <form className="pp-form ex-pages" onSubmit={e=>{e.preventDefault();onGo({from:a,to:b});}}>
  <p>{n.done.length?`So far: pages ${n.done.map(d=>`${d.from}–${d.to}`).join(', ')} of ${all}.`:`This PDF has ${all} pages, more than one go can hold. Pick which to read.`}</p>
  <div><label>From page<input inputMode="numeric" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To page<input inputMode="numeric" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
  {sound&&b>most&&<p>That’s too much for one go. From page {a}, stop at {most}.</p>}
  <button className="nt-gold" disabled={!sound||b>most}>{n.done.length?'Get points from these too':'Get points from these pages'}, about {money(estimate([{folder:'Links',kind:'page'}]).low)}</button></form>;
}

// To watch or hear it himself. Costs nothing.
function Watch({audio,link,onUse}){
 const tube=audio?.startsWith('youtube:')?audio.slice(8):'';
 if(tube)return <a className="ex-watch" href={`https://www.youtube.com/watch?v=${tube}`} target="_blank" rel="noreferrer" onClick={onUse}>Watch on YouTube</a>;
 if(audio)return <audio controls preload="none" src={audio} onPlay={onUse}>Your browser can’t play this.</audio>;
 return link?<a className="ex-watch" href={link} target="_blank" rel="noreferrer" onClick={onUse}>Open it on their site</a>:null;
}

function Item({n,already,reload,onGone,onNavigate}){
 const [redoing,setRedoing]=useState(false),[busy,setBusy]=useState(()=>isRunning(n.id)),[sure,setSure]=useState(false),[copied,setCopied]=useState(false);
 const go=()=>{void runItem(n.id).catch(()=>{});setBusy(true);};
 const hear=()=>{void listenAgain(n.id).catch(()=>{}).finally(()=>void reload());setTimeout(()=>{void reload();setBusy(true);},150);};
 const again=`Listen again and write notes, about ${money(estimate([{...n,ideas:null}]).low)}`;
 // Uses the words already saved, so nothing is listened to again.
 const rewrite=()=>{if(n.kind!=='pdf'){go();return;}setRedoing(true);void finish(n.id,runItem,Date.now()).catch(()=>{}).finally(()=>void reload().then(()=>setRedoing(false)));};
 const pagesGo=async todo=>{await putNote({...n,todo,reason:''});go();};
 const long=n.kind==='pdf'&&n.pages.length>0&&!(n.done.length===1&&n.done[0].from===1&&n.done[0].to===n.pages.length);
 const fresh=long&&!n.ideas&&!n.reason&&n.todo?.to!==n.pages.length;
 // While it works, show how far it has got, then the finished page.
 useEffect(()=>{
  if(!busy)return undefined;
  let on=true;const t=setInterval(reload,4000);
  runItem(n.id).catch(()=>{}).finally(()=>{if(on)void reload().then(()=>{if(on)setBusy(false);});});
  return()=>{on=false;clearInterval(t);};
 },[busy,n.id,reload]);
 async function confirm(){try{if(await confirmAccess())go();}catch{/* they can tap again */}}
 const heard=n.texts.filter(t=>typeof t==='string').length,parts=n.parts;
 const read=v=>{setBibleReaderIntent(v.open,{translation:'kjv',returnRoute:ROUTES.EXTRACT,source:'notes'});onNavigate(ROUTES.BIBLE_SUPPORT);};
 if(redoing)return <article className="ex-item"><h2>{n.title}</h2><p className="ex-tip" role="status">Writing the notes again, a stretch of pages at a time. Keep the app open.</p></article>;
 return <article className="ex-item">{already&&<p className="ex-already" role="status">You already have this one. {n.ideas?'Here are its points.':'You just haven’t gotten its points yet.'} Nothing was spent.</p>}<h2>{n.title}</h2>
  <p className="nt-when">{[dayOf(n.createdAt),n.author||n.ideas?.who,n.source!==n.title&&n.source].filter(Boolean).join(' · ')} {n.link&&<a href={n.link} target="_blank" rel="noreferrer">Open the link</a>}</p>
  {n.kind==='pdf'&&<Saved n={n}/>}
  {n.kind==='audio'&&<Watch audio={n.audio} link={n.link}/>}
  {(n.todo&&!fresh||!n.ideas&&n.kind!=='pdf'||busy&&!n.ideas)&&(busy?<div className="ex-wait" role="status"><p>{n.kind==='audio'&&(!parts||heard<parts)?parts?`The app is listening for you: part ${Math.min(heard+1,parts)} of ${parts}`:'The app is listening for you…':'Writing it up next to your standards…'}</p>
     {n.kind==='audio'&&parts>0&&<progress max={parts+1} value={heard}/>}<p>Keep the app open. {n.kind==='audio'?'A long episode takes several minutes.':'This takes a minute or so.'}</p></div>
   :n.reason==='thin'?<div className="ex-wait"><p>{problem('thin')}</p><button type="button" className="nt-gold" onClick={hear}>{again}</button></div>
   :<div className="ex-wait"><p>{n.reason?problem(n.reason):heard&&n.kind==='audio'?'This one isn’t finished.':'Saved. You don’t have its points yet.'}</p>{n.reason==='budget'&&<Limit/>}<button type="button" className="nt-gold" onClick={n.reason==='owner-only'?confirm:go}>{n.reason==='owner-only'?accessLabel():heard&&n.kind==='audio'?'Keep going':`Get its points, about ${money(estimate([n]).low)}`}</button></div>)}
  {n.before&&!n.ideas&&!busy&&<button type="button" className="ex-pick" onClick={()=>{void goBack(n.id).then(reload);}}>Go back to the notes I had</button>}
  {n.reason==='pdf-scan'&&<p className="nt-problem">{problem('pdf-scan')}</p>}
  {fresh&&!busy&&<Pages n={n} onGo={pagesGo}/>}
  {n.ideas&&!busy&&thin(n)&&<div className="ex-wait"><p><strong>Don’t use these notes yet.</strong> The app only caught {n.texts.join(' ').split(/\s+/).filter(Boolean).length} words of this one. That’s fixed now.</p><button type="button" className="nt-gold" onClick={hear}>{again}</button></div>}
  {n.ideas&&n.kind==='audio'&&!busy&&!thin(n)&&loopedIn(n.texts)&&<div className="ex-wait"><p>These notes are good to use, but the app got stuck repeating a song for a while, so a few minutes of preaching may be missing. That’s fixed now. Your notes are kept until the new ones are done.</p><button type="button" className="ex-pick" onClick={hear}>{again}</button></div>}
  {(n.kind==='audio'||n.ideas)&&!busy&&!(n.ideas&&thin(n))&&<ShareSermon share={shareOf({title:n.title,person:n.author||preacherIn(n.title,n.source)||n.who||n.ideas?.who||'',place:n.source,date:n.date||'',link:n.audio?.startsWith('youtube:')?'https://www.youtube.com/watch?v='+n.audio.slice(8):n.link,outlines:n.ideas?.outlines,points:n.ideas?.points})}/>}
  {n.ideas&&<>{n.ideas.summary.split('\n\n').map((s,i)=><p className="ex-sum" key={i}>{s}</p>)}
   {n.ideas.outlines?.length>0?<Outline list={n.ideas.outlines} onRead={read}/>:<p className="ex-tip">These were written before preacher’s notes. Tap Write the notes again below to get them.</p>}
   <NoteCheck n={n} reload={reload}/>
   <h3 className="ex-beside">Beside your standards</h3>
   {GROUPS.map(([fit,name,line])=>{const l=n.ideas.points.filter(p=>p.fit===fit);return l.length>0&&<section key={fit} className={'ex-group ex-'+fit}><h3>{name}</h3>{line&&<p>{line}</p>}
    <ul>{l.map((p,i)=><li key={i}><p className="ex-point">{p.point}</p>
     {p.where&&<p className="ex-std">From {p.where}</p>}
     {p.note&&<p>{p.note}</p>}
     {p.check&&<p><strong>Check first: </strong>{p.check}</p>}
     {p.close&&<p><strong>Too close to their words.</strong> Say it fresh before you use it.</p>}
     {p.standards.map(s=><p className="ex-std" key={s.id}><b>{s.id}</b> {s.title}</p>)}
     {p.verses.length>0&&<div className="ac-row">{p.verses.map((ref,k)=>{const v=verseLink(ref);return v?<button type="button" key={k} onClick={()=>read(v)}>{v.reference}</button>:<span key={k}>{ref}</span>;})}</div>}</li>)}</ul></section>;})}
   {n.missed&&<p className="ex-tip">About {Math.max(1,Math.round(Object.values(n.missed).reduce((t,x)=>t+x,0)/60))} minutes of this couldn’t be heard, so something may be missing from these notes.</p>}
   <p className="nt-care">Written by AI from the {n.kind==='audio'?'recording':n.kind==='book'?'words you put in':n.kind==='pdf'?'PDF':'page'}, so it can {n.kind==='audio'?'mishear':'misread'} or miss something. Check the verses. Nothing here has been added to your standards.</p>
   <button type="button" className="nt-gold" onClick={async()=>{if(await copyText(ideasAsText(n))){setCopied(true);setTimeout(()=>setCopied(false),1800);}}}>{copied?'Copied':'Copy it all for Claude'}</button></>}
  {n.ideas?.notes?.length>0&&<details className="nt-words"><summary>Everything else it taught, kept for later ({n.ideas.notes.length})</summary><ul>{n.ideas.notes.map((t,i)=><li key={i}><p><strong>{t.subject}.</strong> {t.what}{t.verses.length>0&&` (${t.verses.join('; ')})`}</p></li>)}</ul></details>}
  {n.ideas&&!busy&&!n.todo&&<button type="button" className="ex-pick" onClick={rewrite}>Write the notes again, about {money(estimate([n.kind==='pdf'?{...n,done:[]}:{folder:'Links',kind:'page'}]).low)}</button>}
  {busy&&n.ideas&&<p className="ex-tip" role="status">Writing them again. This takes a minute or so…</p>}
  {long&&n.ideas&&!busy&&!n.todo&&<Pages key={n.done.length} n={n} onGo={pagesGo}/>}
  {heard>0&&<details className="nt-words"><summary>{n.kind==='audio'?'What was said, for checking':n.kind==='book'?'The words you put in':'What the page said, saved'}</summary><p>{n.texts.filter(Boolean).join('\n\n')}</p></details>}
  <label className="ex-look ex-move">Folder<select value={shelfOf(n)} onChange={async e=>{await moveItem(n.id,e.target.value);await reload();}}>{SHELVES.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
  <div className="ac-row ex-end">{sure?<><button type="button" className="is-remove" onClick={async()=>{await forget(n.id);onGone();}}>Yes, delete it</button><button type="button" onClick={()=>setSure(false)}>Keep it</button></>:<button type="button" className="is-remove" onClick={()=>setSure(true)}>Delete</button>}</div>
 </article>;
}
