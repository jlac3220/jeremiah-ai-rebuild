// Standards-driven home for Practice with Jeremiah (prototype).
// Topics and suggested passages come only from the authoritative standards
// registry (og.json, nb.json: domain titles and their Scripture lists). No
// topic or passage is authored here. A family with no registry file (PS, for
// example) simply does not appear. Today's Verse comes from the verified pool:
// the OG.1 lesson's canonical KJV verses, which carry their own text and Ash
// clips, so the home works without the Bible route.
import OG from '../../data/curriculum/og.json' with {type:'json'};
import NB from '../../data/curriculum/nb.json' with {type:'json'};
import {OG1_PRACTICE_ITEMS} from './og1Practice.js';
import {MAX_PASSAGE_VERSES,findBook,passageReference} from './passageSource.js';

export const STANDARD_FAMILIES=Object.freeze([OG,NB].filter(Boolean));
// Domains with a built lesson in this app. Others are offered as Scripture
// memory only, and labelled so a learner is never told a lesson exists.
export const LESSON_DOMAINS=Object.freeze(new Set(['OG.1']));

const ROMAN={III:'3',II:'2',I:'1'};
// "Deut. 6:4", "1 Cor. 8:4–6", "II Cor. 3:17", "Matthew 28:19 — note".
// Returns {book, chapter, from, to, reference} or null.
export function parseStandardReference(raw){
 const m=String(raw||'').split(/\s+—\s+/)[0].trim().match(/^(?:(III|II|I|[123])\s+)?([A-Za-z][A-Za-z ]*?)\.?\s+(\d+):(\d+)(?:\s*[–-]\s*(\d+))?$/);
 if(!m)return null;
 const [,ord,name,ch,v1,v2]=m;
 const book=findBook((ord?(ROMAN[ord]||ord)+' ':'')+name);
 if(!book)return null;
 const chapter=Number(ch),from=Number(v1),to=Number(v2||v1);
 if(chapter<1||chapter>book.chapters||to<from)return null;
 return {book,chapter,from,to,reference:passageReference(book,chapter,from,to)};
}

const keyOf=p=>`${p.book.osis}.${p.chapter}.${p.from}-${p.to}`;
// Verified lesson items (full verses only), by passage key. A standards
// passage that matches one is practiced from the lesson's text and voice.
const VERIFIED=new Map(OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt).map(i=>{const p=parseStandardReference(i.reference);return p?[keyOf(p),i]:null;}).filter(Boolean));
export const verifiedItemFor=p=>p?VERIFIED.get(keyOf(p))||null:null;

// One topic per standards domain, in registry order.
export const STANDARD_TOPICS=Object.freeze(STANDARD_FAMILIES.map(fam=>Object.freeze({
 id:fam.id,title:fam.title,
 topics:Object.freeze((fam.domains||[]).map(d=>{
  const seen=new Set();
  const passages=[];
  for(const s of d.scripture||[]){
   const p=parseStandardReference(s.reference);
   // Practicable: one chapter, short enough for one spoken answer.
   if(!p||p.to-p.from+1>MAX_PASSAGE_VERSES||seen.has(keyOf(p)))continue;
   seen.add(keyOf(p));
   passages.push(Object.freeze({...p,sourceReference:s.reference,verified:verifiedItemFor(p)}));
  }
  return Object.freeze({id:d.id,title:d.title,lesson:LESSON_DOMAINS.has(d.id),passages:Object.freeze(passages)});
 }).filter(t=>t.passages.length)),
})));

// Today's Verse: stable for the local calendar day, from the verified pool.
export const TODAY_POOL=Object.freeze(OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt));
export function dayNumber(date=new Date()){
 return Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000);
}
export function todaysVerse(date=new Date(),pool=TODAY_POOL){
 if(!pool.length)return null;
 return pool[((dayNumber(date)%pool.length)+pool.length)%pool.length];
}
export function topicOfItem(item){
 for(const fam of STANDARD_TOPICS)for(const t of fam.topics)if(t.passages.some(p=>p.verified===item))return {family:fam,topic:t};
 return null;
}
