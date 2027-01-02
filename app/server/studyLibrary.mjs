// His study library in Supabase (owner, Jan 2 2027: "an enormous database of recordings,
// writings, studies, books… with quick search of standard references by author, church,
// preacher"). One function opens it, and only with a key made here and kept on the server:
// nobody types it, and the public key in the app can't read a line.
import {randomBytes} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {ACCOUNTS_KEY,ACCOUNTS_ORIGIN} from '../src/account/project.js';
import {writeReferences} from '../src/core/bible/spokenReference.js';
import {pieces} from '../src/features/extract/pieces.js';
import {parseReferences} from '../prototypes/jeremiah-live/safety/scripture.mjs';
import {talkCorpus} from './liveTalkHandler.mjs';
const bad=(reason,status=422)=>Object.assign(new Error(reason),{reason,status});
const KEY='{jeremiah-extract-v1}:study-library-key';
export async function opener({evalFn,fetcher=fetch}){
 const key=await evalFn("redis.call('SET',KEYS[1],ARGV[1],'NX') return redis.call('GET',KEYS[1])",[KEY],[randomBytes(36).toString('base64url')]);
 return async(op,p={})=>{
  let r,d;
  try{r=await fetcher(ACCOUNTS_ORIGIN+'/rest/v1/rpc/library_api',{method:'POST',headers:{apikey:ACCOUNTS_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_key:key,p_op:op,p}),signal:AbortSignal.timeout(30_000)});d=await r.json();}
  catch{throw bad('library-off',503);}
  if(!r.ok||!d||d.error)throw bad(d?.error==='gone'?'gone':'library-off',d?.error==='gone'?404:503);
  return d;
 };
}
const one=(s,n)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n);
const TITLE=/^(?:(?:guest|senior|lead|student|youth|associate|assistant|visiting|evangelist|missionary|minister|elder|apostle|bishop|prophet|pastors?|dr|rev|reverend|bro|brother|sis|sister|speaker|speakers|by|with)\.?\s+)+/i;
const HONOR=/\b(?:pastors?|bishop|dr|rev|reverend|bro|brother|sis|sister|evangelist|elder|apostle|minister|missionary)\b\.?\s/i;
const NOT_NAME=/\b(service|church|worship|live|stream|online|sunday|monday|tuesday|wednesday|thursday|friday|saturday|morning|evening|night|bible|study|episode|season|part|ep|am|pm|youth|training|ministry|ministries|panel|testimony|testimonies|worship|praise|music|trailer|promo|highlights|prayer|devotion|conference|revival|camp|choir|series|lesson|the|of|and the|in|to|is|a)\b/i;
export const cleanName=s=>one(s,160).replace(/^["'“]|["'”]$/g,'').replace(TITLE,'').replace(/\s*[,|“"].*$/,'').trim();
// "The God Connection | Senior Pastor Kenneth Carpenter" -> Kenneth Carpenter
export function preacherIn(title,place=''){
 const same=s=>s.toLowerCase().replace(/[^a-z]/g,''),home=same(place);
 const name=read(title);return home&&(home.includes(same(name))||same(name).includes(home))?'':name;
}
function read(title){
 const parts=one(title,300).replace(/\s*\d{1,2}[./]\d{1,2}[./]\d{2,4}/g,'').split(/\s*[|–—•]\s*|\s+-\s+|\s*[()[\]]\s*/).filter(Boolean);
 for(const whole of parts)if(HONOR.test(whole+' ')){const p=whole.slice(whole.search(HONOR)),n=cleanName(TITLE.test(whole)?whole:p);if(/^[A-Z][\w.'’-]+(?: (?:and|&) | )?[A-Z]?/.test(n)&&n.split(' ').length<=7&&!/\d/.test(n))return n;}
 for(const p of parts.slice(1).reverse().map(x=>x.replace(/,.*$/,'')))if(!NOT_NAME.test(p)&&!/\d/.test(p)&&/^(?:[A-Z][a-z.'’]+(?:[A-Z][a-z]+)?|[A-Z]{2}|[A-Z]\.?)(?: (?:[A-Z][a-z.'’]+(?:[A-Z][a-z]+)?|[A-Z]{2}|[A-Z]\.?|&|and)){1,5}$/.test(p))return cleanName(p);
 return '';
}
const KINDS=['sermon','podcast','website','pdf','book','other'];
const day=ms=>Number(ms)>0?new Date(Number(ms)).toISOString().slice(0,10):null;
export const refsIn=text=>parseReferences(writeReferences(String(text||'')).replace(/,? and (?=(?:[123]|I{1,3}|First|Second|Third) ?[A-Z])/g,'; ')).filter(r=>r.valid!==false).map(r=>({book:r.book,chapter:r.chapter,from:r.from??null,to:r.to??r.from??null}));
const keyOf=(entry,audio,link,id)=>audio?.startsWith('youtube:')?audio:entry||audio||link||'device:'+id;
// One saved scan from his device -> what the library keeps.
export function rowsFor(n){
 const texts=(n.kind==='pdf'?n.pages:n.texts)||[],author=n.kind==='pdf'||n.kind==='book'?one(n.author,160).replace(TITLE,''):'',place=one(n.source,160)===author?'':one(n.source,160);
 const person=author||preacherIn(n.title,n.source)||cleanName(n.who||'')||(/\b(hosts?|speakers?|unnamed|not named|author|church|podcast)\b/i.test(n.ideas?.who||'')?'':cleanName(n.ideas?.who||''));
 const kind=KINDS.includes(n.shelf)?n.shelf:n.kind==='audio'?'podcast':n.kind==='page'?'website':n.kind==='pdf'||n.kind==='book'?n.kind:'other';
 const link=n.audio?.startsWith('youtube:')?'https://www.youtube.com/watch?v='+n.audio.slice(8):one(n.link,2000);
 const words=texts.reduce((t,x)=>t+(String(x||'').match(/\S+/g)||[]).length,0);
 const notes=[...(n.ideas?.outlines||[]).flatMap(o=>(o.sections||[]).map(s=>({sort:'outline',subject:one(s.heading,120),body:s.lines.map(l=>l.ref?`${l.ref}: ${l.text}`:l.text).join('\n').slice(0,4000),verses:s.lines.map(l=>l.ref).filter(Boolean)}))),
  ...(n.ideas?.points||[]).map(p=>({sort:'point',body:one(p.point,900),fit:p.fit,remark:one(p.note,500),verify:one(p.check,500),too_close:Boolean(p.close),standards:(p.standards||[]).map(s=>s.id),verses:p.verses||[]})),
  ...(n.ideas?.notes||[]).map(t=>({sort:'note',subject:one(t.subject,120),body:one(t.what,900),verses:t.verses||[]}))].filter(x=>x.body).map((x,i)=>({...x,n:i}));
 const passages=[],refs=[];
 texts.forEach((t,page)=>{for(const body of pieces(String(t||'').replace(/\u0000/g,''))){const k=passages.length;passages.push({n:k,page:n.kind==='pdf'?page+1:null,body});for(const r of refsIn(body))refs.push({...r,n:k});}});
 return {item:{key:one(keyOf(n.entry,n.audio,n.link,n.id),2000),device_id:n.id,kind,title:one(n.title,300),person,place,link,audio:one(n.audio,2000),said_on:day(n.date),seconds:Math.round((n.ms||0)/1000),words,summary:one(n.ideas?.summary,1500),state:n.ideas?'noted':'text'},
  notes,noteRefs:notes.flatMap(x=>refsIn(x.verses.join('; '))),passages,refs};
}
export async function keepScan(data,db){
 const raw=Buffer.from(data.slice(1),'base64');let n;
 try{n=JSON.parse((data[0]==='z'?gunzipSync(raw,{maxOutputLength:30_000_000}):raw).toString());}catch{throw bad('body');}
 const r=rowsFor(n),{id}=await db('save',{item:r.item,notes:r.notes,refs:r.noteRefs});
 for(let i=0;i<r.passages.length;i+=250){const rows=r.passages.slice(i,i+250),last=rows.at(-1).n;await db('words',{id,rows,refs:r.refs.filter(x=>x.n>=rows[0].n&&x.n<=last)});}
 return id;
}
// Every sermon on his churches' lists, before anyone has listened: title, preacher, date, link.
export const catalogRows=(rows,{place,kind})=>rows.slice(0,600).map(e=>{const audio=one(e.audio,2000),link=audio.startsWith('youtube:')?'https://www.youtube.com/watch?v='+audio.slice(8):one(e.link,2000);return {key:one(keyOf(audio||e.link,audio,e.link,''),2000),kind:kind==='podcast'?'podcast':'sermon',title:one(e.title,300),person:preacherIn(e.title,place),place:one(place,160),link,audio,said_on:day(e.date),seconds:Math.round(Number(e.seconds)||0)};}).filter(r=>r.title&&(r.audio||r.link));
const COMMON=new Set('the a an and or of in on to for by with from is are was be that this it as at about what who does do did how why'.split(' '));
const SAME=[['baptism','baptize'],['holy ghost','holy spirit'],['godhead','god head'],['savior','saviour'],['shema','hear o israel'],['reborn','born again','new birth']];
// "OG.1.2 Bernard", "Acts 2:38 FAC", "\"born again\" nicodemus": one box for all of it.
export function readQuery(q,corpus=talkCorpus()){
 let rest=one(q,300);const standards=new Set(),all=corpus.audiences.adult.map(id=>id.replace(/\.18$/,''));
 rest=rest.replace(/\b(OG|NB)[. ]?(\d+)(?:\.(\d+))?\b/gi,(m,s,a,b)=>{const id=`${s.toUpperCase()}.${a}${b?'.'+b:''}`;for(const x of all)if(x===id||!b&&x.startsWith(id+'.'))standards.add(x);return standards.size?' ':m;});
 let ref=null;const said=writeReferences(rest),found=parseReferences(said).find(r=>r.valid!==false);
 if(found){ref={book:found.book,chapter:found.chapter,from:found.from??null,to:found.to??found.from??null};rest=said.replace(found.raw,' ').replace(/\b(?:[1-3] )?[A-Z][a-z]+\.? \d+(?::\d+(?:[-–]\d+)?)?/,m=>parseReferences(m).length?' ':m);}
 const words=[];rest=rest.toLowerCase().replace(/[“”]/g,'"').replace(/"([^"]+)"/g,(_,p)=>{words.push(p.trim());return ' ';});
 for(const g of SAME)for(const w of g)if(w.includes(' ')&&rest.includes(w)){words.push(g.join('|'));rest=rest.replace(w,' ');}
 for(const w of rest.match(/[a-z0-9'’]+/g)||[])if(!COMMON.has(w)&&w.length>1){const g=SAME.find(x=>x.includes(w)||x.some(y=>!y.includes(' ')&&w.replace(/(d|s|r|ing)$/,'')===y));words.push(g?g.join('|'):w);}
 const std_refs=[...standards].flatMap(id=>{const s=corpus.get(id,'adult')||corpus.get(id+'.18','adult'),own=(s?.textReferences||[]).filter(r=>r.from);return (own.length?own:(s?.references||[]).filter(r=>r.from)).map(r=>({book:r.book,chapter:r.chapter,from:r.from,to:r.to??r.from}));});
 return {words:[...new Set(words)].slice(0,8),...(ref&&{ref}),...(standards.size&&{standards:[...standards]}),std_refs};
}
export async function studyLibrary(op,b,{evalFn,fetcher}){
 const db=await opener({evalFn,fetcher});
 if(op==='find'){const q=readQuery(b?.q);return {...await db('find',{...q,kind:one(b?.kind,20),person:one(b?.person,160),place:one(b?.place,160),state:one(b?.state,10),offset:Number(b?.offset)||0,limit:30}),read:{standards:q.standards?.slice(0,12)||[],ref:q.ref||null,words:q.words}};}
 if(op==='stats')return db('stats');
 if(op==='unnamed')return db('unnamed',{place:one(b?.place,160)});
 if(op==='item')return {item:await db('item',{id:Number(b?.id)||0})};
 if(op==='inside')return db('inside',{id:Number(b?.id)||0,q:one(b?.q,200)});
 if(op==='edit')return db('edit',{id:Number(b?.id)||0,person:one(b?.person,160),place:one(b?.place,160)});
 if(op==='catalog'){const rows=catalogRows(Array.isArray(b?.rows)?b.rows:[],b||{});if(rows.length)await db('catalog',{rows});return {kept:rows.length};}
 throw bad('body',400);
}
