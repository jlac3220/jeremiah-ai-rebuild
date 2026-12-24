// Live practice tools, answered on the learner's device (owner, Dec 12-13
// 2026: Practice with Jeremiah in Live mode, adults, memorization only).
//
// Owner, Dec 13: "I want to try to memorize, not just Jeremiah telling, I
// repeat." So each new passage climbs a memorization ladder, and only the
// last rung counts as memorized:
//
//   hear   Jeremiah says the passage once.
//   build  Phrase by phrase: he gives the next phrase; the learner says it
//          back. Saying everything so far (or further) also counts. (Owner,
//          Dec 13: saying everything so far each time was too much to hold;
//          the fade rounds that follow are where it is said whole.)
//   fade   On screen the passage loses words each round: some blanks, half
//          blank, first letters only. The learner says it whole each time.
//   test   Reference only, nothing on screen, nothing read first. Word for
//          word with no hint = memorized (spaced repetition moves it up).
//
// A passage already learned and now due for review starts at `test`; two
// misses send it back to first letters, then the test again.
//
// The brain's tools take no arguments on purpose: it can never pass verse
// text or a learner's words of its own. Every Scripture word comes from the
// practice item (the app's KJV source) and every grade from the existing
// word-for-word checker (speechAmbiguity.checkRecall).
import {checkRecall} from './speechAmbiguity.js';

export const LIVE_PRACTICE_TOOL_NAMES=Object.freeze(['get_step','check_recitation','give_hint','next_verse']);
export const STAGES=Object.freeze(['hear','build','fade','test']);
export const FADE_LEVELS=3;

// ---------- fading ----------
const isWord=t=>/[A-Za-z]/.test(t);
// Deterministic: level 1 hides every 4th word, level 2 every other word,
// level 3 shows first letters only. Punctuation stays so the shape is kept.
export function fadeText(kjvText,level){
 let n=0;
 return String(kjvText).split(/(\s+)/).map(tok=>{
  if(!isWord(tok))return tok;
  const i=n++;
  const hide=level>=3||(level===2&&i%2===1)||(level===1&&i%4===3);
  if(!hide)return tok;
  const m=tok.match(/^([^A-Za-z]*)([A-Za-z])([A-Za-z'’-]*)([^A-Za-z]*)$/);
  if(!m)return tok;
  return level>=3?m[1]+m[2]+'_'.repeat(Math.min(6,m[3].length))+m[4]:m[1]+'_'.repeat(Math.min(8,1+m[3].length))+m[4];
 }).join('');
}

// Live speech runs on: "um, okay ... <verse> ... I'm done". Only openers and
// done-markers at the very start or end are removed, and only when the
// passage itself does not begin or end with that word. Nothing inside the
// recitation is ever changed.
const OPENERS=/^(?:\s*\b(?:um+|uh+|okay|ok|alright|all right|so|here goes|let me try)\b[\s,.!?-]*)+/i;
const ENDERS=/(?:[\s,.!?-]*\b(?:i'?m done|i am done|done|that'?s it|that is it|okay|ok|um+|uh+)\b[\s,.!?]*)+$/i;
export function cleanRecitation(said,kjvText){
 let t=String(said||'').trim();
 const first=String(kjvText||'').trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g,'');
 const last=String(kjvText||'').trim().split(/\s+/).pop()?.toLowerCase().replace(/[^a-z]/g,'');
 const lead=t.match(OPENERS)?.[0];
 if(lead&&!lead.toLowerCase().replace(/[^a-z\s]/g,' ').split(/\s+/).includes(first))t=t.slice(lead.length);
 const tail=t.match(ENDERS)?.[0];
 if(tail&&!tail.toLowerCase().replace(/[^a-z\s]/g,' ').split(/\s+/).includes(last))t=t.slice(0,t.length-tail.length);
 return t.trim();
}

// Background voices (owner's Dec 13 trial: a TV in the room was heard as him,
// but only in his pauses, never over his voice). Something that shares almost
// no words with the passage is not a try at it: it is ignored, not graded.
const LEARNER_WORDS=new Set(['help','stuck','wrong','again','repeat','next','skip','ready','done','jeremiah','hint','what','how','why','slower','pause','stop','start']);
const wordList=t=>String(t||'').toLowerCase().replace(/[’']/g,'').match(/[a-z]+/g)||[];
export function looksLikeThePassage(heard,kjvText){
 const said=wordList(heard);
 if(!said.length)return true;           // empty is handled as "empty"
 if(said.length<=3)return true;         // short replies ("help", "done") pass through
 // Talking to Jeremiah ("what am I doing wrong", "say it again") is never noise.
 if(said.some(w=>LEARNER_WORDS.has(w)))return true;
 const passage=new Set(wordList(kjvText));
 const hits=said.filter(w=>passage.has(w)).length;
 return hits/said.length>=0.4;
}

// items: practice items ({id, reference, spokenReference, kjvText, phrases}).
// learnerText(): Promise<string>, what the learner said in their last turn.
// isReview(item): true when the passage was learned before and is due again.
// onOutcome(item, {result, hints, stage}): once per finished passage.
// onState(state): screen state for the page (stage, what is on screen).
export function createLivePracticeTools({items,learnerText,isReview=()=>false,onOutcome=()=>{},onState=()=>{},onTested=()=>{}}){
 if(!Array.isArray(items)||!items.length)throw new Error('Live practice needs at least one passage');
 let index=0,s;
 const finished=new Map();
 const item=()=>items[index];
 const phrases=()=>{const p=item().phrases;return Array.isArray(p)&&p.length?p:[item().kjvText];};

 function begin(){
  const review=Boolean(isReview(item()));
  s={stage:review?'test':'hear',review,chunk:0,fade:1,hints:0,misses:0,missedPhrase:0,usedHelp:false};
  publish();
 }
 // What the learner sees. During hear and build nothing is on screen: they
 // are listening and recalling. Fade shows the faded passage. Test shows only
 // the reference.
 function screen(){
  if(s.stage==='fade')return fadeText(item().kjvText,s.fade);
  return null;
 }
 function publish(){
  onState({index,of:items.length,reference:item().reference,stage:s.stage,review:s.review,
   chunk:s.chunk,chunks:phrases().length,phrase:s.stage==='build'?phrases()[s.chunk]:null,fade:s.fade,screen:screen()});
 }
 // The words the learner must say right now.
 function target(){
  if(s.stage==='build'){const p=[phrases()[s.chunk]];return {...item(),kjvText:p[0],phrases:p};}
  return item();
 }
 const ref=()=>({reference:item().reference,say_reference_as:item().spokenReference});

 // Exactly what Jeremiah says, as one complete line (Scripture words
 // verbatim). Owner's Dec 13 trial: given only directions ("say the
 // reference, then 'From memory'"), the voice added verse words of its own
 // ("Peter replied"). So every step is a full line to read out, nothing to
 // compose, and he says nothing else.
 function step(){
  const base={passage:index+1,of:items.length,stage:s.stage,...ref()};
  const say=item().spokenReference||item().reference;
  const done='Say jeremiah_says exactly, then stop and wait. Add nothing.';
  if(s.stage==='hear'){
   const p=phrases();
   return {...base,
    jeremiah_says:p.length>1?`${say}. ${item().kjvText} Now one phrase at a time. ${p[0]} Your turn.`:`${say}. ${item().kjvText} Now look at your screen and say it, filling in the blanks.`,
    then:done};
  }
  if(s.stage==='build'){
   const p=phrases();
   return {...base,phrase:s.chunk+1,of_phrases:p.length,
    jeremiah_says:s.chunk===0?`${p[0]} Your turn.`:`Next: ${p[s.chunk]} Your turn.`,
    then:done};
  }
  if(s.stage==='fade')return {...base,round:s.fade,of_rounds:FADE_LEVELS,
   jeremiah_says:s.fade===1?'Look at your screen. Say it all.':s.fade===2?'Fewer words now. Say it all.':'Just first letters. Say it all.',
   then:done};
  return {...base,
   jeremiah_says:s.review?`${say}. From memory.`:`Screen is clear. ${say}. From memory.`,
   then:done};
 }

 function advance(){
  if(s.stage==='hear'){s.stage=phrases().length>1?'build':'fade';s.chunk=0;s.fade=1;}
  else if(s.stage==='build'){if(s.chunk<phrases().length-1)s.chunk++;else{s.stage='fade';s.fade=1;}}
  else if(s.stage==='fade'){if(s.fade<FADE_LEVELS)s.fade++;else s.stage='test';}
  s.hints=0;s.misses=0;s.missedPhrase=0;
  publish();
 }
 function finish(result){
  if(finished.has(item().id))return;
  finished.set(item().id,result);
  // Only the clean test counts; hints, help or moving on stay "learning".
  onOutcome(item(),{result,hints:s.hints+(s.usedHelp?1:0),stage:s.stage});
 }

 const tools={
  get_step:async()=>{
   const out=step();
   // Hearing it is not a recitation: once heard, the next step begins
   // (the first phrase is already in then_say).
   if(s.stage==='hear')advance();
   return out;
  },

  check_recitation:async()=>{
   if(s.stage==='hear')return {result:'not-yet',then:'They have not been asked to say anything yet. Call get_step.'};
   let t=target();
   const heard=await learnerText();
   if(!looksLikeThePassage(heard,item().kjvText))
    return {result:'not-them',then:'That was not them saying the verse (likely a TV or other people nearby). Say nothing at all; wait for them.'};
   let said=cleanRecitation(heard,t.kjvText);
   let r=checkRecall(t,said,{source:'voice'});
   // Building: the new phrase alone, everything so far, or running ahead
   // (Dec 13 trial: he said the whole verse at phrase 2), all word for word.
   // The longest exact run wins and the ladder moves past it.
   if(s.stage==='build'&&r.status!=='exact'&&r.status!=='empty'){
    const p=phrases();
    for(let k=p.length-1;k>=s.chunk;k--){
     const run={...item(),kjvText:p.slice(0,k+1).join(' '),phrases:p.slice(0,k+1)};
     const sayRun=cleanRecitation(heard,run.kjvText);
     if(checkRecall(run,sayRun,{source:'voice'}).status==='exact'){s.chunk=k;t=run;said=sayRun;r={status:'exact'};break;}
    }
    // Still a miss: if they clearly tried everything so far, give feedback on that.
    if(r.status!=='exact'&&s.chunk>0){
     const words=String(heard||'').split(/\s+/).filter(Boolean).length;
     const alone=String(p[s.chunk]).split(/\s+/).length;
     if(words>alone*1.5){const sofar={...item(),kjvText:p.slice(0,s.chunk+1).join(' '),phrases:p.slice(0,s.chunk+1)};t=sofar;said=cleanRecitation(heard,sofar.kjvText);r=checkRecall(sofar,said,{source:'voice'});}
    }
   }
   if(s.stage==='test')onTested(item(),said,{helped:s.hints>0||s.usedHelp===true});
   if(r.status==='empty')return {result:'empty',stage:s.stage};
   if(r.status==='ambiguous')return {result:'unclear',stage:s.stage};
   if(r.status==='exact'){
    if(s.stage==='test'){
     const clean=s.hints===0&&!s.usedHelp;
     finish(clean?'memorized':'exact-with-help');
     return {result:clean?'memorized':'exact-with-help',stage:'test',...ref(),
      then:clean?'They said it from memory, word for word. Celebrate briefly and ask if they want the next passage.':'Word for word, with a little help. Encourage them; it will come back for review. Ask if they want the next passage.'};
    }
    const was=s.stage;advance();
    // Flat, so the brain reads the new step's words first-hand.
    return {result:'exact',finished_step:was,...step()};
   }
   s.misses++;s.missedPhrase=r.missedPhrase;
   const p=t.phrases,focus=p[Math.max(0,Math.min(p.length-1,r.missedPhrase))];
   const out={result:'close',stage:s.stage,
    // Exact KJV words only, taken from the passage, never from the learner.
    correct_so_far:r.missedPhrase>0?p.slice(0,r.missedPhrase).join(' '):null,
    focus,tries:s.misses,
    // The KJV word(s) they missed or changed, so Jeremiah can say exactly
    // what to fix ("the KJV says …"). Passage words only.
    kjv_words:[...new Set((r.differences||[]).filter(d=>d.expected).map(d=>d.expected))].slice(0,3),
    added_words:(r.differences||[]).some(d=>d.type==='extra')};
   // A review that misses twice steps back to first letters, then tests again.
   if(s.stage==='test'&&s.misses>=2){
    s.usedHelp=true;s.stage='fade';s.fade=FADE_LEVELS;s.misses=0;publish();
    Object.assign(out,step(),{result:'close',then:'Kindly say you will put the first letters back on their screen for one round. Ask them to say the whole passage with the first letters showing.'});
   }
   return out;
  },

  give_hint:async()=>{
   s.hints=Math.min(3,s.hints+1);s.usedHelp=true;
   const t=target(),p=t.phrases;
   if(s.hints>=3)return {hint_level:3,say:t.kjvText,then:'Ask them to say it all once more.'};
   // The phrase they are stuck on (the first one, before any attempt).
   const at=Math.max(0,Math.min(p.length-1,s.missedPhrase));
   if(s.hints===1){
    const words=String(p[at]).split(/\s+/).slice(0,3).join(' ');
    return {hint_level:1,say:words,then:'Say these first few words as a nudge, then let them go on.'};
   }
   return {hint_level:2,say:p.slice(0,at+1).join(' '),then:'Say this much, then let them finish it.'};
  },

  next_verse:async()=>{
   if(!finished.has(item().id))finish('learning');
   if(index>=items.length-1)return {done:true,passages:items.length,memorized:[...finished.values()].filter(r=>r==='memorized').length};
   index++;begin();
   return {done:false,first_step:step()};
  },
 };

 begin();
 async function run(name){
  if(!LIVE_PRACTICE_TOOL_NAMES.includes(name))return JSON.stringify({error:'unknown'});
  try{return JSON.stringify(await tools[name]());}
  catch{return JSON.stringify({error:'unavailable'});}
 }
 // Has the learner just said the last words of what this step asks for?
 // (Lets the microphone close the moment they finish, owner Dec 13.)
 function isComplete(said){
  if(!s||s.stage==='hear')return false;
  const want=wordList(target().kjvText),got=wordList(said);
  if(want.length<2||got.length<2)return got.length>=1&&want.length===1&&got.at(-1)===want[0];
  return got.at(-1)===want.at(-1)&&got.at(-2)===want.at(-2);
 }
 return Object.freeze({run,isComplete,names:LIVE_PRACTICE_TOOL_NAMES,current:item,state:()=>({...s,index}),results:()=>new Map(finished)});
}
