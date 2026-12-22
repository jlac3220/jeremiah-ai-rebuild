import {withCurrentPhrases} from './practiceSource.js';
// Mastery evidence for Blind Test (PROVISIONAL rule, pending owner approval).
//
// Candidate rule: a passage is mastered after 3 unaided, exact recalls that
// were each due:
//   1st: any unaided exact recall;
//   2nd: at least 1 day after the 1st, on a later calendar day;
//   3rd: at least 3 days after the 2nd, on a later calendar day.
// So at least 3 successes across at least 4 days. Only dated evidence recorded
// by this module counts: the Leitner box in spacedRepetition.js is never read
// as evidence (it rises on same-day repeats). Records saved before this module
// existed start with no evidence.
//
// Unaided means: result 'exact', no hints, and the verse was not read first
// ('Read before you try'). A 'learning' result before mastery restarts the
// count (history is kept). After mastery, a miss never removes mastery: it
// sets a review flag (retention status) that a later unaided exact clears.
// 'unclear' and 'skipped' are not evidence either way.
//
// Stored on this device only, separate from the lesson schedule. It keeps the
// verified KJV text the learner practiced, so a Blind Test can grade a chosen
// passage (daily, topic or custom) without fetching it again. No account and
// no cross-device data.

export const MASTERY_KEY='jeremiah.practice.mastery.v1';
export const MASTERY_RULE=Object.freeze({provisional:true,successes:3,minGapDays:Object.freeze([0,1,3])});
const DAY=86400000;

export const emptyLedger=()=>({version:1,items:{}});

// Same reference and same words = same passage, whichever path it came from.
export function passageKey(item){
 let h=5381;const s=`${item.reference}\u0001${item.kjvText}`;
 for(let i=0;i<s.length;i++)h=((h*33)^s.charCodeAt(i))>>>0;
 return `${item.reference}#${h.toString(36)}`;
}

const localDay=t=>{const d=new Date(t);return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();};
const snapshot=item=>({reference:item.reference,spokenReference:item.spokenReference,kjvText:item.kjvText,
 phrases:[...(item.phrases||[])],excerpt:Boolean(item.excerpt),passage:Boolean(item.passage),verseCount:item.verseCount||1,sourceId:item.sourceId||null,source:item.source||null});

export const isUnaidedExact=o=>o?.result==='exact'&&!(o.hints>0)&&!o.studied;

// Is a new unaided success "due", given the counted streak so far?
export function countsAsDue(streak,now){
 if(!streak.length)return true;
 const last=streak[streak.length-1];
 const gap=MASTERY_RULE.minGapDays[Math.min(streak.length,MASTERY_RULE.minGapDays.length-1)];
 return localDay(now)>localDay(last)&&now-last>=gap*DAY;
}

// Records one practice or Blind Test outcome. mode: 'practice' | 'blind'.
export function recordEvidence(ledger,item,outcome,{now=Date.now(),mode='practice'}={}){
 const key=passageKey(item);
 const prev=ledger.items[key]||{item:snapshot(item),streak:[],history:[],masteredAt:null,review:null,blind:{tests:0,exact:0,lastAt:null,lastResult:null}};
 let {streak,masteredAt,review}=prev;
 const history=[...prev.history,{at:now,result:outcome.result,unaided:isUnaidedExact(outcome),mode}].slice(-30);
 const blind={...prev.blind};
 if(mode==='blind'&&outcome.result!=='skipped'&&outcome.result!=='unclear'){blind.tests++;blind.lastAt=now;blind.lastResult=outcome.result;if(outcome.result==='exact')blind.exact++;}
 if(isUnaidedExact(outcome)){
  if(!masteredAt&&countsAsDue(streak,now)){
   streak=[...streak,now];
   if(streak.length>=MASTERY_RULE.successes)masteredAt=now;
  }
  if(review)review=null; // retained again
 }else if(outcome.result==='learning'){
  if(masteredAt)review={at:now,mode}; // flag only; mastery evidence is kept
  else streak=[];
 }
 return {...ledger,items:{...ledger.items,[key]:{...prev,item:prev.item||snapshot(item),streak,history,masteredAt,review,blind}}};
}

export const masteredEntries=ledger=>Object.entries(ledger.items).filter(([,e])=>e.masteredAt).map(([key,e])=>({key,...e}));
export const inProgressEntries=ledger=>Object.values(ledger.items).filter(e=>!e.masteredAt&&e.streak.length>0);

// Uniform sample without replacement (Fisher-Yates), up to `limit`.
export function sampleBlindRound(ledger,{limit=5,random=Math.random}={}){
 const pool=masteredEntries(ledger);
 for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
 return pool.slice(0,Math.min(limit,pool.length)).map(e=>Object.freeze({...e.item,id:`blind:${e.key}`,masteryKey:e.key,phrases:Object.freeze([...e.item.phrases])}));
}

export function loadLedger(storage){
 try{
  const raw=storage?.getItem(MASTERY_KEY);
  const parsed=raw?JSON.parse(raw):null;
  if(!(parsed?.version===1&&parsed.items&&typeof parsed.items==='object'))return emptyLedger();
  // Drop entries this build cannot read (older or damaged records): one bad
  // entry must not take down the Practice screen.
  const items={};
  for(const [k,e] of Object.entries(parsed.items))if(validEntry(e))items[k]={...e,item:withCurrentPhrases(e.item).item,
   history:Array.isArray(e.history)?e.history:[],review:e.review||null,masteredAt:e.masteredAt||null,
   blind:e.blind&&typeof e.blind==='object'?e.blind:{tests:0,exact:0,lastAt:null,lastResult:null}};
  return {...parsed,items};
 }catch{return emptyLedger();}
}
const validEntry=e=>Boolean(e&&typeof e==='object'&&Array.isArray(e.streak)&&e.streak.every(Number.isFinite)
 &&e.item&&typeof e.item==='object'&&typeof e.item.reference==='string'&&typeof e.item.kjvText==='string'
 &&Array.isArray(e.item.phrases)&&e.item.phrases.every(x=>typeof x==='string'));
export function saveLedger(storage,ledger){
 try{storage?.setItem(MASTERY_KEY,JSON.stringify(ledger));return true;}catch{return false;}
}

// Pop Quiz (owner, Dec 14 2026: "just a pop quiz to help them randomly have a
// learned verse"). Learned = at least one clean, unaided recall on record, or
// mastered. Same item shape and scoring as the Blind Test round above.
export const learnedEntries=ledger=>Object.entries(ledger.items).filter(([,e])=>e.masteredAt||e.streak.length>0).map(([key,e])=>({key,...e}));
export function sampleQuizRound(ledger,{limit=5,random=Math.random}={}){
 const pool=learnedEntries(ledger);
 for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
 return pool.slice(0,Math.min(limit,pool.length)).map(e=>Object.freeze({...e.item,id:`blind:${e.key}`,masteryKey:e.key,phrases:Object.freeze([...e.item.phrases])}));
}
