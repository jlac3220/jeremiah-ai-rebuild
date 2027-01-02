// A link -> its words -> ideas. Saved on this device after every step, so a long
// episode picks up where it stopped.
import {getNote,putNote,putPiece} from '../notes/notesStore.js';
import {lastThatFits,MAX_PDF,pdfPages} from './pdfPages.js';
const ENDPOINT='/api/jeremiah/live-voice?action=extract-';
export async function ask(action,body){
 let r;
 try{r=await fetch(ENDPOINT+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
 catch{throw Object.assign(new Error('offline'),{reason:'offline'});}
 const j=await r.json().catch(()=>({}));
 if(!r.ok||!j.ok)throw Object.assign(new Error('failed'),{reason:j.reason||String(r.status)});
 return j;
}
export const PROBLEMS={
 'owner-only':'Confirm it’s you first.',offline:'No internet right now. Try again when you’re connected.',
 link:'That doesn’t look like a web link. Copy the whole link and paste it again.',
 youtube:'I can’t open YouTube links. If the same teaching is a podcast or on a web page, use that link.',
 spotify:'I couldn’t match that Spotify show. Try the show’s link from Apple Podcasts, or its own website.',
 'no-audio':'I couldn’t find an episode there. Try the link to the show, or to one episode.',
 'audio-kind':'I can’t open that kind of sound file. Try the same episode from another podcast site.',
 'too-long':'That recording is too long to open.','pdf-big':'That PDF is too big. Try one under 60 MB.','pdf-locked':'That PDF has a password on it, so I can’t read it.','pdf-bad':'I couldn’t read that PDF. Try downloading it, then choose it from your phone.',
 'pdf-scan':'The PDF is saved, but its pages are pictures, so I can’t read the words. Send it to Claude, or add it under Books with Scan Text.',
 blocked:'That site won’t let the app open it. It may need a sign-in.',gone:'That page isn’t there any more. Check the link.',
 'not-words':'I couldn’t find enough to read on that page.','too-short':'There weren’t enough words there to work with.',
 slow:'That site took too long to answer. Try again.',unreachable:'I couldn’t open that link. Check it and try again.',
 budget:'Today’s limit for Jeremiah is used up. Your place is saved. Try again tomorrow.',
};
export const problem=r=>PROBLEMS[r]||`That didn’t finish${r?` (${r})`:''}. Your place is saved. Try again.`;
export const newItem=(found,link)=>({id:'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),folder:'Links',kind:found.kind,link,title:found.title,source:found.source||'',audio:found.audio||'',ms:(found.seconds||0)*1000,createdAt:Date.now(),texts:found.kind==='page'?[found.text]:[],parts:found.kind==='page'?1:0,state:'saved',reason:''});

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
export async function savePdf(data,{name,link='',source=''}){
 const {pages,title,author}=await pdfPages(data);
 const id='x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),readable=pages.join('').length>=300,to=readable?lastThatFits(pages,1):0;
 const n={id,folder:'Links',kind:'pdf',shelf:'pdf',link,title:title||name,source,author,file:`${(name||title||'document').replace(/[^\p{L}\p{N} ._-]+/gu,' ').trim()||'document'}.pdf`,audio:'',ms:0,createdAt:Date.now(),pages,todo:readable?{from:1,to}:null,done:[],texts:[],parts:1,state:'saved',reason:readable?'':'pdf-scan'};
 await putPiece({noteId:id,index:0,data,type:'application/pdf'});await putNote(n);
 return {...n,whole:readable&&to===pages.length};
}
// The link as he would recognise it, so one already saved opens instead of costing again.
export const sameLink=(a,b)=>{const k=x=>{try{const u=new URL(x);for(const p of [...u.searchParams.keys()])if(/^(utm_|si$|fbclid|gclid)/.test(p))u.searchParams.delete(p);return u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'')+u.search;}catch{return x;}};return Boolean(a&&b)&&k(a)===k(b);};
export function findIn(list,words){
 const w=words.toLowerCase().split(/\s+/).filter(Boolean);
 return list.filter(n=>{const t=[n.title,n.source,n.author,n.link,n.ideas?.who,n.ideas?.summary,...(n.ideas?.points||[]).flatMap(p=>[p.point,p.note,...p.verses,...p.standards.flatMap(s=>[s.id,s.title])])].filter(Boolean).join(' ').toLowerCase();return w.every(x=>t.includes(x));});
}

// From a book there is no link: he types, pastes or scans the words himself.
export const newBook=({book,author,part,words})=>({id:'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),folder:'Links',kind:'book',shelf:'book',link:'',title:part||book,source:book,author,audio:'',ms:0,createdAt:Date.now(),texts:[words.slice(0,120_000)],parts:1,state:'saved',reason:''});
// The folders. Each saved item sits in one, and he can move it.
export const SHELVES=[['podcast','Podcasts'],['website','Websites'],['pdf','PDFs'],['book','Books'],['other','Other']];
export const shelfOf=n=>SHELVES.some(([id])=>id===n.shelf)?n.shelf:n.kind==='audio'?'podcast':['book','pdf'].includes(n.kind)?n.kind:'website';
// One folder's items, kept together by show, site or book.
export function bySource(list,shelf){
 const groups=new Map();
 for(const n of list.filter(x=>shelfOf(x)===shelf)){const k=n.source||'';groups.set(k,[...(groups.get(k)||[]),n]);}
 return [...groups].sort((a,b)=>a[0].localeCompare(b[0]));
}
export async function moveItem(id,shelf){const n=await getNote(id);if(n)await putNote({...n,shelf});}

const running=new Map();
export const isRunning=id=>running.has(id);
// Each finished part is saved, so the page reads progress from the saved item.
export function runItem(id){
 if(!running.has(id))running.set(id,(async()=>{
  const save=async patch=>{const now=await getNote(id);if(!now)throw Object.assign(new Error('deleted'),{reason:'deleted'});const next={...now,...patch};await putNote(next);return next;};
  try{
   let n=await save({reason:''});
   const words=async part=>{const r=await ask('words',{audio:n.audio,part});const now=await getNote(id);if(!now)throw Object.assign(new Error('deleted'),{reason:'deleted'});
    const texts=[...now.texts];for(let i=texts.length;i<r.parts;i++)texts[i]=null;texts[part]=r.text;n={...now,texts,parts:r.parts};await putNote(n);};
   if(n.kind==='audio'){
     if(!n.parts)await words(0);
    for(let i=0;i<n.parts;i++)if(typeof n.texts[i]!=='string')await words(i);
   }
   const at=n.kind==='pdf'&&n.todo;if(n.kind==='pdf'&&!at)return;
   const {ideas}=await ask('ideas',{title:[n.title,n.kind==='book'&&n.source!==n.title?n.source:'',n.author].filter(Boolean).join(', '),words:at?n.pages.slice(at.from-1,at.to).join('\n'):n.texts.join('\n')});
   if(at){
    // Each run of pages adds to what the earlier pages gave.
    const label=`pages ${at.from}–${at.to}`,long=n.pages.length>at.to-at.from+1,old=n.ideas;
    const points=[...(old?.points||[]),...ideas.points.map(p=>long?{...p,where:label}:p)];
    await save({ideas:{who:old?.who||ideas.who,summary:old?`${old.summary}\n\n${ideas.summary}`:ideas.summary,points},done:[...n.done,at],todo:null,state:'done'});
   }else await save({ideas,state:'done'});
  }catch(e){if(e?.reason!=='deleted')await save({reason:e?.reason||'storage'}).catch(()=>{});throw e;}
  finally{running.delete(id);}
 })());
 return running.get(id);
}
export const GROUPS=[['adds','Worth a look','It fits your standards and brings something more.'],['differs','Doesn’t match your standards','Know it, but don’t teach it as it is.'],['has','You already teach this',''],['outside','Outside One God and New Birth','']];
export function ideasAsText(n){
 const out=[n.title,[n.author||n.ideas.who,n.source!==n.title&&n.source].filter(Boolean).join(' · '),n.link,'',n.ideas.summary];
 for(const [fit,name] of GROUPS){const l=n.ideas.points.filter(p=>p.fit===fit);if(!l.length)continue;out.push('',name);
  for(const p of l)out.push('• '+p.point+(p.where?` (${p.where})`:'')+(p.verses.length?` (${p.verses.join('; ')})`:'')+(p.standards.length?` [${p.standards.map(s=>s.id).join(', ')}]`:''),...(p.note?['  '+p.note]:[]),...(p.check?['  Check first: '+p.check]:[]),...(p.close?['  Too close to their words. Say it fresh.']:[]));}
 return out.filter((l,i)=>l||out[i-1]).join('\n');
}
