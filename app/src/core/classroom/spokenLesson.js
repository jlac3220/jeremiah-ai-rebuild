// Lesson one, out loud (owner, Dec 24 2026: "I want it to be just like the lesson",
// "it should use the same stuff"). There is one lesson. This walks the same steps in the
// same order as the written one, asks some of its questions (ASKED), grades them with its checker and
// saves to the same progress, so a person can read some, talk some, and never do a step
// twice. Jeremiah says it his own way (server/lessonAloud.mjs).
import LESSON from './content/OG_1_LESSON.js';
import {continueTeaching,evaluateTeachingChoice,saveTeachingDecision,skipTeachingMove} from './teacherLedEngine.js';
import {updateLearningExperience} from './learningEngine.js';
import {chapterStudy,studyForHim} from './chapterStudy.js';
import {cleanRecitation} from '../practice/livePracticeTools.js';

export const CONTENT=LESSON;
// Out loud the lesson is teaching first, then a little asking (owner, Dec 24 2026, after 17
// minutes for three chapters: "getting too much into a long discussion", "I'm not sure how
// thorough the teaching is before some of the questions"). Each page of teaching is told in
// one or two parts: which paragraphs, over which verses, and whether he asks something small.
const TOLD={
 learn:[[[0,1],['Deuteronomy 6:4']]],
 'shema-show':[[[0],['Deuteronomy 6:4','Deuteronomy 6:5'],true],[[1,2],['Deuteronomy 6:4','Mark 12:29']]],
 'isaiah-show':[[[0],['Isaiah 43:10','Isaiah 44:6']],[[1],['Isaiah 44:8','Isaiah 45:22']]],
 'continuity-show':[[[0],['1 Corinthians 8:4-6'],true],[[1,2],['Ephesians 4:5-6','1 Timothy 2:5','James 2:19']]],
 'distinction-show':[[[0],['John 1:1']],[[1,2],['Luke 22:42','1 Timothy 2:5']]],
 'devotion-show':[[[0],['Deuteronomy 6:5'],true],[[1,2],['James 2:19']]],
};
// The questions he puts to them: only ones the teaching just answered. The rest of the
// written lesson's questions wait under What to study.
export const ASKED=Object.freeze(['shema-recite','shema-try','isaiah-guide','continuity-defend','distinction-defend','devotion-live']);
const aloud=m=>m.type==='teach'||m.type==='complete'||ASKED.includes(m.id);
const PICTURE='Watch the three directions in the picture: before, beside, after. They organize the words; they are not a picture of God. ';
const verses=new Map(LESSON.instructionalMoves.flatMap(m=>m.scripture||[]).map(s=>[s.reference,s.text]));
const withWords=refs=>refs.map(reference=>({reference,kjv:verses.get(reference)}));
export const CHAPTERS=Object.freeze(['Before we start',...LESSON.lessonChapters.map(c=>c.title)]);
const chapterOf=m=>Math.max(0,LESSON.lessonChapters.findIndex(c=>c.standardId===m.standardIds?.[0])+1);
let shown=null; // the picture stays with what he last taught
// Every stop, in lesson order: a part he teaches, or a question the lesson asks.
export const STOPS=Object.freeze(LESSON.instructionalMoves.filter(m=>m.type!=='complete'&&aloud(m)).flatMap(m=>{
 const base={move:m,chapter:chapterOf(m)};
 if(m.type==='teach')return TOLD[m.id].map(([paragraphs,refs,small],sub)=>{shown=refs[0];return {...base,sub,small:small===true,scene:shown,teach:paragraphs.map(n=>m.teaching[n].replace(PICTURE,'')),scripture:withWords(refs)};});
 const own=m.interaction?.reference||m.scripture?.[0]?.reference||shown;
 return [{...base,sub:0,check:true,scene:shown,scripture:m.scripture?.length?m.scripture.map(s=>({reference:s.reference,kjv:s.text})):withWords([own])}];
}).map((s,i)=>Object.freeze({...s,at:i+1})));

export const isDone=state=>state.currentMoveId==='complete';
// On from any question that is only on the page, leaving it unanswered.
export function toAloud(state){
 let s=state;
 for(let n=0;n<40;n++){
  const m=LESSON.instructionalMoves.find(x=>x.id===s.currentMoveId);
  if(!m||aloud(m))return s;
  const next=skipTeachingMove(s,LESSON);if(next===s)return s;s=next;
 }
 return s;
}
export function stopFor(saved){
 const state=toAloud(saved),here=STOPS.filter(s=>s.move.id===state.currentMoveId);
 const sub=state.experience?.aloud?.move===state.currentMoveId?state.experience.aloud.sub:0;
 return here[Math.min(sub,here.length-1)]||STOPS[0];
}
// Each chapter ends, like one week's lesson (owner, Dec 24 2026: "that way people feel
// like there is a conclusion"). The number of the chapter just finished, until they go on.
export function restingAfter(state){
 const a=state.experience?.aloud;
 return !isDone(state)&&a?.rest&&a.move===state.currentMoveId?a.rest:0;
}
export const goOnFrom=state=>restingAfter(state)?updateLearningExperience(state,{aloud:null}):state;
const TRIES=1; // said once and then taught: a second try is what study is for

// getState/setState hold the written lesson's own saved state. said() resolves to what
// the person has said since the question. asked() is whether he has put a question to
// them since this stop came up. grade() is the lesson's checker.
export function createLessonGuide({getState,setState,said=async()=>'',asked=()=>true,knows=()=>false,grade=async()=>null}){
 let tries=0,silent=0,spoke=true,held=0,opened=false;
 const now=()=>stopFor(getState());
 const change=f=>setState(f(getState()));
 const place=s=>({stop:s.at,chapter:CHAPTERS[s.chapter],new_chapter:s.at===1||STOPS[s.at-2].chapter!==s.chapter});
 function show(s=now()){
  const study=n=>studyForHim(chapterStudy(getState(),n,{knows}));
  if(isDone(getState()))return {lesson_done:true,takeaways:LESSON.takeaways,last_chapter:study(LESSON.lessonChapters.length)};
  const rest=restingAfter(getState());
  if(rest&&s.at===now().at)return {chapter_done:CHAPTERS[rest],stop:s.at,takeaway:LESSON.takeaways[rest-1],study:study(rest),next_chapter:CHAPTERS[rest+1],next_chapter_asks:LESSON.lessonChapters[rest].question};
  if(!s.check)return {...place(s),kind:'teach',scripture:s.scripture,teach:s.teach,then:s.small?'ask them one small thing it just showed them, and stop':'call lesson_step next and go straight on in the same reply'};
  const m=s.move,i=m.interaction,recall=i?.type==='scripture_recall';
  const pick=(id,question,options)=>({id,question,options:options.map(o=>({id:o.id,label:o.label}))});
  // The answer key never goes to him, so he cannot give it away.
  return {...place(s),kind:recall?'say_from_memory':'question',title:m.title,question:recall?`Say ${i.reference} from memory.`:m.prompt,...(recall?{}:{scripture:s.scripture}),
   ...(i?.type==='match'?{pick:i.items.map(x=>pick(x.id,x.label,i.options))}:i?.type==='reasoning'?{pick:[pick('claim',i.claimPrompt,i.claims),pick('reason',i.reasonPrompt,i.reasons)]}:m.choices?.length?{pick:[pick('choice',m.prompt,m.choices)]}:{})};
 }
 function forward(){
  const s=now(),state=getState();tries=0;
  if(!s.check){
   if(STOPS[s.at]?.move===s.move)change(x=>updateLearningExperience(x,{aloud:{move:s.move.id,sub:s.sub+1}}));
   else change(x=>updateLearningExperience(continueTeaching(x,LESSON),{aloud:null}));
  }else if(state.experience?.teachingDecision?.moveId===s.move.id)change(x=>continueTeaching(x,LESSON));
  // No answer is not a wrong answer: it stays unfinished, as "skip" does on the page.
  else{if(!spoke)silent++;change(x=>skipTeachingMove(x,LESSON));}
  // Someone only listening is asked once, then taught, not questioned into silence.
  change(toAloud);
  while(silent>0&&!isDone(getState())&&now().check)change(x=>toAloud(skipTeachingMove(x,LESSON)));
  const to=now().chapter;
  if(!isDone(getState())&&s.chapter>0&&to>s.chapter)change(x=>updateLearningExperience(x,{aloud:{move:now().move.id,sub:0,rest:to-1}}));
  spoke=false;
 }
 function step(a){
  if(!isDone(getState())&&toAloud(getState())!==getState())change(toAloud);
  const s=now();
  // They tapped to go on: whatever he asks for, the new chapter starts at its beginning.
  if(opened){opened=false;return show();}
  // Handed the next question, he answered it himself and closed the lesson (Dec 24 2026).
  // A question is theirs first; only their asking to skip lets it go by unasked.
  if(a.move==='next'&&a.from===s.at&&s.check&&getState().experience?.teachingDecision?.moveId!==s.move.id&&!asked()&&!(spoke&&held===s.at)){
   held=s.at;return {...show(),not_asked_yet:'They have not heard this question. Ask it now and stop. Only if they just told you to skip it, call next again.'};
  }
  // Between chapters, going on is their choice: never because the room was quiet.
  if(a.move==='next'&&restingAfter(getState())){if(spoke){spoke=false;change(goOnFrom);}return show();}
  if(a.move==='next'&&a.from===s.at&&!isDone(getState())){held=0;forward();}
  else if(a.move==='back'&&a.from===s.at&&s.at>1)return {...show(STOPS[s.at-2]),again:true,stop:s.at};
  return show();
 }
 async function check(a){
  const s=now(),m=s.move;
  if(!s.check||a.from!==s.at)return show();
  const text=(await said()).trim(),picks=Object.fromEntries((Array.isArray(a.picks)?a.picks:[]).map(p=>[p?.item,p?.option])),i=m.interaction;
  const open=!m.choices?.length&&(!i||i.type==='scripture_recall');
  if(open&&!text)return {...show(),nothing_heard:true};
  const answer=i?.type==='scripture_recall'?{text:cleanRecitation(text,i.expectedText)}:i?.type==='match'?{placements:picks}:i?.type==='reasoning'?{claimId:picks.claim,reasonId:picks.reason}:m.choices?.length?{choiceIds:[picks.choice].filter(Boolean)}:{text};
  change(x=>updateLearningExperience(x,{teachingDecision:null,drafts:{[m.id]:{...(x.experience?.drafts?.[m.id]||{}),...(answer.text?{responseText:answer.text}:{}),spoken:true,usedSupport:a.helped===true}}}));
  const decision=evaluateTeachingChoice(m,answer)||await grade(m.id,answer,getState()).catch(()=>null)||{verdict:'unscored',source:'service-unavailable',teacherMessage:'Saved, not assessed.',evidenceObserved:[]};
  if(now().at!==s.at)return show();
  change(x=>saveTeachingDecision(x,LESSON,m,decision));tries++;
  const saved=getState().experience.teachingDecision.decision;
  return {stop:s.at,verdict:saved.verdict,...(saved.supportedPass||a.helped===true?{had_help:true}:{}),teacher_note:saved.teacherMessage,...(saved.verdict==='unscored'&&saved.diagnostic?{could_not_check:String(saved.diagnostic).slice(0,60)}:{}),
   ...(saved.itemResults?{results:saved.itemResults.map(r=>({item:r.id,right:r.correct,why:r.message}))}:{}),...(saved.recallDifferences?.length?{words_off:saved.recallDifferences}:{}),
   ...(i?.type==='scripture_recall'?{kjv:i.expectedText}:{}),may_try_again:!['strong','unscored'].includes(saved.verdict)&&tries<TRIES};
 }
 return Object.freeze({names:Object.freeze(['lesson_step','check_answer']),now,isDone:()=>isDone(getState()),resting:()=>restingAfter(getState()),goOn:()=>{opened=true;change(goOnFrom);},heard:()=>{spoke=true;silent=0;},
  run:async(name,args)=>{let a={};try{a=typeof args==='string'?JSON.parse(args):args||{};}catch{/* he is shown where he is */}return JSON.stringify(name==='check_answer'?await check(a):step(a));}});
}
