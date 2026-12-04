// Lesson / Practice -> Ask Jeremiah handoff (#127; owner direction #91
// 7422538188). Lessons stay with the current lesson and Practice stays with
// the chosen passage. For a broader question, the LEARNER may choose
// "Continue in Ask Jeremiah". The handoff carries ONLY:
//
//   - the question the learner chose (plain text, at most 500 characters);
//   - where to return (a lesson id with its step and position, or a Practice
//     passage reference).
//
// It never carries drafts, graded answers, transcripts, captions, scores,
// hidden passages or any assessment data, and it is refused outright while
// an assessment (lesson assessment, Practice recall, Blind Test) is active.
// Everything lives in sessionStorage: this tab only, gone when it closes, and
// never sent anywhere except the one question Ask sends when it answers.
export const HANDOFF_KEY='jeremiah.ask.handoff.v1';
export const RETURN_KEY='jeremiah.ask.return.v1';
export const RESUME_KEY='jeremiah.ask.resume.v1';
export const HANDOFF_MAX_CHARS=500;
const HANDOFF_TTL_MS=10*60*1000;

const session=()=>{try{return window.sessionStorage;}catch{return null;}};
const read=(storage,key)=>{try{const v=JSON.parse(storage?.getItem(key)||'null');return v&&typeof v==='object'&&!Array.isArray(v)?v:null;}catch{return null;}};
const write=(storage,key,value)=>{try{storage?.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
const remove=(storage,key)=>{try{storage?.removeItem(key);}catch{/* optional */}};

// The learner's own words, cleaned: control characters removed, whitespace
// collapsed, bounded. Empty or too long -> null (nothing is handed off).
export function cleanQuestion(text){
 if(typeof text!=='string')return null;
 // eslint-disable-next-line no-control-regex
 const q=text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
 if(!q||q.length>HANDOFF_MAX_CHARS)return null;
 return q;
}

const LESSON_ID=/^[A-Z]{2}\.\d{1,3}\.LESSON\.\d{1,3}$/;
const MOVE_ID=/^[a-z0-9][a-z0-9-]{0,47}$/;
// eslint-disable-next-line no-control-regex
const clip=(s,n)=>String(s??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);

// Whitelisted return target. Anything unknown or malformed -> null.
export function cleanReturn(from){
 if(!from||typeof from!=='object')return null;
 if(from.kind==='lesson'){
  if(typeof from.lessonId!=='string'||!LESSON_ID.test(from.lessonId))return null;
  if(typeof from.moveId!=='string'||!MOVE_ID.test(from.moveId))return null;
  const moment=Number.isInteger(from.moment)&&from.moment>=0&&from.moment<200?from.moment:0;
  const reveal=Number.isInteger(from.reveal)&&from.reveal>=0&&from.reveal<50?from.reveal:0;
  return {kind:'lesson',lessonId:from.lessonId,title:clip(from.title,80)||'your lesson',moveId:from.moveId,moment,reveal};
 }
 if(from.kind==='practice'){
  const passage=clip(from.passage,60);
  if(!passage||!/^[1-3]?\s?[A-Za-z][A-Za-z ]{1,30} \d{1,3}:\d{1,3}(?:[-–]\d{1,3})?$/.test(passage))return null;
  return {kind:'practice',passage};
 }
 return null;
}

// Create the handoff. `assessment` true (lesson assessment, Practice recall,
// Blind Test) refuses it: nothing is written.
export function createHandoff({question,from,assessment=false}={},{storage=session(),now=Date.now()}={}){
 if(assessment!==false)return null;
 const q=cleanQuestion(question);const ret=cleanReturn(from);
 if(!q||!ret)return null;
 const record={v:1,question:q,from:ret,at:now};
 return write(storage,HANDOFF_KEY,record)?record:null;
}

// Ask Jeremiah reads the pending handoff once. The question is removed
// immediately (it is never re-sent); the return target is kept for the
// "Back to …" link until the learner uses or dismisses it.
export function takeHandoff({storage=session(),now=Date.now()}={}){
 const r=read(storage,HANDOFF_KEY);remove(storage,HANDOFF_KEY);
 if(!r||r.v!==1||!Number.isFinite(r.at)||now-r.at>HANDOFF_TTL_MS||r.at>now+60000)return null;
 const q=cleanQuestion(r.question);const from=cleanReturn(r.from);
 if(!q||!from)return null;
 write(storage,RETURN_KEY,{v:1,from});
 return {question:q,from};
}
export function peekHandoff({storage=session(),now=Date.now()}={}){
 const r=read(storage,HANDOFF_KEY);
 if(!r||r.v!==1||!Number.isFinite(r.at)||now-r.at>HANDOFF_TTL_MS)return null;
 const q=cleanQuestion(r.question);const from=cleanReturn(r.from);
 return q&&from?{question:q,from}:null;
}

export function readReturn({storage=session()}={}){
 const r=read(storage,RETURN_KEY);
 return r?.v===1?cleanReturn(r.from):null;
}
export function dismissReturn({storage=session()}={}){remove(storage,RETURN_KEY);}

export const returnRoute=from=>from?.kind==='practice'?'practice':'lesson';
export const returnLabel=from=>from?.kind==='practice'?'Back to Practice':'Back to your lesson';
export const returnContext=from=>from?.kind==='practice'?`From Practice · ${from.passage}`:`From your lesson · ${from?.title||'your lesson'}`;

// "Back to …": the return target becomes a one-time resume marker that the
// lesson or Practice reads on arrival.
export function beginReturn({storage=session()}={}){
 const from=readReturn({storage});
 remove(storage,RETURN_KEY);
 if(!from)return null;
 write(storage,RESUME_KEY,{v:1,from});
 return from;
}
// Lesson: the saved position ({moment, reveal}), only for the same lesson
// AND the same step (lesson progress itself is saved by the learning engine).
// Read without removing, so a development double-mount sees it too; the
// lesson clears it once applied (clearResume).
export function peekLessonResume({lessonId,moveId},{storage=session()}={}){
 const r=read(storage,RESUME_KEY);
 const from=r?.v===1?cleanReturn(r.from):null;
 if(!from||from.kind!=='lesson'||from.lessonId!==lessonId||from.moveId!==moveId)return null;
 return {moment:from.moment,reveal:from.reveal};
}
// Practice: the passage the learner was on.
export function peekPracticeResume({storage=session()}={}){
 const r=read(storage,RESUME_KEY);
 const from=r?.v===1?cleanReturn(r.from):null;
 return from?.kind==='practice'?from.passage:null;
}
export function clearResume({storage=session()}={}){remove(storage,RESUME_KEY);}
