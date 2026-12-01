// What Practice with Jeremiah suggests, taken from the standards themselves.
// Topics are the domains of the authoritative OG and NB standards files, with
// their titles and Scripture associations exactly as the source data gives
// them. Nothing here invents a topic, a reference or a verse text: suggested
// passages are only references; their words are loaded from the KJV source
// (or, for OG.1, taken from the lesson's verified KJV text).
// PS standards are not in the app's data yet, so no PS topic is offered.
import og from '../../data/curriculum/og.json' with {type:'json'};
import nb from '../../data/curriculum/nb.json' with {type:'json'};
import {OG1_PRACTICE_ITEMS} from './og1Practice.js';
import {PASSAGE_LIMITS,parsePassageReference} from './passagePractice.js';

// Domains with an authored lesson in the app. Only these may say "lesson".
export const LESSON_DOMAINS=Object.freeze(new Set(['OG.1']));

export function topicsFromStudy(study,{maxVerses=PASSAGE_LIMITS.maxVerses}={}){
 return (study?.domains||[]).map(domain=>{
  const seen=new Set();
  const passages=[];
  for(const s of domain.scripture||[]){
   const p=parsePassageReference(s.reference);
   if(!p||p.to-p.from+1>maxVerses||seen.has(p.reference))continue;
   seen.add(p.reference);
   passages.push(Object.freeze({...p,sourceReference:s.reference,why:String(s.function||'')}));
  }
  return Object.freeze({id:domain.id,title:domain.title,study:study.title,lesson:LESSON_DOMAINS.has(domain.id),passages:Object.freeze(passages)});
 }).filter(t=>t.passages.length);
}

export const PRACTICE_STUDIES=Object.freeze([og,nb].map(study=>Object.freeze({id:study.id,title:study.title,topics:topicsFromStudy(study)})));

// Verified, standards-linked pool for Today's Verse: whole OG.1 lesson verses
// (canonical KJV, with Ash clips) whose reference the OG.1 standard lists.
const OG1_REFS=new Set((og.domains.find(d=>d.id==='OG.1')?.scripture||[]).map(s=>parsePassageReference(s.reference)?.reference).filter(Boolean));
export const TODAYS_VERSE_POOL=Object.freeze(OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt&&OG1_REFS.has(parsePassageReference(i.reference)?.reference)));

// Stable for the learner's calendar day; no server or schedule needed.
export function todaysVerse(pool=TODAYS_VERSE_POOL,date=new Date()){
 if(!pool.length)return null;
 const day=Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000);
 return pool[((day%pool.length)+pool.length)%pool.length];
}

// The lesson's verified item for a reference, when it has the whole passage.
export function lessonItemFor(reference){
 return OG1_PRACTICE_ITEMS.find(i=>!i.excerpt&&parsePassageReference(i.reference)?.reference===reference)||null;
}
