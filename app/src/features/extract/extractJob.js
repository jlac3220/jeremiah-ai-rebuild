// A link -> its words -> ideas. Saved on this device after every step, so a long
// episode picks up where it stopped.
import {deleteNote,getNote,listNotes,putNote,putPiece} from '../notes/notesStore.js';
import {isOutOfCredit,setCreditOut} from '../../services/credit.js';
import {lastThatFits,MAX_PDF,pdfPages} from './pdfPages.js';
import {unloop} from './unloop.js';
const ENDPOINT='/api/jeremiah/live-voice?action=extract-';
// The phone cuts the line whenever he leaves the app. So wait until he's back and ask
// again: the server holds what it finished, and the answer isn't paid for twice.
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const back=()=>typeof document==='undefined'||document.visibilityState==='visible'?Promise.resolve():new Promise(r=>{const f=()=>{if(document.visibilityState==='visible'){document.removeEventListener('visibilitychange',f);r();}};document.addEventListener('visibilitychange',f);});
export async function ask(action,body){
 for(let i=0;;i++){
  try{return await askOnce(action,body);}
  catch(e){if(e.reason!=='offline'||i>=6)throw e;await back();await wait(Math.min(15_000,1500*2**i));}
 }
}
async function askOnce(action,body){
 let r;
 try{r=await fetch(ENDPOINT+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(300_000)});}
 catch{throw Object.assign(new Error('offline'),{reason:'offline'});}
 const j=await r.json().catch(()=>({}));
 if(isOutOfCredit(j.reason))setCreditOut(true);else if(r.ok&&j.ok&&['ideas','standards'].includes(action))setCreditOut(false);
 if(!r.ok||!j.ok)throw Object.assign(new Error('failed'),{reason:j.reason||String(r.status)});
 return j;
}
export const PROBLEMS={
 'owner-only':'Confirm it’s you first.',offline:'The connection dropped. Your place is saved. Tap to go on.',
 link:'That doesn’t look like a web link. Copy the whole link and paste it again.',
 'no-sermons':'I found the church’s site, but its sermons are in a player I can’t read. Look for their podcast on Apple Podcasts or Spotify and paste that link.',
 'youtube-church':'This church keeps its sermons on YouTube, and the app needs your Google keys before it can open YouTube. Until then, if you have a sermon’s words, add them under Church sermons.',
 'video-only':'That sermon is only on video, and I can’t open video. Look for the church’s podcast, or an audio link.',
 thin:'The app caught hardly any words of this one, so it didn’t write notes, and the write-up wasn’t charged. If it’s a sermon, tap Listen again. If it’s mostly singing, there isn’t much to write.',
 youtube:'The app needs your Google keys before it can open YouTube. If the same teaching is a podcast or on a web page, use that link for now.',
 'youtube-key':'Google didn’t accept the YouTube key. Check it in Vercel.','gemini-key':'Google didn’t accept the Gemini key. Check it in Vercel.','google-limit':'Google’s limit for now is used up. Your place is saved. Try again later.',
 'youtube-closed':'Google couldn’t open that video. It may be private, live right now, or blocked. Your place is saved.',
 spotify:'I couldn’t match that Spotify show. Try the show’s link from Apple Podcasts, or its own website.',
 'no-audio':'I couldn’t find an episode there. Try the link to the show, or to one episode.',
 'audio-kind':'I can’t open that kind of sound file. Try the same episode from another podcast site.',
 'too-long':'That recording is too long to open.','pdf-big':'That PDF is too big. Try one under 60 MB.','pdf-locked':'That PDF has a password on it, so I can’t read it.','pdf-bad':'I couldn’t read that PDF. Try downloading it, then choose it from your phone.',
 'pdf-scan':'The PDF is saved, but its pages are pictures, so I can’t read the words. Send it to Claude, or add it under Books with Scan Text.',
 blocked:'That site won’t let the app open it. It may need a sign-in.',gone:'That page isn’t there any more. Check the link.',
 'not-words':'I couldn’t find enough to read on that page.','too-short':'There weren’t enough words there to work with.',
 slow:'That site took too long to answer. Try again.',unreachable:'I couldn’t open that link. Check it and try again.',
 budget:'You’ve reached your spending limit for now. Your place is saved.',
 'budget-check':'I couldn’t check your spending limit, so I didn’t spend anything. Try again in a moment.',
 'no-credit':'Your OpenAI credit is used up. Add some, then tap Keep going. Your place is saved.',
 gate_limit:'It has asked for a lot at once, so it’s waiting a few minutes. It goes on by itself.',list:'I couldn’t reach your church list. Try again in a moment.',
 'library-off':'I couldn’t reach your library. Try again in a moment.',
 'nothing-saved':'Nothing you’ve saved talks about that yet. Try other words for it.',
 'google-busy':'Google is too busy to listen right now. Your place is saved. Wait a few minutes, then tap Keep going. If it keeps saying this, today’s free 8 hours may be used up, and it will work again tomorrow.','provider-unreachable':'The listening took too long to answer. Your place is saved. Tap Keep going.',
 library:'That library file didn’t come through whole. Download it again and try once more.',
};
export const problem=r=>PROBLEMS[r]||String(r).startsWith('provider-refused')&&`OpenAI didn’t take that one${String(r).includes(':')?` (${String(r).split(':')[1]})`:''}. Your place is saved. Tap Keep going.`||`That didn’t finish${r?` (${r})`:''}. Your place is saved. Try again.`;
export const newItem=(found,link)=>({id:'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),folder:'Links',kind:found.kind,link,...(found.church&&{shelf:'sermon'}),title:found.title,source:found.source||'',audio:found.audio||'',ms:(found.seconds||0)*1000,createdAt:Date.now(),texts:found.kind==='page'?[found.text]:[],parts:found.kind==='page'?1:0,state:'saved',reason:''});

// A PDF from a link, brought down in parts.
export async function fetchPdf(url){
 const got=[];let from=0;
 for(;;){
  let r;try{r=await fetch(ENDPOINT+'file',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,from})});}catch{throw Object.assign(new Error('offline'),{reason:'offline'});}
  if(!r.ok){const j=await r.json().catch(()=>({}));throw Object.assign(new Error('failed'),{reason:j.reason||String(r.status)});}
  const b=await r.arrayBuffer();got.push(b);from+=b.byteLength;
  if(r.headers.get('X-More')!=='1'||!b.byteLength)break;
  if(from>MAX_PDF)throw Object.assign(new Error('big'),{reason:'pdf-big'});
 }
 return new Blob(got).arrayBuffer();
}
// Saves the PDF itself beside its words, so the page can disappear and he still has it.
export async function savePdf(data,{name,link='',source='',shelf='pdf'}){
 const {pages,title,author}=await pdfPages(data);
 // The same PDF again, whatever it is called now, opens the one he has.
 const words=pages.join('\n'),had=words.length>=300&&(await listNotes()).find(n=>n.folder==='Links'&&n.pages?.length===pages.length&&n.pages.join('\n').replace(/\s+/g,'')===words.replace(/\s+/g,''));
 if(had)return {...had,had:true};
 const id='x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),readable=pages.join('').length>=300,to=readable?lastThatFits(pages,1):0;
 const n={id,folder:'Links',kind:'pdf',shelf,link,title:title||name,source,author,file:`${(name||title||'document').replace(/[^\p{L}\p{N} ._-]+/gu,' ').trim()||'document'}.pdf`,audio:'',ms:0,createdAt:Date.now(),pages,todo:readable?{from:1,to}:null,done:[],texts:[],parts:1,state:'saved',reason:readable?'':'pdf-scan'};
 await putPiece({noteId:id,index:0,data,type:'application/pdf'});await putNote(n);
 return {...n,whole:readable&&to===pages.length};
}
// The link as he would recognise it, so one already saved opens instead of costing again.
export const sameLink=(a,b)=>{const k=x=>{try{const u=new URL(x);for(const p of [...u.searchParams.keys()])if(/^(utm_|si$|fbclid|gclid)/.test(p))u.searchParams.delete(p);return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'')+u.search;}catch{return x;}};return Boolean(a&&b)&&k(a)===k(b);};
export function findIn(list,words){
 const w=words.toLowerCase().split(/\s+/).filter(Boolean);
 return list.filter(n=>{const t=[n.title,n.source,n.author,n.link,n.ideas?.who,n.ideas?.summary,...(n.ideas?.notes||[]).flatMap(t=>[t.subject,t.what,...t.verses]),...(n.ideas?.points||[]).flatMap(p=>[p.point,p.note,...p.verses,...p.standards.flatMap(s=>[s.id,s.title])])].filter(Boolean).join(' ').toLowerCase();return w.every(x=>t.includes(x));});
}

// A sermon or episode from a list. Some lists give the sound, some only the sermon's page.
export async function fromList(e,show){
 const found=e.audio?{kind:'audio',audio:e.audio,seconds:e.seconds}:(await ask('find',{url:e.link})).found;
 if(found.kind==='show')throw Object.assign(new Error('list'),{reason:'no-audio'});
 if(found.kind==='pdf')return savePdf(await fetchPdf(found.url),{name:e.title,link:e.link,source:show.title,shelf:show.church?'sermon':'pdf'});
 const n={...newItem({...found,title:e.title,source:show.title,church:show.church},e.link||show.link),entry:e.audio||e.link,date:e.date||0};await putNote(n);return {...n,whole:true};
}

// His churches and shows. The list lives on the server, so it's permanent and the same on
// every device. Each one's sermons are kept here, ready to open, and looked at again weekly.
// Looking is free. Listening is his choice.
export const WEEK=7*86_400_000,KEEP=3000;
export const epKey=e=>e.link||`${e.title}|${e.date||e.audio}`;
export const listFollows=async()=>(await listNotes()).filter(n=>n.folder==='Follow').sort((a,b)=>a.title.localeCompare(b.title));
export const isFollow=(list,link)=>list.find(f=>sameLink(f.link,link));
const blank=({link,title,church=true})=>({id:'f'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),folder:'Follow',link,title,church,seen:[],fresh:[],episodes:[],more:'',synced:false,createdAt:Date.now(),checkedAt:0,reason:''});
export function withNew(f,episodes,now,more=''){
 // The first look fills the list. Nothing is "new" until a later one.
 const first=!f.checkedAt&&!f.seen.length,seen=new Set(f.seen),fresh=first?[]:episodes.filter(e=>!seen.has(epKey(e)));
 // Older ones already on the list stay: a weekly look only reads the newest page.
 const now2=new Set(episodes.map(epKey)),all=[...episodes,...(f.episodes||[]).filter(e=>!now2.has(epKey(e)))],whole=Boolean(f.full)&&episodes.some(e=>seen.has(epKey(e)));
 return {...f,full:whole||!more,seen:[...new Set([...seen,...episodes.map(epKey)])].slice(-3000),fresh:[...fresh,...f.fresh].slice(0,100),episodes:all.slice(0,KEEP),more:whole?'':more,cut:false,checkedAt:now,reason:''};
}
const kindOf=f=>f.church?'church':'podcast';
export const addChurch=async(link,title='',show=null,church=show?Boolean(show.church):true)=>{
 const url=/^https?:\/\//i.test(link.trim())?link.trim():'https://'+link.trim();
 const had=isFollow(await listFollows(),url);if(had)return had;
 const name=title||show?.title||new URL(url).hostname.replace(/^www\./,'');
 const f=show?{...withNew(blank({link:url,title:name,church}),show.episodes,Date.now(),show.more||'')}:blank({link:url,title:name,church});
 await putNote(f);
 // Kept here either way. If the server can't be reached it goes up the next time.
 await ask('churches',{op:'add',church:{link:url,title:name,kind:kindOf(f)}}).then(()=>putNote({...f,synced:true})).catch(()=>{});
 return f;
};
export async function dropChurch(f){await ask('churches',{op:'remove',church:{link:f.link,kind:kindOf(f)}});await deleteNote(f.id);}
// Which version of his standards is in the app now, so older comparisons can be spotted.
const STAMP='jeremiah.standards.stamp';
export const outdated=list=>{let now='';try{now=localStorage.getItem(STAMP)||'';}catch{/* unknown */}return list.filter(n=>n.ideas&&(!n.ideas.outlines||now&&n.stamp!==now));};
// Bring this device and the server's list together.
export async function syncChurches(send=op=>ask('churches',op)){
 let {churches,stamp}=await send({op:'list'});
 if(stamp)try{localStorage.setItem(STAMP,stamp);}catch{/* only used to offer a fresh comparison */}
 for(const f of await listFollows()){
  const there=churches.find(c=>sameLink(c.link,f.link));
  if(there){if(!f.synced)await putNote({...f,synced:true});}
  else if(f.synced)await deleteNote(f.id); // he took it off on another device
  else{({churches}=await send({op:'add',church:{link:f.link,title:f.title,kind:kindOf(f)}}));await putNote({...f,synced:true});}
 }
 const here=await listFollows();
 for(const c of churches)if(!here.some(f=>sameLink(f.link,c.link)))await putNote({...blank({...c,church:c.kind!=='podcast'}),synced:true});
}
// Every title on his lists goes into the library, so a sermon can be found by preacher or
// subject before anyone has listened to it. Free, and only what hasn't gone yet.
export async function catalogLists(send=b=>ask('study',b)){
 for(const f of await listFollows()){
  const mark=`v4|${f.episodes?.length||0}|${f.episodes?.[0]?epKey(f.episodes[0]):''}`;if(!f.episodes?.length||f.cataloged===mark)continue;
  for(let i=0;i<f.episodes.length;i+=500)await send({op:'catalog',place:f.title,kind:kindOf(f),rows:f.episodes.slice(i,i+500).map(({title,audio,link,date,seconds})=>({title,audio,link,date,seconds}))});
  const now=await getNote(f.id);if(now)await putNote({...now,cataloged:mark});
 }
}
// Brings in every older page of every list, a page at a time, so the library has them all.
let filling=null;
export function fillLists(find=(url,church)=>ask('find',{url,church}),onEach){
 filling=filling||(async()=>{
  for(const f0 of await listFollows()){
   let f=f0;
   for(let i=0;f.more&&i<80;i++){
    const {found}=await find(f.more,f.church),have=new Set(f.episodes.map(epKey)),add=(found.episodes||[]).filter(e=>!have.has(epKey(e))),more=found.more&&found.more!==f.more?found.more:'';
    const now=await getNote(f.id);if(!now)break;
    f={...now,episodes:[...now.episodes,...add.filter(e=>!now.episodes.some(x=>epKey(x)===epKey(e)))].slice(0,KEEP),seen:[...new Set([...now.seen,...add.map(epKey)])].slice(-3000),more,full:!more};
    await putNote(f);
   }
   onEach?.();
  }
 })().finally(()=>{filling=null;});
 return filling;
}
let checking=null;
export function checkFollows({force=false,now=Date.now(),find=(url,church)=>ask('find',{url,church}),sync=syncChurches,onEach}={}){
 checking=checking||(async()=>{
  await sync().catch(()=>{});
  for(const f of await listFollows()){
   if(!force&&now-f.checkedAt<WEEK)continue;
   let next;
   try{const {found}=await find(f.link,f.church);if(found.kind!=='show')throw Object.assign(new Error('list'),{reason:'no-audio'});
    // A church he only gave an address for takes its site's own name.
    const plain=f.title===new URL(f.link).hostname.replace(/^www\./,'');next={...withNew(f,found.episodes,now,found.more||''),title:plain?found.title:f.title};}
   // A miss is tried again the next time he opens it.
   catch(e){next={...f,reason:e?.reason||'unreachable'};}
   const still=await getNote(f.id);if(still)await putNote({...next,synced:still.synced});
   onEach?.();
  }
  return listFollows();
 })().finally(()=>{checking=null;});
 return checking;
}

// Look across everything he has saved for teachings his standards leave out. Points the
// standards conflict with are left behind here, so they can never become a suggestion.
const SCAN='standards-scan';
export const getScan=async()=>(await getNote(SCAN))||null;
export const pointsFor=(list,skip=[])=>list.filter(n=>n.ideas&&!skip.includes(n.id)).flatMap(n=>[...n.ideas.points,...(n.ideas.notes||[]).map(t=>({fit:'outside',point:`${t.subject}: ${t.what}`,note:'',verses:t.verses}))].filter(p=>p.fit==='adds'||p.fit==='outside').map(p=>({item:n.id,title:n.title,text:[p.point,p.note,p.verses.length?`(${p.verses.join('; ')})`:''].filter(Boolean).join(' ')})));
export const SCAN_GO=300;
export async function scanStandards(list,all=false){
 const old=await getScan(),ideas=old?.ideas||[],points=pointsFor(list,all?[]:old?.looked||[]),got=[];
 // A few hundred at a time, however much he has saved.
 for(let k=0;k<points.length;k+=SCAN_GO){
  const go=points.slice(k,k+SCAN_GO),r=await ask('standards',{points:go.map(p=>p.text),no:[...ideas.filter(i=>i.say==='no'),...got].map(i=>i.title)});
  got.push(...r.ideas.map(i=>({...i,from:i.from.map(n=>n+k)})));
 }
 // What he kept or turned down stays. Anything he hadn't answered gives way to the new look.
 const answered=ideas.filter(i=>i.say||!all),have=new Set(answered.map(i=>i.title.toLowerCase()));
 const fresh=got.filter(i=>!have.has(i.title.toLowerCase())).map((i,k)=>({...i,id:Date.now().toString(36)+k,say:'',from:[...new Map(i.from.map(n=>[points[n-1].item,{id:points[n-1].item,title:points[n-1].title}])).values()]}));
 const next={id:SCAN,folder:'Scan',title:'New standards',createdAt:old?.createdAt||Date.now(),lookedAt:Date.now(),looked:[...new Set([...(all?[]:old?.looked||[]),...list.filter(n=>n.ideas).map(n=>n.id)])],ideas:[...fresh,...answered]};
 await putNote(next);return next;
}
export async function answerScan(id,say){const s=await getScan();if(!s)return null;const next={...s,ideas:s.ideas.map(i=>i.id===id?{...i,say}:i)};await putNote(next);return next;}
export const scanAsText=ideas=>['Possible standards I want to look at with you:',...ideas.flatMap(i=>['',`${i.kind==='add'?`Add to ${i.near.map(s=>s.id).join(', ')}`:`New (${i.area})`}: ${i.title}`,i.statement,i.verses.join('; '),'Why: '+i.why,'From: '+i.from.map(f=>f.title).join('; ')])].join('\n');

// From a book there is no link: he types, pastes or scans the words himself.
export const newBook=({book,author,part,words,shelf='book'})=>({id:'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),folder:'Links',kind:'book',shelf,link:'',title:part||book,source:book,author,audio:'',ms:0,createdAt:Date.now(),texts:[words.slice(0,120_000)],parts:1,state:'saved',reason:''});
// The folders. Each saved item sits in one, and he can move it.
export const SHELVES=[['sermon','Church sermons'],['podcast','Podcasts'],['website','Websites'],['pdf','PDFs'],['book','Books'],['other','Other']];
export const shelfOf=n=>SHELVES.some(([id])=>id===n.shelf)?n.shelf:n.kind==='audio'?'podcast':['book','pdf'].includes(n.kind)?n.kind:'website';
// One folder's items, kept together by show, site or book.
export function bySource(list,shelf){
 const groups=new Map();
 for(const n of list.filter(x=>shelfOf(x)===shelf)){const k=n.source||'';groups.set(k,[...(groups.get(k)||[]),n]);}
 return [...groups].sort((a,b)=>a[0].localeCompare(b[0]));
}
export async function moveItem(id,shelf){const n=await getNote(id);if(n)await putNote({...n,shelf});}

// A busy or slow answer is asked for again before he ever hears about it.
const LATER=new Set(['google-busy','provider-unreachable','slow','unreachable','incomplete','500','502','503','504']);
export async function patient(get,{waits=[8_000,30_000]}={}){for(let i=0;;i++)try{return await get();}catch(e){if(i>=waits.length||!LATER.has(e?.reason))throw e;await wait(waits[i]);}}
// Ten minutes or more of sound with under 15 words a minute wasn't really heard.
export const thin=n=>n.kind==='audio'&&n.ms>=600_000&&n.parts>0&&n.texts.filter(t=>typeof t==='string').length===n.parts&&n.texts.join(' ').split(/\s+/).filter(Boolean).length<n.ms/60_000*15;
// Good notes are put aside, not thrown away, until the new ones are finished.
export async function listenAgain(id){const n=await getNote(id);if(n)await putNote({...n,before:n.ideas&&!thin(n)?{texts:n.texts,parts:n.parts,ideas:n.ideas,stamp:n.stamp,missed:n.missed||null,state:n.state}:n.before||null,texts:[],parts:0,ideas:null,missed:null,reason:'',listened:Date.now()});return runItem(id);}
export async function goBack(id){const n=await getNote(id);if(n?.before)await putNote({...n,...n.before,before:null,reason:''});}
const running=new Map();
export const isRunning=id=>running.has(id);
// Each finished part is saved, so the page reads progress from the saved item.
export function runItem(id){
 if(!running.has(id))running.set(id,(async()=>{
  const save=async patch=>{const now=await getNote(id);if(!now)throw Object.assign(new Error('deleted'),{reason:'deleted'});const next={...now,...patch};await putNote(next);return next;};
  try{
   let n=await save({reason:''});
   // Several parts are heard at once, but saved one after another so none is lost.
   let line=Promise.resolve();const keep=f=>{const p=line.then(f);line=p.catch(()=>{});return p;};
   const words=async part=>{const r=await patient(()=>ask('words',{audio:n.audio,part,...(n.listened&&{again:n.listened})}));await keep(async()=>{const now=await getNote(id);if(!now)throw Object.assign(new Error('deleted'),{reason:'deleted'});
    const texts=[...now.texts];for(let i=texts.length;i<r.parts;i++)texts[i]=null;texts[part]=r.text;n={...now,texts,parts:r.parts,...(r.who&&!now.who&&{who:r.who}),...(r.missed&&{missed:{...now.missed,[part]:r.missed}})};await putNote(n);});};
   if(n.kind==='audio'){
     if(!n.parts)await words(0);
    const todo=Array.from({length:n.parts},(_,i)=>i).filter(i=>typeof n.texts[i]!=='string');
    // One stretch that won't come doesn't hold up the rest. What stops them all still stops.
    let held=null;const ear=async()=>{while(todo.length)try{await words(todo.shift());}catch(e){if(!LATER.has(e?.reason)||held)throw e;held=e;}};
    const done=await Promise.allSettled(Array.from({length:n.audio.startsWith('youtube:')?1:3},ear)),bad=done.find(d=>d.status==='rejected');if(bad)throw bad.reason;if(held)throw held;
   }
   // Notes made from a handful of words would be made up from almost nothing.
   if(thin(n))throw Object.assign(new Error('thin'),{reason:'thin'});
   const at=n.kind==='pdf'&&n.todo;if(n.kind==='pdf'&&!at)return;
   const again=n.ideas&&!at?Date.now():0; // a fresh comparison, not the held one
   const {ideas,stamp}=await ask('ideas',{title:[n.title,n.kind==='book'&&n.source!==n.title?n.source:'',n.author].filter(Boolean).join(', '),again,words:at?n.pages.slice(at.from-1,at.to).join('\n'):(n.kind==='audio'?n.texts.map(t=>unloop(t).text):n.texts).join('\n')});
   if(at){
    // Each run of pages adds to what the earlier pages gave.
    const label=`pages ${at.from}–${at.to}`,long=n.pages.length>at.to-at.from+1,old=n.ideas;
    const points=[...(old?.points||[]),...ideas.points.map(p=>long?{...p,where:label}:p)];
    await save({ideas:{who:old?.who||ideas.who,summary:old?`${old.summary}\n\n${ideas.summary}`:ideas.summary,points,notes:[...(old?.notes||[]),...(ideas.notes||[])],outlines:[...(old?.outlines||[]),...(ideas.sermon?[{...ideas.sermon,...(long&&{where:label})}]:[])]},stamp,done:[...n.done,at],todo:null,state:'done'});
   }else await save({ideas:{...ideas,outlines:ideas.sermon?[ideas.sermon]:[]},stamp,state:'done',before:null});
  }catch(e){if(e?.reason!=='deleted')await save({reason:e?.reason||'storage'}).catch(()=>{});throw e;}
  finally{running.delete(id);}
 })());
 return running.get(id);
}
export const GROUPS=[['adds','Worth a look','It fits your standards and brings something more.'],['differs','Doesn’t match your standards','Know it, but don’t teach it as it is.'],['has','You already teach this',''],['outside','Outside One God and New Birth','']];
export const outlineText=list=>(list||[]).flatMap(o=>['',...(o.where?[o.where]:[]),...(o.text?['Text: '+o.text]:[]),...(o.thought?['Thought: '+o.thought]:[]),...o.opening.map(l=>'- '+l),...o.sections.flatMap((s,i)=>['',`${i+1}. ${s.heading.toUpperCase()}`,...s.lines.map(l=>l.kind==='verse'?`   ${l.ref}${l.text?': '+l.text:''}`:l.kind==='story'?`   Story: ${l.text}`:l.kind==='turn'?`   >> ${l.text}`:`   - ${l.text}`)]),'',...o.closing.map(l=>'- '+l),...(o.appeal?['Appeal: '+o.appeal]:[])]);
export function ideasAsText(n){
 const out=[n.title,[n.author||n.ideas.who,n.source!==n.title&&n.source].filter(Boolean).join(' · '),n.link,'',n.ideas.summary,...outlineText(n.ideas.outlines)];
 for(const [fit,name] of GROUPS){const l=n.ideas.points.filter(p=>p.fit===fit);if(!l.length)continue;out.push('',name);
  for(const p of l)out.push('• '+p.point+(p.where?` (${p.where})`:'')+(p.verses.length?` (${p.verses.join('; ')})`:'')+(p.standards.length?` [${p.standards.map(s=>s.id).join(', ')}]`:''),...(p.note?['  '+p.note]:[]),...(p.check?['  Check first: '+p.check]:[]),...(p.close?['  Too close to their words. Say it fresh.']:[]));}
 return out.filter((l,i)=>l||out[i-1]).join('\n');
}
