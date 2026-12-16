// Pure, event-driven state machine for one practice round. No I/O: the
// controller performs each `turn` and reports back with events, so every path
// is testable offline.
//
// turn.kind:
//  'speak'  - play turn.lines in order (or show them silently when muted),
//             then dispatch SPOKEN. turn.then says what follows.
//  'listen' - open the microphone for ONE utterance (or accept typed text),
//             then dispatch HEARD or NO_SPEECH.
//  'idle'   - nothing to do (not started, paused, studying, stopped or done).
// 'Read before you try' (STUDY): the learner may open the verse text at any
// point of an item. It is study support, never a graded attempt: nothing is
// checked, the item does not advance, and silence counters reset. The item is
// marked `studied`, so an exact recall after reading is recorded as aided
// (outcome.studied) and never as unaided recall. RECALL hides the text and
// Jeremiah gives the same reference again.
// Jeremiah always finishes speaking before the microphone opens: Bluetooth
// earbuds switch to the low-quality call profile while the mic is open.
import {checkRecall} from './speechAmbiguity.js';
import {FIXED_LINES,promptLine,hintFirstPhraseLine,hintThroughLine,hintFullLine} from './practiceLines.js';

export const MAX_HINT_LEVEL=3;
export const MAX_SILENT_TURNS=2;

const speak=(lines,then)=>({kind:'speak',lines,then});
const LISTEN=Object.freeze({kind:'listen'});
const IDLE=Object.freeze({kind:'idle'});

// blind: Blind Test. One scored attempt per passage: no hints, no reading
// first, and a non-exact answer is recorded as 'learning' at once, without
// any words of the verse being spoken. A recognizer doubt still gets one
// "say it again", and silence is never a miss.
export function createSession(items,{welcome=true,blind=false}={}){
 return {phase:'ready',items,index:0,hintLevel:0,clarified:false,silentTurns:0,muted:false,
  lastCheck:null,outcomes:{},turn:IDLE,welcome,studied:false,blind};
}

const current=s=>s.items[s.index];

function hintLines(item,level,missedPhrase){
 if(level===1)return [hintFirstPhraseLine(item)];
 if(level===2)return [hintThroughLine(item,missedPhrase)];
 return [hintFullLine(item),FIXED_LINES.yourTurn];
}

function finishItem(s,outcome,lines){
 const outcomes={...s.outcomes,[current(s).id]:s.studied?{...outcome,studied:true}:outcome};
 const index=s.index+1;
 const base={...s,outcomes,index,hintLevel:0,clarified:false,silentTurns:0,studied:false};
 if(index>=s.items.length)return {...base,phase:'finishing',turn:speak([...lines,FIXED_LINES.done],'end')};
 return {...base,phase:'speaking',turn:speak([...lines,promptLine(s.items[index])],'listen')};
}

export function reduceSession(s,event){
 switch(event.type){
 case 'START':{
  if(!s.items.length)return {...s,phase:'done',turn:IDLE};
  const lines=[...(s.welcome?[FIXED_LINES.welcome]:[]),promptLine(current(s))];
  return {...s,phase:'speaking',index:0,turn:speak(lines,'listen')};
 }
 case 'SPOKEN':{
  if(s.turn.kind!=='speak')return s;
  if(s.turn.then==='end')return {...s,phase:'done',turn:IDLE};
  if(s.turn.then==='pause')return {...s,phase:'paused',turn:IDLE};
  return {...s,phase:'listening',turn:LISTEN};
 }
 case 'HEARD':{
  if(s.turn.kind!=='listen')return s;
  const item=current(s);
  const check=checkRecall(item,event.transcript,{source:event.source||'voice',confidence:event.confidence});
  const next={...s,lastCheck:{...check,source:event.source||'voice'},silentTurns:0};
  if(check.status==='empty')return reduceSession(s,{type:'NO_SPEECH'});
  if(check.status==='exact')return finishItem(next,{result:'exact',hints:s.hintLevel,...(s.blind?{blind:true}:{})},[FIXED_LINES.exact]);
  if(check.status==='ambiguous'){
   if(!s.clarified)return {...next,clarified:true,phase:'speaking',turn:speak([FIXED_LINES.clarify],'listen')};
   // Asked once already: never count a recognizer doubt as a mistake.
   return finishItem(next,{result:'unclear',hints:s.hintLevel},[FIXED_LINES.unclear]);
  }
  if(s.blind)return finishItem(next,{result:'learning',hints:0,blind:true},[FIXED_LINES.moveOn]);
  if(s.hintLevel>=MAX_HINT_LEVEL)return finishItem(next,{result:'learning',hints:s.hintLevel},[FIXED_LINES.moveOn]);
  const hintLevel=s.hintLevel+1;
  const lead=check.status==='close'?FIXED_LINES.close:FIXED_LINES.notYet;
  return {...next,hintLevel,phase:'speaking',turn:speak([lead,...hintLines(item,hintLevel,check.missedPhrase)],'listen')};
 }
 case 'NO_SPEECH':{
  if(s.turn.kind!=='listen')return s;
  const silentTurns=s.silentTurns+1;
  // Never loop an open microphone in a car: pause after repeated silence.
  if(silentTurns>=MAX_SILENT_TURNS)return {...s,silentTurns,phase:'speaking',turn:speak([FIXED_LINES.waiting],'pause')};
  return {...s,silentTurns,phase:'speaking',turn:speak([FIXED_LINES.noSpeech],'listen')};
 }
 case 'PAUSE':
  if(['done','stopped','ready'].includes(s.phase))return s;
  return {...s,phase:'paused',turn:IDLE};
 case 'RESUME':
  if(s.phase!=='paused')return s;
  return {...s,silentTurns:0,phase:'speaking',turn:speak([promptLine(current(s))],'listen')};
 case 'STUDY':
  if(s.blind)return s; // no reading during a scored Blind Test
  if(!['speaking','listening','paused'].includes(s.phase))return s;
  return {...s,phase:'studying',studied:true,silentTurns:0,turn:IDLE};
 case 'RECALL':
  if(s.phase!=='studying')return s;
  return {...s,silentTurns:0,phase:'speaking',turn:speak([promptLine(current(s))],'listen')};
 case 'SKIP':
  if(!['speaking','listening','paused','studying'].includes(s.phase))return s;
  return finishItem(s,{result:'skipped',hints:s.hintLevel},[]);
 case 'STOP':
  return {...s,phase:'stopped',turn:IDLE};
 case 'MUTE':return {...s,muted:true};
 case 'UNMUTE':return {...s,muted:false};
 default:return s;
 }
}

// Practice summary for the learner; never an assessment record.
export function summarizeSession(s){
 const values=Object.values(s.outcomes);
 const count=r=>values.filter(v=>v.result===r).length;
 return {practiced:values.length,exact:count('exact'),learning:count('learning'),unclear:count('unclear'),skipped:count('skipped')};
}
