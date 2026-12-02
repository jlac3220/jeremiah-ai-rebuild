// Speech ambiguity for exact KJV recall.
// Recognizers often turn KJV words into modern sound-alikes (thy -> "the").
// When a learner SPEAKS, such a substitution means "I can't tell", never
// "wrong": Jeremiah asks once to repeat. The table is applied to recognizer
// transcripts only. Typed answers are checked strictly, word for word. Nothing
// here ever turns an uncertain answer into an exact one.
import {compareScriptureRecall,diffRecallWords,normalizeRecall} from '../classroom/scriptureRecall.js';

// expected KJV word -> what recognizers commonly write instead.
export const RECOGNIZER_CONFUSIONS=Object.freeze({
 thy:['the','thigh','die','by'],thee:['the','me','he'],thou:['now','though','you','thow'],
 thine:['thy','fine','mine','line'],ye:['you','the','yeah','he'],hath:['has','half'],
 art:['are','heart'],shalt:['shall','shout'],saith:['says','faith'],unto:['until','into','onto'],
 beside:['besides'],none:['nun','known','non'],lord:['load','lourd','lard','lore'],
 hear:['hair','ear'],o:['a'],one:['won'],is:['his'],am:['and','an'],god:['guard','got'],
 yea:['yeah','yay','ye'],believest:['believe'],doest:['does','dost'],mediator:['meditator'],
});

const isConfusion=(expected,given)=>(RECOGNIZER_CONFUSIONS[expected]||[]).includes(given);

// Recognizers split "Israel" into "is real".
const joinSplitWords=text=>String(text??'').replace(/\bis\s+real\b/gi,'Israel');

// Index of the first verse phrase that holds a missed/changed word.
function firstMissedPhrase(item,steps){
 let wordIndex=0,missAt=-1;
 for(const step of steps){
  if(step.type==='same'){wordIndex++;continue;}
  if(step.type==='extra'){if(missAt<0)missAt=wordIndex;continue;}
  if(missAt<0)missAt=wordIndex;
  wordIndex++;
 }
 if(missAt<0)return 0;
 let count=0;
 for(let p=0;p<item.phrases.length;p++){
  count+=item.phrases[p].split(/\s+/).filter(w=>/[A-Za-z0-9]/.test(w)).length;
  if(missAt<count)return p;
 }
 return Math.max(0,item.phrases.length-1);
}

// source: 'voice' | 'typed'. confidence: recognizer score 0..1 when known.
export function checkRecall(item,transcript,{source='voice',confidence=null}={}){
 const said=source==='voice'?joinSplitWords(transcript):String(transcript??'');
 const result=compareScriptureRecall(item.kjvText,said);
 if(result.status==='empty')return {status:'empty',differences:[],missedPhrase:0};
 if(result.status==='exact')return {status:'exact',differences:[],missedPhrase:0};
 const missedPhrase=firstMissedPhrase(item,diffRecallWords(normalizeRecall(item.kjvText),normalizeRecall(said)).steps);
 const ambiguous=source==='voice'&&result.differences.length>0&&
  result.differences.every(d=>d.type==='changed'&&isConfusion(d.expected,d.given));
 if(ambiguous)return {status:'ambiguous',differences:result.differences,missedPhrase};
 if(source==='voice'&&typeof confidence==='number'&&confidence>0&&confidence<0.35)
  return {status:'ambiguous',differences:result.differences,missedPhrase,lowConfidence:true};
 return {status:result.status,differences:result.differences,missedPhrase};
}

