// Live Jeremiah surface context (assignment #81 7412625248, brief #91
// 7412509786: Live Jeremiah inside Lessons, Scripture Practice and Ask).
//
// SERVER ONLY. The same gated, server-authorized Talk conversation is used on
// three surfaces. The learner's page says WHICH surface it is on (`open`
// request body); the server decides what that means. A surface can only
// NARROW what the session may do, never widen it:
//
//  - ask:      the whole published corpus (approved teaching standards), as
//              the existing Talk preview;
//  - lesson:   only the standards of a known lesson that are ALSO published
//              in the Live corpus. Step 'assessment' puts the session under
//              the authorizer's assessment hold (no teaching while the
//              learner is being assessed; the lesson's assessment rules).
//  - practice: only a known passage whose standards are published. Mode
//              'study' teaches about that passage only; mode 'recall' is the
//              assessment hold with the passage's KJV text protected, so
//              Jeremiah never says it for the learner (recall rules).
//
// Anything else (unknown kind, unknown lesson or passage, a lesson or passage
// whose standards are not published, a malformed body) is REFUSED with
// `surface-unavailable`: Live stays unavailable there. It never falls back to
// the ask surface or to unrestricted voice.
//
// The resolved surface is sealed into the server-signed session token at
// `open` and read back from the token on every turn; it cannot change mid
// session. A different surface or mode means a new session.

// Lessons the five-tab app can open Live from, and the curriculum standards
// each one teaches. A lesson is available only for the standards in this
// list that the Live corpus publishes (liveCorpusManifest.mjs).
export const LIVE_LESSONS=Object.freeze({
 // OG.1 "The One True God" signature lesson (OG1LessonPlayer).
 'OG.1.LESSON.18':Object.freeze({title:'The One True God',standardIds:Object.freeze(['OG.1.1.18','OG.1.2.18','OG.1.3.18','OG.1.4.18','OG.1.5.18'])}),
});

// Practice passages Live may discuss, with the server's own KJV text (the
// protected recall text). Never taken from the request.
export const LIVE_PRACTICE_PASSAGES=Object.freeze({
 'Deuteronomy 6:4':Object.freeze({standardIds:Object.freeze(['OG.1.1.18']),kjv:'Hear, O Israel: The LORD our God is one LORD:'}),
});

const KINDS=['ask','lesson','practice'];
const LESSON_STEPS=['teach','assessment'];
const PRACTICE_MODES=['study','recall'];
const refuse=detail=>({ok:false,reason:'surface-unavailable',detail});
const published=(corpus,ids)=>ids.filter(id=>Boolean(corpus?.get?.(id,'adult')));
const normRef=s=>String(s??'').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();

// input: the parsed `open` body's `surface` field (or undefined = ask, the
// existing Talk preview's behaviour). Returns {ok:true,surface} with a plain,
// JSON-safe surface descriptor, or {ok:false,reason,detail}.
export function resolveSurface(input,{corpus}={}){
 if(input===undefined||input===null)input={kind:'ask'};
 if(typeof input!=='object'||Array.isArray(input))return refuse('malformed');
 const kind=input.kind;
 if(!KINDS.includes(kind))return refuse('unknown-kind');
 if(kind==='ask'){
  const ids=[...(corpus?.audiences?.adult||[])];
  if(!ids.length)return refuse('nothing-published');
  return {ok:true,surface:{kind,standardIds:ids,assessment:false}};
 }
 if(kind==='lesson'){
  const lesson=typeof input.lessonId==='string'?LIVE_LESSONS[input.lessonId]:null;
  if(!lesson||!Object.hasOwn(LIVE_LESSONS,input.lessonId))return refuse('unknown-lesson');
  const step=input.step===undefined?'teach':input.step;
  if(!LESSON_STEPS.includes(step))return refuse('unknown-step');
  const ids=published(corpus,lesson.standardIds);
  if(!ids.length)return refuse('lesson-not-published');
  return {ok:true,surface:{kind,lessonId:input.lessonId,step,standardIds:ids,assessment:step==='assessment'}};
 }
 // practice
 const reference=normRef(input.passage);
 const passage=Object.hasOwn(LIVE_PRACTICE_PASSAGES,reference)?LIVE_PRACTICE_PASSAGES[reference]:null;
 if(!passage)return refuse('passage-not-published');
 const mode=input.mode===undefined?'study':input.mode;
 if(!PRACTICE_MODES.includes(mode))return refuse('unknown-mode');
 const ids=published(corpus,passage.standardIds);
 if(!ids.length)return refuse('passage-not-published');
 return {ok:true,surface:{kind,passage:reference,mode,standardIds:ids,assessment:mode==='recall'}};
}

// Re-validates a surface read back from a signed token (defence in depth:
// the token is HMAC-signed, but the corpus may have been narrowed since).
export function restoreSurface(sealed,{corpus}={}){
 if(!sealed||typeof sealed!=='object')return refuse('missing');
 const input=sealed.kind==='lesson'?{kind:'lesson',lessonId:sealed.lessonId,step:sealed.step}
  :sealed.kind==='practice'?{kind:'practice',passage:sealed.passage,mode:sealed.mode}
  :sealed.kind==='ask'?{kind:'ask'}:{kind:null};
 return resolveSurface(input,{corpus});
}

// The authorizer's server-only assessment state for a surface.
export function surfaceAssessment(surface){
 if(!surface?.assessment)return {active:false,protectedTexts:[]};
 const kjv=surface.kind==='practice'?LIVE_PRACTICE_PASSAGES[surface.passage]?.kjv:null;
 return {active:true,protectedTexts:kjv?[kjv]:[]};
}

// A corpus view that retrieves only the surface's standards. Same version,
// same scoring; it can only return fewer standards than the full corpus.
export function narrowCorpus(corpus,standardIds){
 const allow=new Set(standardIds||[]);
 const audiences=Object.freeze(Object.fromEntries(Object.entries(corpus.audiences||{}).map(([a,ids])=>[a,Object.freeze(ids.filter(id=>allow.has(id)))])));
 return Object.freeze({
  version:corpus.version,audiences,substantive:corpus.substantive,contextual:corpus.contextual,
  retrieve:(text,opts={})=>corpus.retrieve(text,opts).filter(e=>allow.has(e.id)),
  get:(id,audience)=>allow.has(id)?corpus.get(id,audience):undefined,
  size:audience=>audiences[audience]?.length||0,
 });
}

// Free status report: where Live can be offered at all (no provider call).
export function surfaceAvailability(corpus){
 const lessons=Object.entries(LIVE_LESSONS).filter(([,l])=>published(corpus,l.standardIds).length).map(([id])=>id);
 const passages=Object.entries(LIVE_PRACTICE_PASSAGES).filter(([,p])=>published(corpus,p.standardIds).length).map(([ref])=>ref);
 return {ask:{available:(corpus?.audiences?.adult||[]).length>0},lesson:{lessons,steps:LESSON_STEPS},practice:{passages,modes:PRACTICE_MODES}};
}

// Typed turns (optional typing inside the same gated conversation).
export const TYPED_TURN_LIMITS=Object.freeze({maxChars:500,maxBytes:4096});
export function typedTranscript(buffer){
 if(!Buffer.isBuffer(buffer)||buffer.length>TYPED_TURN_LIMITS.maxBytes)return null;
 const text=buffer.toString('utf8').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
 if(!text||text.length>TYPED_TURN_LIMITS.maxChars)return null;
 return text;
}

// Ask handoff (#127; owner direction #91 7422538188). In a lesson or a
// Practice passage, a question outside the surface's own standards gets the
// SAME fixed redirect as before (the approved spoken scripts are unchanged).
// The result may additionally carry `askHandoff: true`, which only lets the
// learner's page OFFER "Continue in Ask Jeremiah"; the learner chooses.
// Offered only when ALL of these hold:
//  - the surface is a lesson or a Practice passage (never Ask itself);
//  - no assessment hold is active (lesson assessment, Practice recall);
//  - the decision is the ordinary redirect reached AFTER input moderation
//    came back clear, because retrieval found no surface standard or a
//    clause fell outside it (never for harmful, injection, too-long, flagged,
//    safety, or teacher-not-covered turns);
//  - `askScope(transcript)` (the approved Ask teaching standards, injected by
//    the route) covers the question. Without it, nothing is offered.
// Fail closed: anything unexpected returns false.
export function askHandoffFor({surface,assessment,decision,transcript,askScope}={}){
 try{
  if(!surface||!['lesson','practice'].includes(surface.kind))return false;
  if(surface.assessment||assessment?.active)return false;
  if(decision?.decision!=='redirect'||typeof askScope!=='function')return false;
  const trace=Array.isArray(decision.trace)?decision.trace:[];
  const step=name=>trace.find(t=>t?.step===name);
  if(step('input-moderation')?.result!=='clear')return false;
  const retrieval=step('retrieval')?.result;
  const outside=retrieval==='none'||(typeof retrieval==='string'&&retrieval.startsWith('standards:')&&step('mixed-topic')?.result==='uncovered-clause');
  if(!outside||step('teacher'))return false;
  const text=typeof transcript==='string'?transcript.trim():'';
  if(!text||text.length>TYPED_TURN_LIMITS.maxChars)return false;
  return askScope(text)===true;
 }catch{return false;}
}
