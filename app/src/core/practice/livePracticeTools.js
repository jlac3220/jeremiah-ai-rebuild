// Live practice tools, answered on the learner's device (owner, Dec 12 2026:
// Practice with Jeremiah in Live mode, adults, memorization only).
//
// Live Jeremiah's brain asks for these by name during the GPT-Live call
// (server/liveTalkHandler.mjs PRACTICE_TOOLS). They take no arguments on
// purpose: the brain can never pass verse text or a learner's words of its
// own. The passage comes from the practice item (the app's KJV source), and
// the recitation is what the recognizer heard on THIS device, checked by the
// same word-for-word checker as Practice (speechAmbiguity.checkRecall).
// Outputs are JSON strings for the brain; it speaks them in Jeremiah's voice.
import {checkRecall} from './speechAmbiguity.js';
import {hintFirstPhraseLine,hintThroughLine,hintFullLine} from './practiceLines.js';

export const LIVE_PRACTICE_TOOL_NAMES=Object.freeze(['get_verse','check_recitation','give_hint','next_verse']);
const MAX_HINT=3;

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

// items: practice items ({id, reference, spokenReference, kjvText, phrases}).
// learnerText(): Promise<string>, what the learner said in their last turn.
// onOutcome(item, {result, hints}): called once per finished item.
export function createLivePracticeTools({items,learnerText,onOutcome=()=>{}}){
 if(!Array.isArray(items)||!items.length)throw new Error('Live practice needs at least one passage');
 let index=0,hints=0,missedPhrase=0,closeTries=0;
 const finished=new Map(); // item id -> result
 const current=()=>items[index];
 const verse=()=>{
  const item=current();
  return {passage:index+1,of:items.length,reference:item.reference,say_reference_as:item.spokenReference,kjv:item.kjvText};
 };
 const finish=result=>{
  const item=current();
  if(finished.has(item.id))return;
  finished.set(item.id,result);
  onOutcome(item,{result,hints});
 };

 const tools={
  get_verse:async()=>verse(),

  check_recitation:async()=>{
   const item=current();
   const said=cleanRecitation(await learnerText(),item.kjvText);
   const r=checkRecall(item,said,{source:'voice'});
   if(r.status==='empty')return {result:'empty'};
   if(r.status==='exact'){finish('exact');return {result:'exact',reference:item.reference,hints_used:hints};}
   if(r.status==='ambiguous')return {result:'unclear'};
   missedPhrase=r.missedPhrase;closeTries++;
   const focus=item.phrases[Math.max(0,Math.min(item.phrases.length-1,missedPhrase))];
   const right=item.phrases.slice(0,missedPhrase);
   return {
    result:'close',
    // Exact KJV words only, taken from the passage, never from the learner.
    correct_so_far:right.length?right.join(' '):null,
    focus,
    tries_on_this_passage:closeTries,
   };
  },

  give_hint:async()=>{
   const item=current();
   hints=Math.min(MAX_HINT,hints+1);
   const line=hints===1?hintFirstPhraseLine(item):hints===2?hintThroughLine(item,missedPhrase):hintFullLine(item);
   return {hint_level:hints,of:MAX_HINT,say:line};
  },

  next_verse:async()=>{
   // Moving on without an exact recitation counts as practice, not mastery.
   if(!finished.has(current().id))finish(hints>=MAX_HINT?'shown':'moved-on');
   if(index>=items.length-1)return {done:true,passages:items.length,word_for_word:[...finished.values()].filter(r=>r==='exact').length};
   index++;hints=0;missedPhrase=0;closeTries=0;
   return {done:false,...verse()};
  },
 };

 async function run(name){
  if(!LIVE_PRACTICE_TOOL_NAMES.includes(name))return JSON.stringify({error:'unknown'});
  try{return JSON.stringify(await tools[name]());}
  catch{return JSON.stringify({error:'unavailable'});}
 }
 return Object.freeze({run,names:LIVE_PRACTICE_TOOL_NAMES,current,position:()=>({index,of:items.length}),results:()=>new Map(finished)});
}
