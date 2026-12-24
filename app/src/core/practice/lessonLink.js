// The lesson and Practice, tied together (owner, Dec 24 2026: "it should tie to Practice").
// A finished chapter puts its verse in Practice; a verse learned in Practice is known in
// the lesson; and a verse said from memory in the lesson counts as learned in Practice.
import {isDone,restingAfter,stopFor,CHAPTERS} from '../classroom/spokenLesson.js';
import {KEEP,sameWords} from '../classroom/chapterStudy.js';
import {learnedEntries,loadLedger,recordEvidence,saveLedger} from './masteryEvidence.js';
import {TODAY_POOL} from './standardsPractice.js';

export const chaptersDone=state=>isDone(state)?CHAPTERS.length-1:restingAfter(state)||Math.max(0,stopFor(state).chapter-1);
// Newest chapter first.
export const lessonVerses=state=>KEEP.slice(0,chaptersDone(state)).reverse();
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
