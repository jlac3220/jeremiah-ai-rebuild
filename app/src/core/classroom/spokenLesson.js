// Lesson one, out loud (owner, Dec 24 2026: "an entirely voice driven lesson").
// The lesson itself is not rewritten here. Each part points at the authored teaching
// and Scripture in OG_1_LESSON.js, so the read lesson and the spoken one are always the
// same lesson. Jeremiah says it his own way (server/lessonAloud.mjs).
import LESSON from './content/OG_1_LESSON.js';

const part=(chapter,move,paragraphs,scripture)=>({chapter,move,paragraphs,scripture});
const PLAN=[
 part(0,'learn',[0,1],['Deuteronomy 6:4']),
 part(1,'shema-show',[0],['Deuteronomy 6:4','Deuteronomy 6:5']),
 part(1,'shema-show',[1],['Deuteronomy 6:4']),
 part(1,'shema-show',[2],['Mark 12:29']),
 part(2,'isaiah-show',[0],['Isaiah 43:10','Isaiah 44:6']),
 part(2,'isaiah-show',[1],['Isaiah 44:8','Isaiah 45:22']),
 part(3,'continuity-show',[0],['1 Corinthians 8:4-6']),
 part(3,'continuity-show',[1,2],['Ephesians 4:5-6','1 Timothy 2:5']),
 part(4,'distinction-show',[0],['John 1:1']),
 part(4,'distinction-show',[1],['1 Timothy 2:5']),
 part(4,'distinction-show',[2],['Luke 22:42']),
 part(5,'devotion-show',[0],['Deuteronomy 6:5']),
 part(5,'devotion-show',[1,2],['James 2:19']),
];
const moves=new Map(LESSON.instructionalMoves.map(m=>[m.id,m]));
const verses=new Map(LESSON.instructionalMoves.flatMap(m=>m.scripture||[]).map(s=>[s.reference,s.text]));
export const CHAPTERS=Object.freeze(['Before we start',...LESSON.lessonChapters.map(c=>c.title)]);
export const PARTS=Object.freeze(PLAN.map((p,i)=>Object.freeze({
 part:i+1,chapter:p.chapter,
 // The bracketed asides are about the page ("Watch the picture", "Read all six below").
 teach:Object.freeze(p.paragraphs.map(n=>moves.get(p.move).teaching[n].replace('Watch the three directions in the picture: before, beside, after. They organize the words; they are not a picture of God. ',''))),
 scripture:Object.freeze(p.scripture.map(reference=>Object.freeze({reference,kjv:verses.get(reference)}))),
})));
export const firstOf=chapter=>Math.max(1,PARTS.find(p=>p.chapter===chapter)?.part||1);
export const TAKEAWAYS=Object.freeze([...LESSON.takeaways]);

export const PLACE_KEY='jeremiah.lesson.aloud.v1';
export function readPlace(storage){
 try{const p=JSON.parse(storage?.getItem(PLACE_KEY)||'null');return Number.isInteger(p?.at)&&p.at>=1&&p.at<=PARTS.length?{at:p.at,done:p.done===true}:{at:1,done:false};}catch{return {at:1,done:false};}
}
export function savePlace(storage,place){try{storage?.setItem(PLACE_KEY,JSON.stringify(place));}catch{/* optional */}}

// His place in the lesson, held on the person's own device. He names the part he is
// leaving, so being asked twice (they talked over him) can never skip one.
export function createLessonGuide({at=1,onPlace=()=>{}}={}){
 let now=at,finished=false;
 const show=()=>{
  const p=PARTS[now-1];
  return {part:p.part,of:PARTS.length,chapter:CHAPTERS[p.chapter],new_chapter:now===1||PARTS[now-2].chapter!==p.chapter,scripture:p.scripture,teach:p.teach};
 };
 const go=n=>{now=n;finished=false;onPlace({at:now,done:false});};
 function step(args){
  let a={};try{a=typeof args==='string'?JSON.parse(args):args||{};}catch{/* treated as "here" */}
  if(a.move==='next'&&a.from===now){
   if(now===PARTS.length){finished=true;onPlace({at:now,done:true});return {lesson_done:true,takeaways:TAKEAWAYS};}
   go(now+1);
  }else if(a.move==='back'&&a.from===now&&now>1)go(now-1);
  if(finished)return {lesson_done:true,takeaways:TAKEAWAYS};
  return show();
 }
 return Object.freeze({names:Object.freeze(['lesson_step']),step,run:async(_name,args)=>JSON.stringify(step(args)),jump:n=>go(Math.min(PARTS.length,Math.max(1,n))),at:()=>now,finished:()=>finished});
}
