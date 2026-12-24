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

// KJV spellings of words a recognizer can only write in modern spelling
// (owner's Dec 13 trial: Acts 2:42 "stedfastly", heard as "steadfastly", was
// marked wrong three times). These are the SAME word, said the same way, not a
// guess, so for speech the modern spelling is read as the KJV one. Applied
// only when the passage itself has that KJV spelling; typed answers stay strict.
export const KJV_SPELLINGS=Object.freeze({
 steadfast:'stedfast',steadfastly:'stedfastly',steadfastness:'stedfastness',
 show:'shew',showed:'shewed',shown:'shewn',showeth:'sheweth',showing:'shewing',shows:'shews',
 fullness:'fulness',jail:'gaol',soap:'sope',chestnut:'chesnut',music:'musick',
});
const wordsOf=text=>new Set(String(text??'').toLowerCase().replace(/[’']/g,"'").match(/[a-z']+/g)||[]);
export function toKjvSpelling(said,kjvText){
 const kjv=wordsOf(kjvText);
 return String(said??'').replace(/[A-Za-z]+/g,w=>{
  const lower=w.toLowerCase();
  const mapped=KJV_SPELLINGS[lower];
  if(mapped&&kjv.has(mapped))return mapped;
  // British -our spellings: Saviour, honour, labourers, neighbour…
  const our=lower.length>=5?lower.replace(/or(s|ed|er|ers|ing|eth)?$/,'our$1'):lower; // not for/nor -> four
  if(our!==lower&&kjv.has(our))return our;
  return w;
 });
}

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

// The words as they are checked: for speech, KJV spellings put back.
export const recallWords=(item,transcript,source='voice')=>source==='voice'?toKjvSpelling(joinSplitWords(transcript),item.kjvText):String(transcript??'');

// source: 'voice' | 'typed'. confidence: recognizer score 0..1 when known.
export function checkRecall(item,transcript,{source='voice',confidence=null}={}){
 const said=recallWords(item,transcript,source);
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

