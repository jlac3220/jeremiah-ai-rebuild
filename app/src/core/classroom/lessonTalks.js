// What was said in a spoken lesson (owner, Dec 24 2026: "Would recording this
// conversation be helpful?"). Words only, never sound, and only on this device, so the
// owner can read it, delete it, or send it on to improve the lesson.
import {versesSaid} from './versesSaid.js';
export const TALKS_KEY='jeremiah.lesson.talks.v1',MOST_TALKS=12;
const LONGEST=80_000;
export function readTalks(storage){
 try{const t=JSON.parse(storage?.getItem(TALKS_KEY)||'[]');return Array.isArray(t)?t.filter(x=>x?.id&&Array.isArray(x.parts)):[];}catch{return [];}
}
const write=(storage,talks)=>{try{storage?.setItem(TALKS_KEY,JSON.stringify(talks));return true;}catch{return false;}};
// Newest first. When the device is out of room the oldest goes, never the one being said.
export function keepTalk(storage,talk){
 if(!talk.parts.some(p=>p.lines.length))return;
 let all=[talk,...readTalks(storage).filter(t=>t.id!==talk.id)].slice(0,MOST_TALKS);
 while(!write(storage,all)&&all.length>1)all=all.slice(0,-1);
}
export const dropTalk=(storage,id)=>write(storage,readTalks(storage).filter(t=>t.id!==id));

// marks: where in the call each part of the lesson began, and what the checker found.
export function buildTalk({id,began,now,lines,marks,tidy=x=>x}){
 // What the checker found belongs to the part it came up in, by order: the next part can
 // begin at the very same line.
 const found=[[]];for(const m of marks){if(m.title)found.push([]);if(m.found)found.at(-1).push(m.found);}
 const cuts=[{at:0,title:'Hello'},...marks.filter(m=>m.title)],parts=[];let used=0;
 cuts.forEach((c,i)=>{
  const end=cuts[i+1]?.at??lines.length,said=tidy(lines.slice(c.at,end)).filter(l=>l.text?.trim()).map(l=>({who:l.who==='you'||l.role==='user'?'you':'jeremiah',text:l.text.trim()}))
   .filter(l=>(used+=l.text.length)<=LONGEST);
  const checks=found[i];
  const read=versesSaid(said.filter(l=>l.who==='jeremiah').map(l=>l.text).join(' '),c.verses||[]);
  if(said.length||checks.length)parts.push({title:c.title,...(c.shown?{shown:c.shown}:{}),...(read.length?{read}:{}),...(c.question?{question:true}:{}),lines:said,...(checks.length?{checks}:{})});
 });
 return {id,began,minutes:Math.max(1,Math.round((now-began)/60000)),parts};
}
// "On screen: James 2:19. Read aloud: James 2:19, Deuteronomy 6:4 (part)."
export function versesLine(p){
 const read=(p.read||[]).map(v=>v.ref+(v.all?'':' (part)')).join(', ');
 return [p.shown&&`On screen: ${p.shown}.`,(p.shown||read)&&`Read aloud: ${read||'none'}.`].filter(Boolean).join(' ');
}
const FOUND={strong:'counted',partial:'partly there',weak:'not yet',unscored:'saved, not graded'};
export function talkText(t){
 return [`Lesson 1, One God: The Confession Through Scripture, out loud. ${new Date(t.began).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})}, ${t.minutes} min`,
  ...t.parts.map(p=>[`== ${p.title}${p.question?' (lesson question)':''}`,...p.lines.map(l=>(l.who==='you'?'ME: ':'JEREMIAH: ')+l.text),...(versesLine(p)?[`[${versesLine(p)}]`]:[]),...(p.checks||[]).map(c=>`[${c.coached?'Coached: he helped them with this one. ':''}Checker: ${FOUND[c.verdict]||c.verdict}. ${c.note||''}]`)].join('\n'))].join('\n\n');
}
