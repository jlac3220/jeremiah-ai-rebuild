// Practice home (owner, Dec 13 2026: "more just section banners"). Pure
// helpers behind the six banners: Review, Keep learning, Learn a new verse,
// Quick helps, Memory games, My verses. Everything here reads the same
// on-device progress as Practice (spacedRepetition.js); nothing is sent
// anywhere and no Scripture text is ever stored, only ids.
import {dayKey} from '../bible/bibleReading.js';
import {OG1_PRACTICE_ITEMS} from './og1Practice.js';
import {TODAY_POOL} from './standardsPractice.js';
import {PASSAGE_SOURCE_ID,findBook,passageReference,buildPassageItem,loadKjvChapter} from './passageSource.js';

const DAY=86400000;
export const DAYS_KEY='jeremiah.practice.days.v1';
const KNOWN=new Map([...OG1_PRACTICE_ITEMS,...TODAY_POOL].map(i=>[i.id,i]));

// Box 0 = still learning; box 1+ = said cleanly from memory at least once.
export function summarize(progress,now=Date.now()){
 const entries=Object.entries(progress?.items||{}).map(([id,e])=>({id,...e}));
 const learned=entries.filter(e=>e.box>=1);
 return {
  due:learned.filter(e=>e.dueAt<=now).sort((a,b)=>a.dueAt-b.dueAt).map(e=>e.id),
  learning:entries.filter(e=>e.box===0).sort((a,b)=>(b.lastPracticedAt||0)-(a.lastPracticedAt||0)).map(e=>e.id),
  memorized:learned.map(e=>e.id),
  total:entries.length,
 };
}

// "kjv-passage:John.11.35-35" -> {osis, chapter, from, to}
export function parsePassageId(id){
 const m=String(id).match(new RegExp('^'+PASSAGE_SOURCE_ID+':([1-3]?[A-Za-z]+)\\.(\\d+)\\.(\\d+)-(\\d+)$'));
 return m?{osis:m[1],chapter:Number(m[2]),from:Number(m[3]),to:Number(m[4])}:null;
}
export function referenceForId(id){
 if(KNOWN.has(id))return KNOWN.get(id).reference;
 const p=parsePassageId(id),b=p&&findBook(p.osis);
 return b?passageReference(b,p.chapter,p.from,p.to):null;
}

// Practice items for saved ids: lesson and today's verses from the app, chosen
// passages re-read from the KJV source (never from storage). Ids that cannot
// be resolved are left out.
export async function resolveItems(ids,{fetcher}={}){
 const chapters=new Map(),out=[];
 for(const id of ids){
  if(KNOWN.has(id)){out.push(KNOWN.get(id));continue;}
  const p=parsePassageId(id),b=p&&findBook(p.osis);
  if(!b)continue;
  const key=b.osis+'.'+p.chapter;
  if(!chapters.has(key))chapters.set(key,await loadKjvChapter(b,p.chapter,fetcher?{fetcher}:{}));
  const ch=chapters.get(key);
  if(ch.error)continue;
  const built=buildPassageItem({book:b,chapter:p.chapter,from:p.from,to:p.to,verses:ch.verses});
  if(built.item&&built.item.id===id)out.push(built.item);
 }
 return out;
}

// My verses: one row per saved verse, with a plain status.
export function verseRows(progress,now=Date.now()){
 return Object.entries(progress?.items||{}).map(([id,e])=>{
  const reference=referenceForId(id);
  if(!reference)return null;
  let status,kind;
  if(e.box===0){status='Learning';kind='learning';}
  else if(e.dueAt<=now){status='Due today';kind='due';}
  else{const days=Math.max(1,Math.ceil((e.dueAt-now)/DAY));status=`Memorized · review in ${days} day${days===1?'':'s'}`;kind='memorized';}
  return {id,reference,status,kind};
 }).filter(Boolean).sort((a,b)=>({due:0,learning:1,memorized:2}[a.kind]-{due:0,learning:1,memorized:2}[b.kind])||a.reference.localeCompare(b.reference));
}

// Streak: days in a row with any practice, ending today or yesterday.
// The learner's own calendar day, like the Bible tracker. It was the UTC day,
// which put an evening's practice in the US on the next day (Dec 22 2026).
const dayOf=t=>dayKey(t);
export function recordPracticeDay(storage,now=Date.now()){
 try{
  const days=new Set(JSON.parse(storage?.getItem(DAYS_KEY)||'[]'));
  days.add(dayOf(now));
  storage?.setItem(DAYS_KEY,JSON.stringify([...days].sort().slice(-60)));
 }catch{/* optional */}
}
export function practiceStreak(storage,now=Date.now()){
 let days;try{days=new Set(JSON.parse(storage?.getItem(DAYS_KEY)||'[]'));}catch{return 0;}
 let t=now;if(!days.has(dayOf(t)))t-=DAY;
 let n=0;while(days.has(dayOf(t))){n++;t-=DAY;}
 return n;
}
