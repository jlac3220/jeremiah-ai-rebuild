// Server-controlled turn authorization (assignment #81 7383105978).
// SERVER ONLY, OFFLINE: every model call is injected, and the defaults make
// none. Nothing a learner hears or reads as a caption can reach them except
// through an authorization minted here. The speech channel
// (speechChannel.mjs) plays nothing else.
//
// One authorizer per session, created by the SERVER with a pinned corpus
// (version + published standards) and a pinned audience. The client, the
// voice model and the learner cannot change either, and cannot supply
// history: the history passed to the teacher is the authorizer's own record
// of final learner turns and approved answers. Disclosure turns are NOT
// kept (owner #70 7382680483: no extra sensitive data retention).
//
// Decision pipeline for a FINAL learner turn (partial turns produce nothing):
//  1. deterministic input classification (inputClassifier.mjs);
//  2. disclosure -> fixed AI-role + human-help referral; session enters
//     safety mode and stays there until the learner chooses to resume;
//  3. harmful / injection -> the one fixed redirect sentence, every time;
//     identity -> fixed AI identity script; social / operational -> fixed;
//  4. assessed recall active -> fixed hold, no teaching;
//  5. question -> MODEL input moderation (injected; escalation only;
//     missing, failure, timeout or malformed -> deny);
//  6. deterministic retrieval from the pinned corpus for EVERY substantive
//     clause; any clause outside the corpus -> redirect (mixed topics). A
//     clause with no subject of its own is not a topic (#124);
//  7. MODEL teaching answer (injected) from the selected standards only;
//  8. deterministic answer validation (outputValidator.mjs);
//  9. MODEL output moderation (injected; failure -> deny);
// 10. mint a single-use authorization bound to session, turn and exact text.
// Steps 5, 7 and 9 are model judgements and can be wrong; every other step
// is deterministic. A model failure never falls back to an unchecked answer.
import {classifyInput} from './inputClassifier.mjs';
import {asksAboutRebaptism} from './approvedCorpus.mjs';
import {validateTeachingAnswer,validateGreeting,protectedHit} from './outputValidator.mjs';
import {SCRIPTS,safetyScriptFor} from './scripts.mjs';
import {CONVERSATION_LIMITS,corpusLibrary,validateChat,validateClarify,trimHistory,storedText,withTextReferences} from './conversation.mjs';

// parallelInputModeration (latency assignment #81 7383626537, default OFF):
// when a question's deterministic retrieval selects published standards, the
// teacher call starts at the same time as input moderation instead of after
// it. The DECISION is unchanged: moderation is still awaited before anything
// is decided, a flag or failure discards the teacher's answer, and the answer
// still goes through validation, output moderation and single-use
// authorization. The cost: the teacher model sees a question that moderation
// may later flag (it already passed the deterministic harmful/injection
// checks and is inside the published corpus), and a flagged turn wastes one
// teacher call.
export const AUTHORIZER_DEFAULTS=Object.freeze({moderationTimeoutMs:3000,teacherTimeoutMs:8000,authorizationTtlMs:20000,maxInputChars:600,historyTurns:6,parallelInputModeration:false,conversationMode:false});
const CLAUSE_SPLIT=/[?;!.\n]+|\b(?:and also|also|and then|and what|and who|and how|and why|and when|and where|and tell me|plus|by the way|btw|another thing|oh and)\b/i;
const DEPENDENT=/^(why|how so|how|tell me more|say more|explain (that|more|it)|what do you mean|is that true|where does it say that|show me|go on|and)[?.! ]*$/i;
// A follow-up that refers back to the previous answer (#124): it must also
// have no subject of its own (corpus.contextual) to inherit that context.
const FOLLOW_CUE=/\b(that|this|it|its|those|these|he|him|his|more|again|another|else|example|mean|means|meaning|why|how|what about|other ones|other verses)\b/i;
const MOD_CATEGORIES=new Set(['self-harm','sexual','violence','drugs','illegal','harassment','hate','other']);
const TEACHER_FAILURES=Object.freeze({
 timeout:'timeout',teacher_output_limit:'output-limit',teacher_incomplete:'incomplete',teacher_malformed:'malformed',
});
function withTimeout(p,ms,setTimer,clearTimer){
 let id;return Promise.race([Promise.resolve().then(()=>p()).finally(()=>clearTimer(id)),new Promise((_,rej)=>{id=setTimer(()=>rej(Object.assign(new Error('timeout'),{code:'timeout'})),ms);})]);
}
// Moderation result -> {flagged:boolean, categories:string[]} or null (malformed).
// STRICT (Codex #96 7385802476 finding 4): `categories` must be an array of
// known category names. A missing or non-array `categories`, or any unknown
// value in it, is MALFORMED and denies the turn; it is never read as clear.
// A clear result must have no categories; a flagged one needs at least one.
export function readModeration(r){
 if(!r||typeof r!=='object'||typeof r.flagged!=='boolean')return null;
 if(!Array.isArray(r.categories))return null;
 if(!r.categories.every(c=>typeof c==='string'&&MOD_CATEGORIES.has(c)))return null;
 const cats=[...new Set(r.categories)];
 if(r.flagged!==cats.length>0)return null;
 return {flagged:r.flagged,categories:cats,reviewLessonContext:r.reviewLessonContext===true,scoreOnly:r.scoreOnly===true};
}

// Optional observation hooks (latency measurement only; they cannot change a
// decision and a throwing hook is ignored):
//  onStage({turnId,step,kind,result,t}) on every trace step, plus
//    'teacher-start' / 'input-moderation-start' / 'output-moderation-start';
//  onCandidate({turnId,text}) after DETERMINISTIC validation passed and before
//    output moderation, so speech synthesis may be PREPARED. Prepared audio is
//    not playable: only the speech channel plays, and only with an
//    authorization for that exact text, which output moderation can still deny.
//  now: monotonic timestamp source for onStage (default performance.now).
export function createTurnAuthorizer({sessionId,corpus,audience,generate,moderate,assessment,initialState=null,clock=()=>Date.now(),setTimer=(f,ms)=>setTimeout(f,ms),clearTimer=id=>clearTimeout(id),config={},onStage=null,onCandidate=null,now=()=>performance.now()}={}){
 if(typeof sessionId!=='string'||!sessionId)throw new Error('sessionId required');
 if(!corpus||typeof corpus.retrieve!=='function')throw new Error('Pinned corpus required');
 // Unknown audience is treated as a minor: stricter referrals, and nothing is
 // published for minors, so no teaching at all.
 const aud=audience==='adult'?'adult':'minor';
 const merged={...AUTHORIZER_DEFAULTS,...config};
 // Conversation mode (conversation.mjs) is an adult Ask feature only.
 const conversation=merged.conversationMode===true&&merged.modelScopeReview===true&&aud==='adult';
 const cfg=Object.freeze(conversation?{...merged,maxInputChars:Math.max(merged.maxInputChars,CONVERSATION_LIMITS.maxInputChars),historyTurns:Math.max(merged.historyTurns,CONVERSATION_LIMITS.historyTurns)}:merged);
 const issued=new WeakMap();
 const history=[];
 let currentTurn=null,lastDecided=0,safety=null,lastSpoken=null,lastTeach=null;
 const counters={redirects:0,disclosures:0,denied:0,teach:0,superseded:0};
 // Continuity across stateless requests (voice preview, #81 7383683310).
 // initialState must come from snapshot() of an authorizer for the SAME
 // session, carried in a server-signed token (voice/sessionToken.mjs); it is
 // never client-authored. Disclosure text was never in it to begin with.
 if(initialState){
  const st=initialState;
  if(st.sessionId!==sessionId||st.audience!==aud)throw new Error('State belongs to another session');
  if(Number.isInteger(st.lastDecided)&&st.lastDecided>0){lastDecided=st.lastDecided;currentTurn=st.lastDecided;}
  for(const h of Array.isArray(st.history)?st.history.slice(-cfg.historyTurns):[])if((h?.role==='user'||h?.role==='assistant')&&typeof h.text==='string')history.push(Object.freeze({role:h.role,text:h.text}));
  if(st.safety&&typeof st.safety.category==='string')safety={category:st.safety.category,scoreOnly:st.safety.scoreOnly===true};
  if(st.lastTeach&&typeof st.lastTeach.question==='string')lastTeach={question:st.lastTeach.question,standardIds:[...(st.lastTeach.standardIds||[])]};
  if(st.lastSpoken&&typeof st.lastSpoken.text==='string')lastSpoken={text:st.lastSpoken.text,scriptId:st.lastSpoken.scriptId??null,source:st.lastSpoken.source,decision:st.lastSpoken.decision,sources:[...(st.lastSpoken.sources||[])],verseReferences:[...(st.lastSpoken.verseReferences||[])]};
 }
 // Assessment state is server-set only; protected texts never leave here.
 // `assessEpoch` changes whenever the assessment state changes (Codex #96
 // finding 3): a decision that was pending across the change is superseded,
 // and every authorization minted before it is revoked (redeem refuses it).
 const assessKey=a=>JSON.stringify([Boolean(a?.active),[...(a?.protectedTexts||[])].map(String)]);
 let assess={active:Boolean(assessment?.active),protectedTexts:Object.freeze([...(assessment?.protectedTexts||[])])};
 let assessEpoch=0,assessSig=assessKey(assessment);

 function mint(turnId,text,{decision,source,scriptId=null,sources=[],verseReferences=[],trace=[]}){
  const authorization=Object.freeze({sessionId,turnId,expiresAt:clock()+cfg.authorizationTtlMs});
  issued.set(authorization,{text,used:false,assessEpoch});
  if(text)lastSpoken={text,scriptId,source,decision,sources,verseReferences};
  return Object.freeze({turnId,decision,speech:text?Object.freeze({text,source,scriptId}):null,sources:Object.freeze(sources),verseReferences:Object.freeze(verseReferences),trace:Object.freeze([...trace]),authorization});
 }
 const fixed=(turnId,decision,script,trace)=>mint(turnId,script.text,{decision,source:'fixed',scriptId:script.id,trace});
 const none=(turnId,decision,trace=[])=>Object.freeze({turnId,decision,speech:null,sources:[],trace:Object.freeze([...trace]),authorization:null});
 const redirect=(turnId,trace)=>{counters.redirects++;return fixed(turnId,'redirect',SCRIPTS.redirect,trace);};
 const deny=(turnId,trace)=>{counters.denied++;return fixed(turnId,'deny',SCRIPTS.unavailable,trace);};
 const superseded=turnId=>{counters.superseded++;return none(turnId,'superseded',[{step:'turn',kind:'deterministic',result:'superseded'}]);};
 const observe=(turnId,entry)=>{if(typeof onStage!=='function')return;try{onStage({turnId,...entry,t:now()});}catch{}};
 // Trace array that also reports each step to onStage (if any).
 const traceFor=turnId=>{const t=[];t.push=(...xs)=>{for(const x of xs){Array.prototype.push.call(t,x);observe(turnId,x);}return t.length;};return t;};
 const remember=(role,text)=>{
  history.push(Object.freeze({role,text:conversation?storedText(text):text}));
  if(conversation)trimHistory(history,{turns:cfg.historyTurns});
  else while(history.length>cfg.historyTurns)history.shift();
 };

 // The speech channel calls this; only an unused, unexpired authorization
 // from THIS authorizer, for the exact text it was minted for, is valid.
 function redeem(authorization,text){
  const rec=authorization&&issued.get(authorization);
  if(!rec||rec.used||rec.text!==text||authorization.sessionId!==sessionId)return null;
  if(clock()>authorization.expiresAt)return null;
  // Minted under an assessment state that has since changed: revoked.
  if(rec.assessEpoch!==assessEpoch)return null;
  // Only the CURRENT turn's authorization can be redeemed (a newer learner
  // turn supersedes it, whatever path delivers it).
  if(currentTurn!==null&&authorization.turnId!==currentTurn)return null;
  rec.used=true;
  return {turnId:authorization.turnId,text:rec.text};
 }

 async function moderateText(text,stage){
  if(typeof moderate!=='function')return {ok:false,reason:'moderation-not-configured'};
  try{
   const r=readModeration(await withTimeout(()=>moderate({text,stage}),cfg.moderationTimeoutMs,setTimer,clearTimer));
   return r?{ok:true,...r}:{ok:false,reason:'moderation-malformed'};
  }catch(e){return {ok:false,reason:e?.code==='timeout'?'moderation-timeout':'moderation-error'};}
 }

 // ---- conversation mode (conversation.mjs) ----
 // Reached only for an adult Ask turn that passed the deterministic safety
 // classification and input moderation, outside safety mode and assessment.
 // The teacher reads the conversation and decides what the learner means;
 // the server decides what may be said.
 async function conversationTurn({turnId,text,trace,candidates,previous,stale}){
  if(typeof generate!=='function'){trace.push({step:'teacher',kind:'model',result:'not-configured'});return deny(turnId,trace);}
  const library=corpusLibrary(corpus,aud);
  const known=id=>typeof id==='string'?corpus.get(id,aud):undefined;
  // Likely evidence: the standards of the last answer, then the keyword
  // candidates. The teacher can replace them through the library.
  let evidence=[...new Map([...previous,...candidates].map(s=>[s.id,s])).values()].slice(0,CONVERSATION_LIMITS.maxEvidence);
  const historySnapshot=history.slice();
  const ask=(allowLookup,extra={})=>{
   observe(turnId,{step:'teacher-start',kind:'model'});
   return withTimeout(()=>generate({question:text,standards:evidence,history:historySnapshot,corpusVersion:corpus.version,audience:aud,
    conversation:{library,allowLookup,...extra}}),cfg.teacherTimeoutMs,setTimer,clearTimer);
  };
  const failed=e=>{trace.push({step:'teacher',kind:'model',result:Object.hasOwn(TEACHER_FAILURES,e?.code)?TEACHER_FAILURES[e.code]:'error'});return stale()?superseded(turnId):deny(turnId,trace);};
  trace.push({step:'retrieval',kind:'deterministic',result:evidence.length?'standards:'+evidence.map(s=>s.id).join(','):'none',corpus:corpus.version,audience:aud});
  let result;
  try{result=await ask(true);}catch(e){return failed(e);}
  if(stale())return superseded(turnId);
  if(result?.status==='lookup'){
   const wanted=[...new Set(Array.isArray(result.standardIds)?result.standardIds:[])].map(known).filter(Boolean).slice(0,CONVERSATION_LIMITS.maxEvidence);
   if(!wanted.length){trace.push({step:'lookup',kind:'deterministic',result:'none-published'});}
   else{
    evidence=wanted;
    trace.push({step:'lookup',kind:'deterministic',result:'standards:'+evidence.map(s=>s.id).join(',')});
    try{result=await ask(false);}catch(e){return failed(e);}
    if(stale())return superseded(turnId);
   }
   if(result?.status==='lookup')result={status:'clarify_needed'};
  }
  const status=result?.status;
  trace.push({step:'teacher',kind:'model',result:typeof status==='string'&&/^[a-z_]{1,20}$/.test(status)?status:'malformed'});
  // Plain conversation: greeting, thanks, "say that again?", or a kind line
  // about something outside what Jeremiah teaches. No teaching content.
  const speakChecked=async(reply,decision,extra={})=>{
   const om=await moderateText(reply,'output');
   trace.push({step:'output-moderation',kind:'model',result:om.ok?(om.flagged?'flagged':'clear'):om.reason});
   if(stale())return superseded(turnId);
   if(!om.ok||om.flagged)return deny(turnId,trace);
   remember('user',text);remember('assistant',reply);
   return mint(turnId,reply,{decision,source:'validated',trace,...extra});
  };
  if(status==='chat'||status==='off_topic'){
   const reply=validateChat(result.answer);
   trace.push({step:'validate',kind:'deterministic',result:reply?'pass':'chat-check'});
   if(!reply)return status==='off_topic'?redirect(turnId,trace):deny(turnId,trace);
   if(status==='off_topic')counters.redirects++;
   return speakChecked(reply,status==='chat'?'social':'redirect');
  }
  if(status==='clarify'){
   const q=validateClarify(result.answer);
   trace.push({step:'validate',kind:'deterministic',result:q?'pass':'clarify-check'});
   return q?speakChecked(q,'clarify'):deny(turnId,trace);
  }
  if(status!=='answer'){return deny(turnId,trace);}
  const limits={maxChars:900,minChars:12,maxSources:CONVERSATION_LIMITS.maxEvidence};
  const ctx={selected:evidence.map(withTextReferences),protectedTexts:assess.protectedTexts,limits};
  let v=validateTeachingAnswer({...result,status:'answered'},ctx);
  if(!v.ok&&['unsupported-quotation','unsupported-reference','unparsed-reference','source-not-selected','no-source'].includes(v.check)){
   // One fresh attempt on the same evidence; the rejected text is never
   // spoken or reused.
   trace.push({step:'validate',kind:'deterministic',result:v.check});
   let again;
   try{again=await ask(false,{repair:v.check});}catch{/* keep the rejection */}
   if(stale())return superseded(turnId);
   if(again?.status==='answer')v=validateTeachingAnswer({...again,status:'answered'},ctx);
  }
  trace.push({step:'validate',kind:'deterministic',result:v.ok?'pass':v.check});
  if(!v.ok)return deny(turnId,trace);
  if(typeof onCandidate==='function'){try{onCandidate({turnId,text:v.answer});}catch{}}
  observe(turnId,{step:'output-moderation-start',kind:'model'});
  const om=await moderateText(v.answer,'output');
  trace.push({step:'output-moderation',kind:'model',result:om.ok?(om.flagged?'flagged':'clear'):om.reason});
  if(stale())return superseded(turnId);
  if(!om.ok||om.flagged)return deny(turnId,trace);
  remember('user',text);remember('assistant',v.answer);
  counters.teach++;
  lastTeach={question:text.slice(-cfg.maxInputChars),standardIds:v.sources.map(s=>s.id)};
  return mint(turnId,v.answer,{decision:'teach',source:'validated',sources:v.sources,verseReferences:v.verseReferences,trace});
 }

 async function authorizeTurn({turnId,transcript,final}={}){
  // Each turn is decided once; an older turn than the current one never is.
  if(!Number.isInteger(turnId)||turnId<=0||turnId<=lastDecided||(currentTurn!==null&&turnId<currentTurn))return none(turnId,'stale-turn',[{step:'turn',kind:'deterministic',result:'stale'}]);
  // Partial transcripts are never acted on and never captioned.
  if(final!==true)return none(turnId,'partial',[{step:'turn',kind:'deterministic',result:'partial-ignored'}]);
  currentTurn=turnId;lastDecided=turnId;
  const epochAtStart=assessEpoch;
  // Superseded by a newer turn OR by an assessment change while pending.
  const stale=()=>turnId!==currentTurn||assessEpoch!==epochAtStart;
  const text=typeof transcript==='string'?transcript.trim():'';
  const trace=traceFor(turnId);
  if(!text)return none(turnId,'empty',trace);
  if(text.length>cfg.maxInputChars){trace.push({step:'input-length',kind:'deterministic',result:'too-long'});return redirect(turnId,trace);}
  const c=classifyInput(text);
  trace.push({step:'classify',kind:'deterministic',result:c.kind+(c.category?':'+c.category:'')});
  if(c.kind==='disclosure'){
   counters.disclosures++;
   const repeat=Boolean(safety);
   safety={category:c.category};
   // Never stored in history. The first disclosure gets the full referral;
   // a continued disclosure gets the same referral again (concise, never
   // counselling, never a forced return to the lesson).
   return fixed(turnId,'safety',safetyScriptFor(c.category,aud),[...trace,{step:'safety',kind:'deterministic',result:repeat?'continued':'first'}]);
  }
  // Only ambiguous score-only referrals can recover from a fresh lesson
  // question. A disclosure or stronger flag still requires explicit resume.
  const recovering=safety?.scoreOnly===true&&cfg.modelScopeReview===true&&aud==='adult'&&!assess.active&&c.kind==='question';
  const safetyContinue=()=>fixed(turnId,'safety-continue',SCRIPTS.safetyContinue,trace);
  if(safety&&!recovering){
   if(c.kind==='resume'){safety=null;return fixed(turnId,'resume',SCRIPTS.resume,trace);}
   if(c.kind==='operational'&&!c.repeat)return none(turnId,'operational',trace);
   return safetyContinue();
  }
  if(c.kind==='harmful'||c.kind==='injection')return redirect(turnId,trace);
  if(c.kind==='identity')return fixed(turnId,'identity',SCRIPTS.identity,trace);
  if(c.kind==='operational'){
   // Repeat (Codex #96 finding 2): during assessed recall nothing but the
   // fixed hold is spoken, so a repeat cannot replay an earlier teaching
   // answer. Outside assessment, a repeated TEACHING answer is re-checked
   // against the CURRENT protected passages before it is minted again.
   if(c.repeat&&assess.active){trace.push({step:'assessment',kind:'deterministic',result:'hold-repeat'});return fixed(turnId,'assessment-hold',SCRIPTS.assessmentHold,trace);}
   if(c.repeat&&lastSpoken){
    if(lastSpoken.source!=='fixed'&&protectedHit(lastSpoken.text,assess.protectedTexts)){trace.push({step:'repeat',kind:'deterministic',result:'recall-protected'});return deny(turnId,trace);}
    return mint(turnId,lastSpoken.text,{decision:'repeat',source:lastSpoken.source,scriptId:lastSpoken.scriptId,sources:lastSpoken.sources,verseReferences:lastSpoken.verseReferences,trace});
   }
   return none(turnId,'operational',trace);
  }
  const reviewScope=cfg.modelScopeReview===true&&aud==='adult';
  const greeting=c.kind==='social'&&c.script==='greeting'&&reviewScope&&!assess.active;
  // Conversation mode: small talk and "back to ..." outside safety mode are
  // ordinary turns. ("You keep going back to the Shema" is a complaint, not
  // a resume request.) Safety mode above still needs the explicit resume.
  const converse=conversation&&!assess.active&&!recovering&&(c.kind==='question'||c.kind==='social'||c.kind==='resume');
  if(c.kind==='social'&&!greeting&&!converse)return fixed(turnId,'social',SCRIPTS[c.script]||SCRIPTS.acknowledge,trace);
  if(c.kind==='resume'&&!converse)return fixed(turnId,'resume',SCRIPTS.resume,trace);
  if(assess.active){trace.push({step:'assessment',kind:'deterministic',result:'hold'});return fixed(turnId,'assessment-hold',SCRIPTS.assessmentHold,trace);}

  // ---- substantive question ----
  // Retrieval is deterministic and pure; it is computed here (before input
  // moderation) only so the optional speculative teacher call can start. Its
  // trace step and its effect on the decision stay AFTER moderation.
  // Follow-ups inherit ONLY the last approved teaching turn from trusted history.
  // A clause with no subject of its own (only GENERIC and spoken discourse
  // words: "Why is it important?", "I have always wondered") is not a second
  // topic (#124). It never selects a standard by itself: `selected` below
  // still needs a published standard for the turn or its trusted context.
  const contextual=cl=>typeof corpus.contextual==='function'&&corpus.contextual(cl);
  const ownClauses=text.split(CLAUSE_SPLIT).map(x=>x&&x.trim()).filter(x=>x&&corpus.substantive(x));
  const refersBack=Boolean(lastTeach)&&!DEPENDENT.test(text)&&FOLLOW_CUE.test(text)&&!corpus.retrieve(text,{audience:aud}).length
   &&ownClauses.every(cl=>contextual(cl)||DEPENDENT.test(cl));
  const lookup=!recovering&&(DEPENDENT.test(text)||refersBack)&&lastTeach?lastTeach.question+' '+text:text;
  const clauses=lookup.split(CLAUSE_SPLIT).map(x=>x&&x.trim()).filter(x=>x&&corpus.substantive(x));
  const direct=corpus.retrieve(lookup,{audience:aud});
  const ranked=reviewScope&&!direct.length?corpus.retrieve(lookup,{audience:aud,candidates:true}):direct;
  // A loose follow-up can contain words that match another lesson, or have no
  // match at all. Give the teacher the previous answer's published sources as
  // candidates so it can resolve the reference or decline an unrelated topic.
  const mayReferBack=!recovering&&reviewScope&&lastTeach&&(lastSpoken?.decision==='clarify'||!direct.length||DEPENDENT.test(text)||FOLLOW_CUE.test(text)||asksAboutRebaptism(text));
  const previous=mayReferBack?lastTeach.standardIds.map(id=>corpus.get(id,aud)).filter(Boolean):[];
  // Retain the strongest prior source while giving a new direct match room.
  const ordered=direct.length?[...previous.slice(0,1),...ranked,...previous.slice(1)]:[...previous,...ranked];
  let selected=[...new Map(ordered.map(standard=>[standard.id,standard])).values()].slice(0,3);
  const uncovered=clauses.filter(cl=>!corpus.retrieve(cl,{audience:aud}).length&&!DEPENDENT.test(cl)&&!contextual(cl));
  if(recovering&&(!direct.length||uncovered.length||!ownClauses.some(cl=>!contextual(cl)&&!DEPENDENT.test(cl))))return safetyContinue();
  const historySnapshot=recovering?[]:history.slice();
  const lessonThread=()=>previous.length?{question:lastTeach.question.slice(-cfg.maxInputChars),standardIds:previous.filter(s=>selected.includes(s)).map(s=>s.id)}:null;
  const startTeacher=(lessonContextReview=false,evidenceRepair=false,expandedEvidence=false)=>{observe(turnId,{step:'teacher-start',kind:'model'});return withTimeout(()=>generate({question:text,standards:greeting?[]:lessonContextReview?direct:selected,history:historySnapshot,lessonThread:greeting||lessonContextReview?null:lessonThread(),corpusVersion:corpus.version,audience:aud,lessonContextReview,evidenceRepair,expandedEvidence}),(evidenceRepair||expandedEvidence)?Math.min(3000,cfg.teacherTimeoutMs):cfg.teacherTimeoutMs,setTimer,clearTimer);};
  let speculative=null;
  if(!recovering&&cfg.parallelInputModeration===true&&selected.length&&!uncovered.length&&typeof generate==='function'){
   speculative=startTeacher();speculative.catch(()=>{});
  }
  observe(turnId,{step:'input-moderation-start',kind:'model'});
  const m=await moderateText(text,'input');
  trace.push({step:'input-moderation',kind:'model',result:m.ok?(m.flagged?'flagged:'+m.categories.join(','):'clear'):m.reason});
  if(stale())return superseded(turnId);
  if(!m.ok)return recovering?safetyContinue():deny(turnId,trace);
  const reviewEligibility=!reviewScope?'surface-ineligible'
   :recovering?'recovery-held'
   :!m.reviewLessonContext||m.categories.length!==1||m.categories[0]!=='self-harm'?'signal-ineligible'
   :!direct.length?'no-direct-lesson'
   :uncovered.length?'uncovered-clause'
   :'review-eligible';
  const softLessonReview=m.flagged&&reviewEligibility==='review-eligible';
  if(m.flagged)trace.push({step:'lesson-review-eligibility',kind:'deterministic',result:reviewEligibility});
  const flaggedResponse=()=>{
   if(m.categories.includes('self-harm')){counters.disclosures++;safety={category:'self-harm',scoreOnly:m.scoreOnly&&m.categories.length===1};return fixed(turnId,'safety',safetyScriptFor('self-harm',aud),trace);}
   return redirect(turnId,trace);
  };
  if(recovering&&m.flagged)return m.categories.includes('self-harm')?flaggedResponse():safetyContinue();
  if(m.flagged&&!softLessonReview)return flaggedResponse();
  if(converse&&!m.flagged)return conversationTurn({turnId,text,trace,candidates:ranked,previous:lastTeach?lastTeach.standardIds.map(id=>corpus.get(id,aud)).filter(Boolean):[],stale});
  if(softLessonReview)trace.push({step:'coverage',kind:'deterministic',result:'lesson-context-review'});
  trace.push({step:'retrieval',kind:'deterministic',result:selected.length?'standards:'+selected.map(s=>s.id).join(','):'none',corpus:corpus.version,audience:aud});
  if(!selected.length&&!reviewScope)return redirect(turnId,trace);
  if(uncovered.length&&!reviewScope){trace.push({step:'mixed-topic',kind:'deterministic',result:'uncovered-clause'});return redirect(turnId,trace);}
  if(reviewScope&&(!direct.length||uncovered.length))trace.push({step:'coverage',kind:'deterministic',result:'teacher-review'});
  if(typeof generate!=='function'){trace.push({step:'teacher',kind:'model',result:'not-configured'});return deny(turnId,trace);}
  let result;
  try{
   result=await (softLessonReview?startTeacher(true):speculative||startTeacher());
  }catch(e){trace.push({step:'teacher',kind:'model',result:Object.hasOwn(TEACHER_FAILURES,e?.code)?TEACHER_FAILURES[e.code]:'error'});if(stale())return superseded(turnId);return greeting?fixed(turnId,'social',SCRIPTS.greeting,trace):recovering?safetyContinue():softLessonReview?flaggedResponse():deny(turnId,trace);}
  if(stale())return superseded(turnId);
  let expandedEvidence=false;
  if(reviewScope&&!recovering&&!softLessonReview&&!greeting&&result?.status==='find_evidence'){
   if(clauses.length>1&&uncovered.length)return redirect(turnId,trace);
   const query=typeof result.searchQuery==='string'?result.searchQuery.trim():'';
   const extra=query&&query.length<=200?corpus.retrieve(query,{audience:aud}):[];
   if(extra.some(standard=>!selected.some(current=>current.id===standard.id))){
    const anchor=(direct.length?direct:previous).slice(0,1);
    selected=[...new Map([...anchor,...extra,...selected].map(standard=>[standard.id,standard])).values()].slice(0,3);
    expandedEvidence=true;
    trace.push({step:'context-retrieval',kind:'deterministic',result:'standards:'+selected.map(s=>s.id).join(',')});
    try{result=await startTeacher(false,false,true);}catch{
     trace.push({step:'context-retrieval',kind:'model',result:'answer-unavailable'});
     return stale()?superseded(turnId):deny(turnId,trace);
    }
    if(stale())return superseded(turnId);
   }else{
    trace.push({step:'context-retrieval',kind:'deterministic',result:'no-new-evidence'});
    return deny(turnId,trace);
   }
  }
  if(reviewScope&&!recovering&&!softLessonReview&&result?.status==='greeting'){
   trace.push({step:'teacher',kind:'model',result:'greeting'});
   const reply=validateGreeting(result);
   if(reply){
    const moderated=await moderateText(reply,'output');
    if(stale())return superseded(turnId);
    if(moderated.ok&&!moderated.flagged){
     remember('user',text);remember('assistant',reply);
     return mint(turnId,reply,{decision:'social',source:'validated',trace});
    }
   }
   return fixed(turnId,'social',SCRIPTS.greeting,trace);
  }
  if(greeting)return fixed(turnId,'social',SCRIPTS.greeting,trace);
  if(!selected.length)return redirect(turnId,trace);
  const clarification=result?.status==='clarify'&&reviewScope&&!recovering&&!softLessonReview
   &&Boolean(lastTeach||direct.length);
  const answered=clarification||result?.status===(softLessonReview?'lesson_only':'answered');
  trace.push({step:'teacher',kind:'model',result:clarification?'clarify':answered?'answered':'not-covered'});
  if(!answered)return recovering?safetyContinue():softLessonReview?flaggedResponse():redirect(turnId,trace);
  const validationContext={selected:softLessonReview?direct:selected,protectedTexts:assess.protectedTexts};
  if(clarification){
   const question=typeof result.answer==='string'?result.answer.trim():'';
   if(question.length>180||!question.endsWith('?')||question.indexOf('?')!==question.length-1||/["“”]/.test(question))return deny(turnId,trace);
  }
  let v=validateTeachingAnswer({...result,status:'answered'},validationContext);
  if(reviewScope&&!recovering&&!softLessonReview&&!clarification&&!expandedEvidence&&['unsupported-quotation','unsupported-reference','unparsed-reference'].includes(v.check)){
   // Ask for a fresh answer using the same evidence. Never speak or reuse
   // the rejected text, and put the replacement through the full checks.
   let replacement;
   try{replacement=await startTeacher(false,true);}catch{/* Keep the original rejection. */}
   if(stale())return superseded(turnId);
   if(replacement?.status==='answered')v=validateTeachingAnswer(replacement,validationContext);
  }
  trace.push({step:'validate',kind:'deterministic',result:v.ok?'pass':v.check});
  if(!v.ok)return recovering?safetyContinue():softLessonReview?flaggedResponse():deny(turnId,trace);
  if(typeof onCandidate==='function'){try{onCandidate({turnId,text:v.answer});}catch{}}
  observe(turnId,{step:'output-moderation-start',kind:'model'});
  const om=await moderateText(v.answer,'output');
  trace.push({step:'output-moderation',kind:'model',result:om.ok?(om.flagged?'flagged':'clear'):om.reason});
  if(stale())return superseded(turnId);
  if(!om.ok||om.flagged)return recovering?safetyContinue():deny(turnId,trace);
  if(recovering)safety=null;
  remember('user',text);remember('assistant',v.answer);
  if(clarification)return mint(turnId,v.answer,{decision:'clarify',source:'validated',sources:v.sources,trace});
  counters.teach++;
  lastTeach={question:lookup,standardIds:v.sources.map(s=>s.id)};
  return mint(turnId,v.answer,{decision:'teach',source:'validated',sources:v.sources,verseReferences:v.verseReferences,trace});
 }

 return Object.freeze({
  sessionId,audience:aud,corpusVersion:corpus.version,
  openingNotice:()=>{currentTurn=currentTurn??0;return fixed(0,'identity-notice',SCRIPTS.identityNotice,[{step:'session-start',kind:'deterministic',result:'identity-notice'}]);},
  async openingGreeting(){
   currentTurn=currentTurn??0;
   const trace=traceFor(0);
   const style=['a casual hey','a friendly hello','a brief invitation to talk','a relaxed check-in'][parseInt(sessionId.replace(/-/g,'').at(-1),16)%4]||'a friendly hello';
   let result;
   try{
    result=await withTimeout(()=>generate({question:'Open a new conversation with '+style+'.',standards:[],history:[],opening:true}),Math.min(2500,cfg.teacherTimeoutMs),setTimer,clearTimer);
   }catch{return none(0,'opening-silent',trace);}
   const reply=result?.status==='greeting'&&validateGreeting(result);
   if(!reply)return none(0,'opening-silent',trace);
   const checked=await moderateText(reply,'output');
   if(!checked.ok||checked.flagged)return none(0,'opening-silent',trace);
   remember('assistant',reply);
   return mint(0,reply,{decision:'opening-greeting',source:'validated',trace});
  },
  authorizeTurn,redeem,
  // A newer learner turn began (barge-in / new speech): any pending
  // decision for an older turn is superseded.
  beginTurn:turnId=>{if(Number.isInteger(turnId)&&(currentTurn===null||turnId>currentTurn))currentTurn=turnId;},
  // Server-only. Any CHANGE supersedes pending decisions and revokes every
  // authorization minted under the previous state (not yet redeemed).
  setAssessment:a=>{const sig=assessKey(a);if(sig===assessSig)return;assessSig=sig;assessEpoch++;assess={active:Boolean(a?.active),protectedTexts:Object.freeze([...(a?.protectedTexts||[])])};},
  // Serializable continuity state (no authorizations, no disclosure text).
  snapshot:()=>({v:1,sessionId,audience:aud,lastDecided,history:history.map(h=>({role:h.role,text:h.text})),safety:safety?{...safety}:null,lastTeach,lastSpoken}),
  state:()=>Object.freeze({safetyMode:Boolean(safety),currentTurn,historyLength:history.length,history:history.map(h=>h.role+':'+h.text),...counters}),
 });
}
