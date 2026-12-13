import {parseStandardReference} from '../../core/practice/standardsPractice.js';
// Moving around the app by voice (owner, Dec 13 2026): "if I'm practicing and
// I say 'start lesson one' it opens... 'I have a question about the Shema'
// goes to Ask Jeremiah". Jeremiah's brain calls go_to (server/liveTalkHandler
// GO_TO_TOOL) with one place from a fixed list; this file, on the device,
// checks it and says where it leads. Nothing here submits or records anything.
export const GO_TO_TARGETS=Object.freeze(['practice_home','review','keep_learning','learn_new','todays_verse','lesson_verses','my_verses','passage','ask_jeremiah']);
export const PENDING_KEY='jeremiah.live.go.v1';

const PLACES=Object.freeze({
 practice_home:{route:'talk-practice',say:'Opening Practice.'},
 review:{route:'talk-practice',say:'Opening your review.'},
 keep_learning:{route:'talk-practice',say:'Opening the verse you were learning.'},
 learn_new:{route:'talk-practice',say:'Opening Learn a new verse.'},
 todays_verse:{route:'talk-practice',say:'Opening today’s verse.'},
 lesson_verses:{route:'talk-practice',say:'Opening your lesson verses.'},
 my_verses:{route:'talk-practice',say:'Opening My verses.'},
 passage:{route:'talk-practice',say:''},
 ask_jeremiah:{route:'talk',say:'Opening Ask Jeremiah.'},
});

// "acts 2 38", "Acts 2:38", "John 3:16 through 17" -> a passage, or null.
export function parseSpokenReference(raw){
 const t=String(raw||'').replace(/\s+/g,' ').trim().replace(/^(first|1st)\s/i,'1 ').replace(/^(second|2nd)\s/i,'2 ').replace(/^(third|3rd)\s/i,'3 ')
  .replace(/\b(chapter|verse|verses)\b/gi,' ').replace(/\s+(through|thru|to)\s+/gi,'-')
  .replace(/^(\D+?)\s*(\d+)\s*[:. ]\s*(\d+)/,'$1 $2:$3').replace(/\s+/g,' ').trim();
 return parseStandardReference(t);
}

// The brain's arguments, as JSON text. Returns {target, question, reference, route, say} or null.
export function parseGoTo(argumentsJson){
 let a;try{a=typeof argumentsJson==='string'?JSON.parse(argumentsJson):argumentsJson;}catch{return null;}
 const target=a?.target;
 if(!GO_TO_TARGETS.includes(target))return null;
 const question=target==='ask_jeremiah'?String(a?.question||'').replace(/\s+/g,' ').trim().slice(0,200):'';
 if(target==='passage'){
  const p=parseSpokenReference(String(a?.reference||'').slice(0,60));
  if(!p)return null;
  return {target,question:'',reference:p.reference,passage:p,route:'talk-practice',say:`Opening ${p.reference}.`};
 }
 return {target,question,...PLACES[target]};
}

// A move to the other Live page survives the page change in session storage.
export function savePendingGo(storage,go){try{storage?.setItem(PENDING_KEY,JSON.stringify({target:go.target,question:go.question||'',reference:go.reference||'',at:Date.now()}));}catch{/* optional */}}
export function takePendingGo(storage,now=Date.now()){
 try{
  const raw=storage?.getItem(PENDING_KEY);storage?.removeItem(PENDING_KEY);
  const g=raw&&JSON.parse(raw);
  if(!g||now-g.at>60000)return null; // only a move made in the last minute
  return parseGoTo(g);
 }catch{return null;}
}

// The tool result Jeremiah reads before confirming.
export const goToResult=(go,extra={})=>go
 ?{opened:go.target,then:`Say only: "${go.say}"`,...extra}
 :{error:'unknown-place',then:'Say you can’t open that from here yet.'};
