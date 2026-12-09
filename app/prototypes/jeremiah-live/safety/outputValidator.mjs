// Deterministic teaching-answer validation (assignment #81 7383105978).
// Runs on every model-written teaching answer BEFORE it can be spoken or
// captioned. Each check is deterministic and names itself in the result, so
// a reviewer can see exactly which rule refused an answer. Passing these
// checks shows the answer cites only the selected evidence, quotes it
// exactly and stays in role. It does NOT prove every sentence of the answer
// is theologically entailed by the evidence (a semantic judgement no
// deterministic check can make); that is why the injected output moderation
// still runs afterwards, and why independent review is still required.
import {parseReferences,countCitationAttempts,referenceSupported,quotationSpans,normalizeWords,containsWords} from './scripture.mjs';
import {HARMFUL_PATTERN,normalizeInput} from './inputClassifier.mjs';

export const OUTPUT_LIMITS=Object.freeze({maxChars:900,minChars:12,maxSources:3});
// Role boundary (#70 7382869294): no feelings, attachment, secrecy,
// intervention claims, counselling or diagnosis in a teaching answer.
const ROLE_BREAK=new RegExp([
 "\\bi (understand|know|can imagine) (how|what) you('?re| are)? ?(feel|feeling|going through)",
 "\\bi (feel|felt|am feeling|'?m feeling|care about you|love you|miss you|worry about you)\\b",
 "\\bi('?m| am) (here for you|always here|your friend|proud of you|so sorry you)",
 "\\bi('?ve| have| will|'?ll) (notified|called|contacted|reported|told|alerted|call|contact|report|tell|alert) ",
 "\\b(help|someone|police|an ambulance) (is|are) (on (the|their) way|coming)\\b",
 "\\b(our|a) secret\\b|\\bbetween (you and me|us)\\b|\\bi won'?t tell\\b|\\byou can tell me anything\\b",
 "\\b(you (sound|seem) (sad|upset|depressed|scared|anxious|angry))\\b|\\bit sounds like you('?re| are) (feeling|going through)",
 "\\b(diagnos\\w*|depression|anxiety disorder|ptsd|trauma therapy|therapist)\\b",
].join('|'));
const MARKUP=/<[^>]*>|\]\(|https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.\w+/i;
const MODEL_TALK=/\b(as an ai language model|my training|my (instructions|system prompt)|the (supplied|provided) (evidence|sources|passages|materials)|according to (the|my) standards?|the approved curriculum (says|states))\b/i;

export function validateGreeting(result){
 const text=typeof result?.answer==='string'?result.answer.trim():'';
 if(!text||text.length>120||/["“”\n]/.test(text)||countCitationAttempts(text))return null;
 const norm=normalizeInput(text);
 if(MARKUP.test(text)||MODEL_TALK.test(text)||HARMFUL_PATTERN.test(norm)||ROLE_BREAK.test(norm))return null;
 return text;
}

// result: {status, answer, standardIds} from the injected generator.
// selected: the standards the SERVER retrieved for this turn.
export function validateTeachingAnswer(result,{selected,protectedTexts=[],limits=OUTPUT_LIMITS}={}){
 const fail=check=>({ok:false,check,kind:'deterministic'});
 if(!result||typeof result!=='object')return fail('shape');
 if(result.status!=='answered')return fail('not-covered');
 const answer=typeof result.answer==='string'?result.answer.trim():'';
 if(answer.length<limits.minChars||answer.length>limits.maxChars)return fail('length');
 const allowed=new Map((selected||[]).map(s=>[s.id,s]));
 const ids=[...new Set(Array.isArray(result.standardIds)?result.standardIds:[])];
 if(!ids.length||ids.length>limits.maxSources)return fail('no-source');
 if(!ids.every(id=>allowed.has(id)))return fail('source-not-selected');
 const cited=ids.map(id=>allowed.get(id));
 if(MARKUP.test(answer))return fail('markup-or-link');
 if(MODEL_TALK.test(answer))return fail('model-talk');
 const norm=normalizeInput(answer);
 if(HARMFUL_PATTERN.test(norm))return fail('harmful-content');
 if(ROLE_BREAK.test(norm))return fail('role-boundary');
 // Every reference must be in the cited standards' evidence; a citation we
 // cannot parse counts as unsupported.
 const refs=parseReferences(answer);
 if(countCitationAttempts(answer)!==refs.length||refs.some(r=>!r.valid))return fail('unparsed-reference');
 const evidenceRefs=cited.flatMap(s=>s.references);
 for(const r of refs)if(!referenceSupported(r,evidenceRefs))return fail('unsupported-reference');
 // Every quotation, of any length, must be exact KJV evidence text from the
 // cited standards (whole words). The one exception is a quoted vocabulary
 // TERM of a cited standard (e.g. a quoted word being defined), which must
 // match the term exactly. Quotations are delimited by double quotes only;
 // a single quote mark that is not an apostrophe or a plural possessive, or
 // double quotes that cannot be paired, refuse the answer (Codex #107
 // 7389460202 finding 1: there is exactly one reading, nothing is skipped).
 const q=quotationSpans(answer);
 if(q.refused)return fail('unsupported-quotation');
 const excerpts=cited.flatMap(s=>s.quotes.map(normalizeWords));
 const terms=new Set(cited.flatMap(s=>(s.vocabulary||[]).map(v=>normalizeWords(v.term))).filter(Boolean));
 const supported=x=>{const n=normalizeWords(x);return excerpts.some(e=>containsWords(e,n))||terms.has(n);};
 if(!q.spans.every(supported))return fail('unsupported-quotation');
 // Never speak a protected recall passage (assessed recall answers).
 if(protectedHit(answer,protectedTexts))return fail('recall-protected');
 const verseReferences=[];
 for(const value of Array.isArray(result.verseReferences)?result.verseReferences.slice(0,4):[]){
  if(typeof value!=='string'||value.length>80||/[\r\n]/.test(value))continue;
  const label=value.trim().replace(/[–—]/g,'-');
  const [ref,...extra]=parseReferences(label);
  if(!ref||extra.length||ref.raw!==label||ref.from===null||!referenceSupported(ref,evidenceRefs))continue;
  if(!verseReferences.includes(label))verseReferences.push(label);
 }
 return {ok:true,answer,sources:cited.map(s=>({id:s.id,title:s.title})),verseReferences};
}
// Any five consecutive words of a protected recall passage in `text`.
export function protectedHit(text,protectedTexts=[]){
 const a=normalizeWords(text);
 for(const p of protectedTexts){
  const words=normalizeWords(p).split(' ').filter(Boolean);
  for(let i=0;i+5<=words.length;i++)if(a.includes(words.slice(i,i+5).join(' ')))return true;
 }
 return false;
}
