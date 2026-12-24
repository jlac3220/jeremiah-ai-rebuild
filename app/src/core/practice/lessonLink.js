// The lesson and Practice, tied together (owner, Dec 24 2026: "it should tie to Practice").
// A finished chapter puts its verse in Practice; a verse learned in Practice is known in
// the lesson; and a verse said from memory in the lesson counts as learned in Practice.
import {isDone,restingAfter,stopFor,CHAPTERS} from '../classroom/spokenLesson.js';
import {KEEP,chapterStudy,sameWords} from '../classroom/chapterStudy.js';
import {learnedEntries,loadLedger,recordEvidence,saveLedger} from './masteryEvidence.js';
import {TODAY_POOL} from './standardsPractice.js';

export const chaptersDone=state=>isDone(state)?CHAPTERS.length-1:restingAfter(state)||Math.max(0,stopFor(state).chapter-1);
// Starting the lesson over keeps last time's study until this time has some of its own.
export const studied=state=>{const before=state.experience?.earlierLesson;return !chaptersDone(state)&&before?.currentMoveId&&chaptersDone(before)?before:state;};
// Newest chapter first.
export const lessonVerses=state=>KEEP.slice(0,chaptersDone(studied(state))).reverse();
// Verses to get into memory from the lesson: each finished chapter's own, then the verse
// behind a question they missed (owner, Dec 24 2026: "practice from the lesson mistakes",
// "Practice should be a place to get really good at scripture recall"). Known ones drop off.
const short=r=>{const m=/:(\d+)(?:-(\d+))?$/.exec(r);return Boolean(m)&&(!m[2]||m[2]-m[1]<2);};
export function lessonRecall(state,storage){
 const s=studied(state),known=knownVerses(storage),out=new Map();
 for(let n=chaptersDone(s);n>0;n--){
  const c=chapterStudy(s,n,{knows:known});
  if(!c.keep.known)out.set(c.keep.reference,`Chapter ${n}: ${c.title}`);
  for(const q of [...c.again,...c.helped]){const v=q.verses.find(r=>short(r)&&!known(r)&&!KEEP.includes(r));if(v&&!out.has(v))out.set(v,`Helps with “${q.title}”`);}
 }
 return [...out].map(([reference,why])=>({reference,why}));
}
export function missedQuestions(state){
 const s=studied(state);let n=0;
 for(let c=chaptersDone(s);c>0;c--){const x=chapterStudy(s,c);n+=[...x.again,...x.helped].filter(q=>!/^Say /.test(q.ask)).length;}
 return n;
}
// The one line for a row or a card: the verse, then the one thing to go over. Empty when
// there is nothing left to do.
export function studyLine(state,storage){
 const s=studied(state),n=chaptersDone(s);if(!n)return '';
 const c=chapterStudy(s,n,{knows:knownVerses(storage)}),over=[...c.again,...c.helped].filter(q=>!/^Say /.test(q.ask))[0];
 return [!c.keep.known&&`Learn ${c.keep.reference}`,over&&`Go over “${over.title}”`].filter(Boolean).join('. ');
}
export function knownVerses(storage){
 let known=new Set();try{known=new Set(learnedEntries(loadLedger(storage)).filter(e=>!e.item?.excerpt).map(e=>e.item?.reference));}catch{/* nothing saved */}
 return reference=>known.has(reference);
}
// Word for word, with no help, the same rule Practice uses. Part of a verse does not count.
export function creditRecitation(storage,move,decision,{helped=false}={}){
 const i=move?.interaction;if(i?.type!=='scripture_recall'||decision?.verdict!=='strong'||decision.supportedPass||helped)return false;
 const item=TODAY_POOL.find(x=>x.reference===i.reference&&sameWords(x.kjvText,i.expectedText));if(!item)return false;
 try{saveLedger(storage,recordEvidence(loadLedger(storage),item,{result:'exact',hints:0,studied:false}));return true;}catch{return false;}
}
