// Live Jeremiah (real-time) — owner-only, Dec 12 2026 (Claude; owner chose
// "A: real-time voice, most natural" in Claude chat).
//
// A fresh path, separate from the turn-by-turn voice preview:
//   browser mic/speaker <-WebRTC-> GPT-Live voice (talks, listens, fillers,
//   interruptions) --delegation--> Responses "brain" (approved standards
//   only, read through the read_standards tool that THIS server answers).
//
// Owner decision (Dec 12): words are NOT approved before they are spoken.
// They are checked right after (talk-check): every quotation must be exact
// KJV text from a published standard and every reference must be one a
// published standard cites. Slips are flagged on screen and counted in the
// logs (codes only, never words).
//
// Actions (shared /api/jeremiah/live-voice function, project function cap):
//   talk-session  {sdp,mode,verse,page,chapter,next,continues} -> {sdp, sessionId, maxMinutes}
//   talk-extend   {sessionId}      -> hold a few more minutes; how many seconds are left
//   talk-end      {sessionId}      -> give back the minutes not used
//   talk-feedback {lines,minutes}  -> save what they chose to send about the app (server/voiceFeedback.mjs);
//                                     talk-feedback-list and -remove are the owner's
//   talk-minutes  {}               -> this month's Live minutes (server/liveMinutes.mjs)
//   talk-tool     {name,arguments} -> {output}
//   talk-check    {text}           -> {ok, issues[]}
import {withPilotService,redisEval,LIMIT_SCRIPT} from './pilotSecurity.mjs';
import {ownerOnly} from './practiceTranscribeHandler.mjs';
import {sendJson} from './httpUtils.mjs';
import {redisPasskeyStore,verifyOwnerPasskeySession} from './ownerPasskey.mjs';
import {CURRICULUM_STUDIES} from '../src/core/classroom/content/curriculumContent.js';
import {createApprovedCorpus} from '../prototypes/jeremiah-live/safety/approvedCorpus.mjs';
import {LIVE_CORPUS_MANIFEST} from '../prototypes/jeremiah-live/safety/liveCorpusManifest.mjs';
import {voicePreviewGate} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {corpusLibrary} from '../prototypes/jeremiah-live/safety/conversation.mjs';
import {parseStandardReference} from '../src/core/practice/standardsPractice.js';
import {BIBLE_BOOKS,findBibleBook} from '../src/core/bible/bibleCatalog.js';
import {parseReadingReference} from '../src/features/live/liveNavigation.js';
import {CHARACTER,SAME_TABLE,voiceInstructions,mindInstructions,practiceVerseVoice,practiceVerseMind,PRACTICE_CONTINUES,pageNote,PAGE_NAMES} from './jeremiahMind.mjs';
import {aprilInstructions,keyVerses} from './aprilJeremiah.mjs';
import {loadExamples} from './coaching.mjs';
import {GRADE_HOLD_MICROS,LESSON_MIND,LESSON_MINUTES,LESSON_TOOLS,LESSON_VOICE,gradeSpoken,inLesson,lessonMind} from './lessonAloud.mjs';
import {MEMBER_LIMITS,verifyMember} from './members.mjs';
import {closeWhenOver,createLiveMinutes,hangUp,keepGoing} from './liveMinutes.mjs';
import {FEEDBACK_MINUTES,SUMMARY_HOLD_MICROS,feedbackSession,feedbackStore,summarize,takeFeedback} from './voiceFeedback.mjs';
import {cleanTurns,turnItem} from './turns.mjs';
import {versesFor} from './verseReferences.mjs';
import STUDY_PASSAGES from './data/studyPassages.mjs';
import {parseReferences,referenceSupported,quotationSpans,normalizeWords,containsWords,countCitationAttempts} from '../prototypes/jeremiah-live/safety/scripture.mjs';

export const TALK_DEFAULTS=Object.freeze({
 model:'gpt-live-1.1',
 voice:'cedar',                 // Owner's choice by ear, Dec 24 2026. The lesson and Practice recordings match. docs/JEREMIAH_ONE_VOICE.md
 maxMinutes:15,                 // the longest one call runs
 shortMinutes:2,                // a call made short on purpose, to hear him wrap up
 // Live has its own budget, separate from the pilot (owner, Dec 13 2026: a
 // flat $0.60 hold per session was eating the pilot's $10 month). GPT-Live is
 // about $0.05 a minute, so hold $0.15 to start and $0.15 more for each
 // further 3 minutes the page stays connected (talk-extend). 15 minutes = $0.75 at most.
 // Dec 13 trial: holds still ran ~3x the real OpenAI spend (Jeremiah project
 // $3.59 -> $5.04 while the app counted $5), so holds are $0.10 now.
 startReserveMicros:100000,
 extendReserveMicros:100000,
 extendEveryMinutes:3,
 ackDelayMs:800,                // provider max is below 1500 (Dec 12 iPhone error); docs example uses 800
 maxReadIds:4,
});

// The owner is choosing a voice by ear (src/features/live/hisVoice.js). Only these.
export const TRIAL_VOICES=Object.freeze(['cedar','meridian','cinder','ash']);

// ---------------- Live budget (separate from the pilot's) ----------------
// Day and month counters of held dollars, in their own Redis keys, so Live
// testing can never spend the pilot learners' allowance. Limits are Vercel
// env vars, in cents, with a code ceiling:
//   JEREMIAH_LIVE_DAILY_BUDGET_CENTS   default 1000 ($10/day),  at most 2000
//   JEREMIAH_LIVE_MONTHLY_BUDGET_CENTS default 3000 ($30/month), at most 10000
// Also keep the OpenAI project's own monthly limit at or above the monthly figure.
export const LIVE_BUDGET=Object.freeze({prefix:'{jeremiah-live-v1}:spend:',daily:[1000,2000],monthly:[3000,10000]});
export function liveBudgetCaps(env=process.env){
 const pick=(name,[fallback,max])=>{const v=env[name];if(v===undefined||v==='')return fallback;const n=Number(v);return Number.isSafeInteger(n)&&n>0?Math.min(n,max):0;};
 return {dailyCents:pick('JEREMIAH_LIVE_DAILY_BUDGET_CENTS',LIVE_BUDGET.daily),monthlyCents:pick('JEREMIAH_LIVE_MONTHLY_BUDGET_CENTS',LIVE_BUDGET.monthly)};
}
// Recording lessons and Bible chapters has its own $5 a day and $20 a month (owner,
// Dec 24 2026), so it never uses up his talking time, and talking never stops a recording.
export const RECORDING_BUDGET=Object.freeze({prefix:'{jeremiah-recording-v1}:spend:',dailyCents:500,monthlyCents:2000});
// Spoken lessons, the same way (owner, Dec 24 2026).
export const LESSON_BUDGET=Object.freeze({prefix:'{jeremiah-lesson-v1}:spend:',dailyCents:500,monthlyCents:2000});
// Ideas from links and books: its own limit, so a big search can never use up Live's.
export const EXTRACT_BUDGET=Object.freeze({prefix:'{jeremiah-extract-v1}:spend:',dailyCents:500,monthlyCents:2000});
export const createRecordingBudget=(o={})=>createLiveBudget({...o,own:RECORDING_BUDGET});
export function createLiveBudget({env=process.env,evalFn=redisEval,now=()=>Date.now(),own=null}={}){
 return async function reserve({costMicros}){
  const caps=own||liveBudgetCaps(env),prefix=own?.prefix||LIVE_BUDGET.prefix;
  if(!caps.dailyCents||!caps.monthlyCents)throw Object.assign(new Error('Live budget not configured'),{code:'budget'});
  const day=new Date(now()).toISOString().slice(0,10),month=day.slice(0,7);
  const rejected=await evalFn(LIMIT_SCRIPT,[prefix+'day:'+day,prefix+'month:'+month],
   [caps.dailyCents*10000,172800,costMicros,caps.monthlyCents*10000,2_764_800,costMicros]);
  if(rejected)throw Object.assign(new Error('Live budget used up'),{code:'budget',which:rejected===1?'day':'month'});
 };
}

let corpusCache=null;
export const talkCorpus=()=>corpusCache||(corpusCache=createApprovedCorpus({studies:CURRICULUM_STUDIES,manifest:LIVE_CORPUS_MANIFEST}));

// ---------------- the voice (front) ----------------
// ---------------- one Jeremiah: core + focus (server/jeremiahMind.mjs) ----------------
// Owner, Dec 13 2026: one mind across the app. These names stay for callers.
export {CHARACTER};
export const VOICE_INSTRUCTIONS=voiceInstructions('ask');
export const PRACTICE_VOICE_INSTRUCTIONS=voiceInstructions('practice');
export const practiceBrainInstructions=()=>mindInstructions('practice');
// The same teacher as Chat (owner, Dec 23 2026: "ask and live are one and the same").
let verses=null;
export const hisVerses=()=>verses||(verses=keyVerses(talkCorpus(),words=>checkSpoken(`"${words}"`).ok,
 reference=>(JSON.parse(readPassage({reference})).verses||[]).map(v=>v.kjv).join(' ')));
export const brainInstructions=library=>aprilInstructions(library,hisVerses(),{spoken:true});
const noArgs=Object.freeze({type:'object',additionalProperties:false,properties:{},required:[]});
export const PRACTICE_TOOLS=Object.freeze([
 Object.freeze({type:'function',name:'get_step',description:'What to do now for the current passage: hear it, build it phrase by phrase, fade, or final test. Gives the exact words to say, if any.',parameters:noArgs,strict:true}),
 Object.freeze({type:'function',name:'check_recitation',description:'Check, word for word, what the learner just said against what this step asks for. Moves to the next step when it is right.',parameters:noArgs,strict:true}),
 Object.freeze({type:'function',name:'give_hint',description:'The next hint for what they are saying now, from a few first words up to all of it.',parameters:noArgs,strict:true}),
 Object.freeze({type:'function',name:'next_verse',description:'Move to the next passage in this practice round, or report that the round is done.',parameters:noArgs,strict:true}),
]);
export const PRACTICE_TOOL_NAMES=Object.freeze(PRACTICE_TOOLS.map(t=>t.name));

// ---------------- moving around the app by voice (owner, Dec 13 2026) ----------------
// "If I'm practicing and I say 'start lesson one' it opens... 'I have a
// question about the Shema' goes to Ask Jeremiah." A fixed list of places,
// answered on the device: he can only open what is listed, never submit
// anything. He confirms every move ("Opening your review.").
// Dec 13 (owner): the flame in the bottom menu makes the whole app hands-free,
// so the app's own places are listed too (home, lessons, the Bible...).
export const GO_TO_TARGETS=Object.freeze(['practice_home','review','keep_learning','learn_new','todays_verse','lesson_verses','my_verses','passage','ask_jeremiah','home','lessons','my_lesson','read_bible','progress','profile']);
export const GO_TO_TOOL=Object.freeze({type:'function',name:'go_to',strict:true,
 description:'Open a place in the Jeremiah app when the learner asks to go somewhere or to do something that lives elsewhere. target passage = practice (memorize) a verse they name: put it in reference, like "Acts 2:38" or "John 3:16-17". target read_bible = open the Bible to read a chapter or verse they name: put it in reference, like "Acts 2" or "John 3:16". my_lesson = start or continue their lesson ("lesson one", "my lesson"); lessons = the list of lessons. question: their question when target is ask_jeremiah. Unused fields are empty strings.',
 // No maxLength: strict tool schemas reject it (Dec 13 trial:
 // invalid_request_error). The device trims both strings.
 parameters:Object.freeze({type:'object',additionalProperties:false,required:['target','reference','question'],properties:{
  target:Object.freeze({type:'string',enum:[...GO_TO_TARGETS]}),
  reference:Object.freeze({type:'string'}),
  question:Object.freeze({type:'string'}),
 }})});

// ---------------- the brain (Responses backend) ----------------
export const READ_TOOL=Object.freeze({
 type:'function',name:'read_standards',
 description:'Read the full approved text (statement, scope, focus, KJV Scripture excerpts, vocabulary) of up to 4 of the standards listed in your instructions.',
 parameters:{type:'object',additionalProperties:false,required:['ids'],properties:{ids:{type:'array',items:{type:'string'},maxItems:4}}},
 strict:true,
});

// Owner, Dec 23 2026: "it's like he is making points instead of teaching a Bible
// study… he didn't even explain any of them." The standards carry one line of
// each passage; this gives him the passage itself, so he can open it and tell
// it as it is written. KJV, and only chapters his standards cite.
export const PASSAGE_TOOL=Object.freeze({
 type:'function',name:'read_passage',
 description:'Read a passage of the Bible (KJV) in full before you tell it, such as "Acts 10:24-48" or "Acts 19:1-7". Up to 40 verses. Only chapters that a standard cites.',
 parameters:{type:'object',additionalProperties:false,required:['reference'],properties:{reference:{type:'string'}}},
 strict:true,
});
// findBibleBook gives a default book for a name it does not know, so a wrong
// name is refused here before it is asked.
const plain=x=>String(x).toLowerCase().replace(/[^a-z0-9]/g,'');
const KNOWN=new Set(BIBLE_BOOKS.flatMap(b=>[b.name,b.osis,...(b.aliases||[])]).map(plain));
const studyBook=name=>KNOWN.has(plain(name))?findBibleBook(name):null;
export const MIND_TOOLS=Object.freeze([READ_TOOL,PASSAGE_TOOL]);
export function readPassage(args){
 let raw='';try{const a=typeof args==='string'?JSON.parse(args):args;raw=String(a?.reference||'').replace(/[\u2013\u2014]/g,'-').trim().slice(0,60);}catch{/* below */}
 const m=/^(.*?)\s+(\d{1,3})(?::(\d{1,3})(?:\s*-\s*(\d{1,3}))?)?$/.exec(raw),book=m&&studyBook(m[1]);
 const verses=book&&STUDY_PASSAGES[`${book.name} ${Number(m[2])}`];
 if(!verses)return JSON.stringify({verses:[],note:'Not a passage your standards cite. Use one they cite, and do not tell this one from memory.'});
 const from=Math.min(Math.max(Number(m[3]||1),1),verses.length),to=Math.min(Math.max(Number(m[4]||(m[3]?m[3]:verses.length)),from),from+39,verses.length);
 return JSON.stringify({passage:`${book.name} ${Number(m[2])}:${from}${to>from?'-'+to:''}`,verses:verses.slice(from-1,to).map((text,i)=>({verse:from+i,kjv:text})),...(to<verses.length?{more:`The chapter goes on to verse ${verses.length}.`}:{})});
}

// The verse on the Practice page, from the browser: kept only if it reads as a
// real Bible reference, and then rewritten in our own words.
export function practiceVerse(value){
 if(typeof value!=='string'||value.length>40)return null;
 return parseStandardReference(value.trim())?.reference||null;
}

// Which page the flame was tapped on: a fixed name, and for the Bible a real
// chapter. Anything else is dropped.
export function pageContext(page,chapter,next){
 if(!PAGE_NAMES.includes(page))return '';
 const real=x=>page==='bible'&&typeof x==='string'&&x.length<=40?parseReadingReference(x)?.reference||null:null;
 return pageNote(page,real(chapter),real(next));
}

export function sessionConfig(env=process.env,{library,mode='talk',verse=null,continues=false,where='',history=[],coached='',voice=''}={}){
 const speaks=TRIAL_VOICES.includes(voice)?voice:env.JEREMIAH_LIVE_TALK_VOICE||TALK_DEFAULTS.voice;
 const brainModel=env.JEREMIAH_LIVE_TALK_BRAIN_MODEL||env.JEREMIAH_OPENAI_MODEL_FAST;
 if(!brainModel)throw Object.assign(new Error('missing_brain_model'),{status:503,code:'missing_brain_model'});
 if(mode==='feedback')return feedbackSession({model:env.JEREMIAH_LIVE_TALK_MODEL||TALK_DEFAULTS.model,voice:speaks,brainModel,delayMs:TALK_DEFAULTS.ackDelayMs});
 if(mode==='practice')return {
  model:env.JEREMIAH_LIVE_TALK_MODEL||TALK_DEFAULTS.model,
  instructions:continues?PRACTICE_VOICE_INSTRUCTIONS+'\n'+PRACTICE_CONTINUES:PRACTICE_VOICE_INSTRUCTIONS,
  // People stop to remember in the middle of a verse. "low" makes him wait
  // longer before taking a turn (live-conversations guide; startup only).
  speech_eagerness:'low',
  audio:{output:{voice:speaks}},
  delegation:{type:'responses',acknowledgement_delay_ms:TALK_DEFAULTS.ackDelayMs,responses:{
   model:brainModel,instructions:practiceBrainInstructions(),tools:[...PRACTICE_TOOLS,GO_TO_TOOL],tool_choice:'auto',parallel_tool_calls:false,
   // Room for a long verse plus the model's own thinking: 300 ran out on Acts
   // 2:38 (Dec 13 trial: "Responses handoff incomplete").
   max_output_tokens:1500,
  }},
 };
 library=library||corpusLibrary(talkCorpus(),'adult');
 // What they have already said to each other, typed or out loud (startup only).
 const lesson=mode==='lesson',earlier=lesson?[]:cleanTurns(history).map(turnItem);
 return {
  model:env.JEREMIAH_LIVE_TALK_MODEL||TALK_DEFAULTS.model,
  instructions:lesson?VOICE_INSTRUCTIONS+'\n\n'+LESSON_VOICE:(verse?VOICE_INSTRUCTIONS+'\n'+practiceVerseVoice(verse):where?VOICE_INSTRUCTIONS+'\n'+where:VOICE_INSTRUCTIONS)+(earlier.length?'\n'+SAME_TABLE:''),
  // People feel for their words out loud too. Someone new (Dec 23 2026) got as
  // far as "Is there only a" before he answered over her.
  speech_eagerness:'low',
  ...(earlier.length?{input:earlier}:{}),
  audio:{output:{voice:speaks}},
  delegation:{type:'responses',acknowledgement_delay_ms:TALK_DEFAULTS.ackDelayMs,responses:{
   model:brainModel,instructions:[lesson?lessonMind(library):brainInstructions(library),coached,lesson?LESSON_MIND:verse?practiceVerseMind(verse):where].filter(Boolean).join('\n\n'),tools:lesson?[...LESSON_TOOLS,READ_TOOL,GO_TO_TOOL]:[...MIND_TOOLS,GO_TO_TOOL],tool_choice:'auto',parallel_tool_calls:false,max_output_tokens:1500,
  }},
 };
}

// ---------------- tool: read_standards ----------------
export function readStandards(args,{corpus=talkCorpus(),max=TALK_DEFAULTS.maxReadIds,only=()=>true}={}){
 let ids=[];
 try{const a=typeof args==='string'?JSON.parse(args):args;ids=Array.isArray(a?.ids)?a.ids:[];}catch{ids=[];}
 const found=[...new Set(ids.filter(x=>typeof x==='string'&&only(x)).slice(0,12))].map(id=>corpus.get(id,'adult')).filter(Boolean).slice(0,max);
 if(!found.length)return JSON.stringify({standards:[],note:'No published standard with those ids. Use the ids listed in your instructions, or say it is not something you teach.'});
 // Standards in one domain carry the same Scripture. Give each passage once, or
 // the same few verses arrive three times and he reaches for them every time.
 const given=new Set();const once=v=>!given.has(v.reference)&&given.add(v.reference);
 return JSON.stringify({standards:found.map(s=>({id:s.id,title:s.title,statement:s.statement,scope:s.scope,focus:s.focus,anchor:s.anchor,
  scripture:s.scripture.filter(once).map(v=>({reference:v.reference,kjv:v.excerpt})),vocabulary:s.vocabulary.map(v=>({term:v.term,definition:v.definition}))}))});
}

// ---------------- after-the-fact check ----------------
// Checks what Jeremiah SAID (the output transcript) against the whole
// published corpus: quotations must be exact KJV excerpts or vocabulary
// terms; references must be cited by some standard. Returns issue codes.
let checkIndex=null;
function index(corpus){
 if(checkIndex?.corpus===corpus)return checkIndex;
 const all=corpus.audiences.adult.map(id=>corpus.get(id,'adult'));
 checkIndex={corpus,
  quotes:all.flatMap(s=>s.quotes.map(q=>spell(normalizeWords(q)))),
  terms:new Set(all.flatMap(s=>s.vocabulary.map(v=>spell(normalizeWords(v.term))))),
  refs:all.flatMap(s=>[...s.references,...(s.textReferences||[])]),
  // The full chapters those standards cite: he may tell any of it, word for word.
  chapters:Object.values(STUDY_PASSAGES).map(v=>spell(normalizeWords(v.join(' '))))};
 return checkIndex;
}
// The speech transcript spells words the modern way ("fullness") where the
// KJV has older spellings ("fulness"). Collapsing doubled letters makes both
// compare equal without loosening the word-for-word check otherwise.
const spell=n=>n.replace(/([a-z])\1+/g,'$1');
export function checkSpoken(text,{corpus=talkCorpus()}={}){
 const t=typeof text==='string'?text.slice(0,4000):'';
 const ix=index(corpus);const issues=[];
 // Speech transcripts carry stray apostrophes ("we 're"), so only double
 // quotation marks delimit a quotation here; an unpaired one is ignored.
 const q=quotationSpans(t);
 const spans=q.refused?[...t.matchAll(/["\u201c]([^"\u201c\u201d]{3,400})["\u201d]/g)].map(m=>m[1]):q.spans;
 for(const span of spans){const n=spell(normalizeWords(span));if(n.split(' ').length>=4&&!ix.quotes.some(e=>containsWords(e,n))&&!ix.chapters.some(e=>containsWords(e,n))&&!ix.terms.has(n))issues.push('quote-not-approved');}
 const refs=parseReferences(t);
 if(countCitationAttempts(t)!==refs.length)issues.push('reference-unreadable');
 for(const r of refs)if(r.valid&&!referenceSupported(r,ix.refs)&&!STUDY_PASSAGES[`${studyBook(r.book)?.name} ${r.chapter}`])issues.push('reference-not-approved');
 return {ok:issues.length===0,issues:[...new Set(issues)]};
}

// ---------------- HTTP ----------------
async function readJson(req,limit=70000){
 if(req.body&&typeof req.body==='object'&&!Buffer.isBuffer(req.body))return req.body;
 let raw='';
 if(typeof req.body==='string'||Buffer.isBuffer(req.body))raw=String(req.body);
 else for await(const c of req){raw+=c;if(raw.length>limit)throw Object.assign(new Error('too large'),{status:413});}
 if(raw.length>limit)throw Object.assign(new Error('too large'),{status:413});
 return raw?JSON.parse(raw):{};
}
const log=(o)=>{try{console.log(JSON.stringify({event:'live_talk',...o}));}catch{}};

// Used up and unreachable are different problems: the owner was told "today's
// budget is used up" for both.
function refuseHold(res,action,e){
 const used=e?.code==='budget'&&Boolean(e.which);
 log({action,status:used?429:503,which:e?.which||null,code:used?null:String(e?.code||'error').slice(0,40)});
 sendJson(res,used?429:503,used?{ok:false,reason:'budget',which:e.which}:{ok:false,reason:e?.code==='budget'?'budget-not-set':'budget-check'});
}

export async function handleLiveTalk(req,res,{env=process.env,store=redisPasskeyStore(redisEval),fetcher=fetch,service=withPilotService,reserve:talkReserve=createLiveBudget({env}),lessonReserve=createLiveBudget({env,own:LESSON_BUDGET}),isOwnerReq=ownerOnly,member=verifyMember,coaching,grade=gradeSpoken,minutes=createLiveMinutes({evalFn:redisEval}),background=keepGoing,feedback=feedbackStore(),sum=summarize,Socket=globalThis.WebSocket}={}){
 const action=new URL(req.url||'/','http://x').searchParams.get('action')||'';
 // Off for this deployment: say which check failed and on which branch, so the
 // owner can tell a wrong link from a setting (owner, Dec 15 2026). Reason codes
 // and the branch name only; never a secret, an env value or a budget figure.
 {const gate=voicePreviewGate(env,req);const talkOff=String(env.JEREMIAH_LIVE_TALK||'on').toLowerCase()==='off';
  if(!gate.enabled||talkOff){sendJson(res,404,{error:'Not found.',reasons:[...gate.reasons,...(talkOff?['talk-off']:[])],branch:String(env.VERCEL_GIT_COMMIT_REF||'')});return;}}
 if(req.method!=='POST'){sendJson(res,405,{error:'POST only.'});return;}
 const pk=await verifyOwnerPasskeySession(req,{env,store});
 const isOwner=isOwnerReq(req)||pk.owner,guest=isOwner?null:await member(req,{env});
 if(!isOwner&&!guest){sendJson(res,403,{ok:false,reason:'owner-only'});return;}
 // Who is asking, for the shared usage limits: the owner's passkey, or someone he invited.
 const pass=reserve=>pk.owner?{verifiedOwner:{secret:pk.secret,...(reserve?{reserve}:{})}}:guest?{verifiedOwner:{secret:guest.secret,id:guest.id,...(reserve?{reserve}:{})}}:{};
 let body;
 try{body=await readJson(req);}catch(e){sendJson(res,e.status===413?413:400,{ok:false,reason:'body'});return;}

 const reserve=body?.mode==='lesson'?lessonReserve:talkReserve;
 // Whose minutes these are. The owner's are counted, with no monthly limit. Someone he
 // invited has their own count and the minutes he gave them.
 // Telling him about the app is a favor, so it is counted apart from their minutes.
 const telling=body?.mode==='feedback',who=guest?'user:'+guest.id:'owner';
 const person=telling?who+':feedback':who,limit=guest?telling?MEMBER_LIMITS.feedbackSeconds:guest.minutes*60:null;
 const watch=(id,ends)=>background(closeWhenOver({minutes,id,ends,key:env.OPENAI_API_KEY,Socket,log}));
 if(action==='talk-minutes'){
  try{const u=await minutes.used(person);sendJson(res,200,{ok:true,...u,limit});}catch{sendJson(res,503,{ok:false,reason:'minutes-check'});}
  return;
 }
 if(action==='talk-feedback-list'||action==='talk-feedback-remove'){
  if(!isOwner){sendJson(res,403,{ok:false,reason:'owner-only'});return;}
  try{
   if(action==='talk-feedback-list')sendJson(res,200,{ok:true,items:await feedback.list()});
   else sendJson(res,200,{ok:true,removed:await feedback.remove(String(body?.id||'').slice(0,40))});
  }catch{sendJson(res,503,{ok:false,reason:'feedback-store'});}
  return;
 }
 if(action==='talk-feedback'){
  const hold=()=>talkReserve({costMicros:SUMMARY_HOLD_MICROS});
  await service(req,res,'teach',async()=>{
   try{const r=await takeFeedback(body,{by:guest?.name,store:feedback,sum:lines=>sum(lines,{env,fetcher})});log({action,notes:r.notes});sendJson(res,200,{ok:true,...r});}
   catch(e){log({action,status:e?.status||503});sendJson(res,e?.status||503,{ok:false,reason:e?.status===400?'empty':e?.status===409?'full':'feedback-store'});}
  },{exposeReason:true,...pass(hold)});
  return;
 }
 if(action==='talk-end'){
  let r;try{r=await minutes.end({person,id:body?.sessionId});}catch{sendJson(res,503,{ok:false,reason:'minutes-check'});return;}
  // Minutes given back must mean the call is really over.
  if(r.ok&&env.OPENAI_API_KEY)background(hangUp(body.sessionId,{key:env.OPENAI_API_KEY,Socket}));
  log({action,seconds:r.seconds});sendJson(res,200,{ok:r.ok,seconds:r.seconds});return;
 }
 // Another few minutes of an open Live call: hold a little more budget.
 if(action==='talk-extend'){
  try{await reserve({costMicros:TALK_DEFAULTS.extendReserveMicros});}
  catch(e){refuseHold(res,action,e);return;}
  let more=null;
  if(body?.sessionId){
   try{more=await minutes.more({person,id:body.sessionId});}catch{sendJson(res,503,{ok:false,reason:'minutes-check'});return;}
   if(!more.ok){sendJson(res,409,{ok:false,reason:'call-over'});return;}
   watch(body.sessionId,more.ends);
  }
  sendJson(res,200,{ok:true,everyMinutes:TALK_DEFAULTS.extendEveryMinutes,...(more?{secondsLeft:more.left}:{})});return;
 }
 if(action==='talk-tool'){
  const lesson=body?.mode==='lesson';
  if(body?.name==='read_passage'&&!lesson){const output=readPassage(body.arguments);log({action,passage:JSON.parse(output).passage||null});sendJson(res,200,{ok:true,output});return;}
  if(body?.name!=='read_standards'){sendJson(res,400,{ok:false,reason:'unknown-tool'});return;}
  const output=readStandards(body.arguments,lesson?{only:inLesson}:{});
  log({action,ids:(JSON.parse(output).standards||[]).map(s=>s.id)});
  sendJson(res,200,{ok:true,output});return;
 }
 // An answer to one of the lesson's own questions, for the lesson's own checker.
 if(action==='talk-grade'){
  const hold=async()=>{try{await lessonReserve({costMicros:GRADE_HOLD_MICROS});}catch(e){throw Object.assign(new Error('Usage limit'),{status:e?.which?429:503});}};
  await service(req,res,'teach',async()=>{
   try{const decision=await grade(body);log({action,move:body.moveId,verdict:decision.verdict,source:decision.source});sendJson(res,200,{ok:true,decision});}
   catch(e){log({action,status:e?.status||503});sendJson(res,e?.status===400?400:503,{ok:false,reason:e?.status===400?'answer':'unavailable'});}
  },{exposeReason:true,...pass(hold)});
  return;
 }
 if(action==='talk-check'){
  const r=checkSpoken(body?.text);
  if(!r.ok)log({action,issues:r.issues});
  sendJson(res,200,{ok:true,...r,verses:versesFor(body?.text,body?.read)});return;
 }
 if(action!=='talk-session'){sendJson(res,404,{error:'Not found.'});return;}

 const sdp=body?.sdp;
 if(typeof sdp!=='string'||sdp.length>65536||!/^v=0\r?\n/.test(sdp)||!/^m=audio /m.test(sdp)||!/^m=application /m.test(sdp)){sendJson(res,400,{ok:false,reason:'sdp'});return;}
 if(!env.OPENAI_API_KEY){sendJson(res,503,{ok:false,reason:'missing_api_key'});return;}
 let cfg;
 // 'practice' = Live practice (memorization only); 'lesson' = he leads lesson one;
 // anything else = Live talk.
 const mode=['practice','lesson','feedback'].includes(body?.mode)?body.mode:'talk';
 try{cfg=sessionConfig(env,{mode,verse:practiceVerse(body?.verse),continues:body?.continues===true,where:pageContext(body?.page,body?.chapter,body?.next),history:body?.history,voice:body?.voice,coached:['talk','lesson'].includes(mode)?await loadExamples(coaching):''});}catch(e){sendJson(res,503,{ok:false,reason:e.code||'config'});return;}
 await service(req,res,'live-voice',async()=>{
  // Hold the first few minutes against the Live budget before any provider call.
  try{await reserve({costMicros:TALK_DEFAULTS.startReserveMicros});}
  catch(e){refuseHold(res,action,e);return;}
  const longest=mode==='lesson'?LESSON_MINUTES:mode==='feedback'?FEEDBACK_MINUTES:TALK_DEFAULTS.maxMinutes;
  let held;
  try{held=await minutes.start({person,limit,cap:60*(body?.short===true?TALK_DEFAULTS.shortMinutes:longest)});}
  catch(e){const out=e?.code==='minutes';log({action,status:out?429:503,code:out?'minutes':'minutes-check'});sendJson(res,out?429:503,{ok:false,reason:out?'minutes':'minutes-check'});return;}
  const giveBack=()=>minutes.giveBack(held).catch(()=>{});
  let r,data;
  const open=async session=>{
   r=await fetcher('https://api.openai.com/v1/live/sessions',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({session,transport:{type:'webrtc',sdp}})});
   data=await r.json().catch(()=>null);
  };
  try{
   await open(cfg);
   // A helpful extra must never be the reason a call will not start.
   if(!r.ok&&cfg.speech_eagerness&&/speech_eagerness/.test(String(data?.error?.param||'')+' '+String(data?.error?.message||''))){
    log({action,note:'speech_eagerness refused'});
    delete cfg.speech_eagerness;await open(cfg);
   }
   if(!r.ok&&cfg.input&&r.status===400){
    log({action,note:'earlier conversation refused'});
    const {input:_,...plain}=cfg;await open(plain);
   }
  }catch{await giveBack();log({action,status:502,reason:'network'});sendJson(res,502,{ok:false,reason:'provider-unreachable'});return;}
  if(!r.ok||typeof data?.transport?.sdp!=='string'){
   await giveBack();
   // Provider error codes only (no content) so the owner can see what broke.
   const code=typeof data?.error?.code==='string'?data.error.code.slice(0,60):null;
   const param=typeof data?.error?.param==='string'?data.error.param.slice(0,80):null;
   log({action,status:r.status,code,param});
   sendJson(res,502,{ok:false,reason:'provider-refused',providerStatus:r.status,code,param});return;
  }
  // A call that cannot be counted is not left running.
  const id=data.session?.id;
  try{watch(id,await minutes.open(held,id));}
  catch{await giveBack();if(id)background(hangUp(id,{key:env.OPENAI_API_KEY,Socket}));log({action,status:503,code:'minutes-check'});sendJson(res,503,{ok:false,reason:'minutes-check'});return;}
  log({action,status:200,mode,model:cfg.model,voice:cfg.audio.output.voice});
  sendJson(res,200,{ok:true,sdp:data.transport.sdp,sessionId:id,secondsLeft:held.left,maxMinutes:longest,extendEveryMinutes:TALK_DEFAULTS.extendEveryMinutes});
 },{exposeReason:true,...pass()});
}
