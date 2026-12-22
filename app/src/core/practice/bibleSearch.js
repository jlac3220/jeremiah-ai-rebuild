// Keyword search across the whole KJV (owner, Dec 14 2026: "Keyword for all"
// … "put in Standard / Topic / None category for results").
//
// The words are found in the app's own bundled KJV (public/bible, the chunked
// data added for the Bible reader). A search only finds the reference: when a
// verse is opened for practice its text is loaded the usual way
// (loadKjvChapter), exactly as "Any verse" does, so nothing new is taught.
//
// Each result is put in one group:
//   standard – a verse the standards list (OG / NB), not in a topic
//   topic    – a standards verse that is also in a Practice topic
//   none     – anywhere else in the Bible
import {BOOKS,MAX_PASSAGE_VERSES,passageReference} from './passageSource.js';
import {STANDARD_FAMILIES,parseStandardReference,verifiedItemFor} from './standardsPractice.js';
import {THEME_INDEX,searchPassages} from './standardsThemes.js';

const clean=s=>String(s||'').replace(/[’']/g,'');
const escapeRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
export const queryWords=q=>clean(q).toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>=2);

// ---------- the whole-Bible text (loaded once, on first search) ----------
let biblePromise=null;
export function loadBibleText({fetcher=globalThis.fetch?.bind(globalThis),base='/bible/'}={}){
 if(biblePromise)return biblePromise;
 biblePromise=(async()=>{
  if(typeof fetcher!=='function')throw new Error('network');
  const get=async name=>{const r=await fetcher(base+name);if(!r.ok)throw new Error('source');return r.json();};
  const manifest=await get('manifest.json');
  const chunks=await Promise.all(manifest.chunks.map(get));
  const books=chunks.flat();
  if(books.length!==BOOKS.length)throw new Error('source');
  return books.map((b,i)=>({book:BOOKS[i],chapters:b.chapters}));
 })();
 biblePromise.catch(()=>{biblePromise=null;});
 return biblePromise;
}

export function searchBibleText(bible,query,{limit=400}={}){
 const words=queryWords(query);
 if(!words.length)return {hits:[],total:0};
 const res=words.map(w=>new RegExp(`\\b${escapeRe(w)}`,'i'));
 const hits=[];let total=0;
 for(const {book,chapters} of bible)chapters.forEach((verses,ci)=>verses.forEach((text,vi)=>{
  const t=clean(text);
  if(!res.every(r=>r.test(t)))return;
  total++;
  if(hits.length<limit)hits.push({book,chapter:ci+1,verse:vi+1,text});
 }));
 return {hits,total};
}

// ---------- which standards list which verses ----------
let coverage=null;
function standardsCoverage(){
 if(coverage)return coverage;
 const topicsByKey=new Map();
 for(const t of THEME_INDEX)for(const p of t.passages){
  const k=`${p.book.osis}.${p.chapter}.${p.from}-${p.to}`;
  if(!topicsByKey.has(k))topicsByKey.set(k,[]);
  topicsByKey.get(k).push(t.label);
 }
 const list=[];
 for(const fam of STANDARD_FAMILIES)for(const d of fam.domains||[])for(const s of d.scripture||[]){
  const p=parseStandardReference(s.reference);
  if(!p)continue;
  const k=`${p.book.osis}.${p.chapter}.${p.from}-${p.to}`;
  let e=list.find(x=>x.key===k);
  if(!e){e={key:k,...p,excerpt:s.excerpt||'',standards:[],topics:topicsByKey.get(k)||[]};list.push(e);}
  if(!e.standards.includes(d.id))e.standards.push(d.id);
 }
 coverage=list;
 return list;
}

// Every standard that lists these verses, alone or inside a longer passage.
// The search itself matches one standard's excerpt at a time, so its own list
// can leave some out.
function standardsFor(p,found=[]){
 const all=standardsCoverage().filter(c=>c.book.osis===p.book.osis&&c.chapter===p.chapter&&c.from<=p.from&&p.to<=c.to).flatMap(c=>c.standards);
 return [...new Set([...found,...all])].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
}
const groupOf=r=>r.topics.length?'topic':r.standards.length?'standard':'none';

// Standards results now; whole-Bible results merged in when the text is loaded.
export function groupedSearch(query,bibleResult=null){
 const words=queryWords(query);
 const out={standard:[],topic:[],none:[],noneTotal:0,words};
 if(!words.length)return out;
 const cov=standardsCoverage();
 const seen=new Map();
 const add=r=>{if(seen.has(r.key))return;seen.set(r.key,r);out[groupOf(r)].push(r);};
 for(const p of searchPassages(query,{limit:200})){
  const k=`${p.book.osis}.${p.chapter}.${p.from}-${p.to}`;
  const c=cov.find(x=>x.key===k);
  add({key:k,book:p.book,chapter:p.chapter,from:p.from,to:p.to,reference:p.reference,excerpt:p.excerpt,
   standards:standardsFor(p,p.standards),topics:c?.topics||[],inVerse:p.inVerse,verified:p.verified});
 }
 if(bibleResult){
  for(const h of bibleResult.hits){
   const covering=cov.filter(c=>c.book.osis===h.book.osis&&c.chapter===h.chapter&&c.from<=h.verse&&h.verse<=c.to);
   const short=covering.find(c=>c.to-c.from+1<=MAX_PASSAGE_VERSES);
   if(short){
    if(!seen.has(short.key))add({...short,standards:standardsFor(short,short.standards),verified:verifiedItemFor(short),inVerse:true});
    continue;
   }
   const k=`${h.book.osis}.${h.chapter}.${h.verse}-${h.verse}`;
   if(seen.has(k))continue;
   const standards=[...new Set(covering.flatMap(c=>c.standards))];
   const topics=[...new Set(covering.flatMap(c=>c.topics))];
   const item={key:k,book:h.book,chapter:h.chapter,from:h.verse,to:h.verse,reference:passageReference(h.book,h.chapter,h.verse,h.verse),
    excerpt:h.text,standards,topics,inVerse:true,verified:verifiedItemFor({book:h.book,chapter:h.chapter,from:h.verse,to:h.verse})};
   add(item);
  }
  // Verses beyond the loaded hit limit are counted, not listed.
  out.noneTotal=out.none.length+Math.max(0,bibleResult.total-bibleResult.hits.length);
 }
 return out;
}
