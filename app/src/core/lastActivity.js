import {learnerStorage} from '../account/learnerStorage.js';
// "Back to whatever they were doing last" (owner, Dec 14 2026). One line on
// Home, never on a first visit, never "you should": only "back to". Kept on
// this device only, and forgotten after a week.
export const LAST_ACTIVITY_KEY='jeremiah.last-activity.v1';
export const LAST_ACTIVITY_MAX_AGE_MS=7*24*60*60*1000;
const store=()=>{try{return learnerStorage();}catch{return null;}};

// kind: 'bible' | 'practice' | 'ask' | 'lesson'
export function noteActivity(entry,{now=Date.now(),storage=store()}={}){
 try{storage?.setItem(LAST_ACTIVITY_KEY,JSON.stringify({...entry,at:now}));}catch{/* optional */}
}
export function readActivity({now=Date.now(),storage=store()}={}){
 try{
  const a=JSON.parse(storage?.getItem(LAST_ACTIVITY_KEY)||'null');
  if(!a||!a.kind||!a.at||now-a.at>LAST_ACTIVITY_MAX_AGE_MS)return null;
  return a;
 }catch{return null;}
}
const PLACE={bible:'in the Bible',practice:'in Practice',ask:'with Jeremiah',lesson:'in Lessons'};
export function activityLine(a){
 if(!a)return null;
 // Older lesson entries stored the full lesson id (OG.1.LESSON.18): show the standard only.
 if(a.kind==='lesson'&&a.label)return {lead:'Back to',what:a.label.replace(/^([A-Z]+\.\d+)\.[^ ]+/,'$1'),place:PLACE.lesson};
 if(a.kind==='ask')return {lead:'Back to your question for Jeremiah',what:a.label?`“${a.label}”`:'Pick up where you left off',place:''};
 return {lead:'Back to',what:a.label||'',place:PLACE[a.kind]||''};
}

// Home -> Practice: open that verse's memory lesson straight away.
const RESUME_KEY='jeremiah.practice.resume.v1';
export function askResume(key){try{sessionStorage.setItem(RESUME_KEY,String(key));}catch{/* optional */}}
export function takeResume(){try{const k=sessionStorage.getItem(RESUME_KEY);sessionStorage.removeItem(RESUME_KEY);return k;}catch{return null;}}

// A single in-app navigation, never persisted or sent automatically.
let discovery=null;
export function chooseDiscovery(kind,value){
 discovery={kind,value,at:Date.now()};
}
export function takeDiscovery(kind){
 const choice=discovery;
 discovery=null;
 return choice?.kind===kind&&Date.now()-choice.at<60000?choice.value:null;
}
