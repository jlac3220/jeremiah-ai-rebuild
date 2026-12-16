// Local practice progress and a simple Leitner spaced-repetition schedule.
// Practice progress is stored on this device only. It holds no transcripts,
// no audio and no identity, and it never counts as formal assessment credit.

export const STORAGE_KEY='jeremiah.practice.v1';
export const BOX_INTERVAL_DAYS=Object.freeze([0,1,3,7,14,30]); // index = box 0..5
const DAY=86400000;

export const emptyProgress=()=>({version:1,items:{}});

export function applyOutcome(progress,itemId,outcome,now=Date.now()){
 const prev=progress.items[itemId]||{box:0,dueAt:now,attempts:0,exactCount:0};
 let box=prev.box;
 // Exact after a hint, or after reading the verse first ('Read before you
 // try'), is aided recall: the box holds. Reading is never a lapse either.
 if(outcome.result==='exact')box=Math.min(BOX_INTERVAL_DAYS.length-1,box+(outcome.hints>0||outcome.studied?0:1));
 else if(outcome.result==='learning')box=0;
 // 'unclear' and 'skipped' leave the schedule as it was: a recognizer doubt is not a lapse.
 const unchanged=outcome.result==='unclear'||outcome.result==='skipped';
 const entry={box,attempts:prev.attempts+1,exactCount:prev.exactCount+(outcome.result==='exact'?1:0),
  lastPracticedAt:now,dueAt:unchanged?prev.dueAt:now+BOX_INTERVAL_DAYS[box]*DAY};
 return {...progress,items:{...progress.items,[itemId]:entry}};
}

// Due items first (oldest due first), then items never practiced, in source order.
export function selectRound(items,progress,{now=Date.now(),limit=5}={}){
 const due=items.filter(i=>progress.items[i.id]&&progress.items[i.id].dueAt<=now)
  .sort((a,b)=>progress.items[a.id].dueAt-progress.items[b.id].dueAt);
 const fresh=items.filter(i=>!progress.items[i.id]);
 return [...due,...fresh].slice(0,limit);
}

export function loadProgress(storage){
 try{
  const raw=storage?.getItem(STORAGE_KEY);
  const parsed=raw?JSON.parse(raw):null;
  if(!(parsed?.version===1&&parsed.items&&typeof parsed.items==='object'&&!Array.isArray(parsed.items)))return emptyProgress();
  // Keep only entries this build can schedule; a damaged entry is dropped.
  const items=Object.fromEntries(Object.entries(parsed.items).filter(([,e])=>e&&typeof e==='object'
   &&Number.isInteger(e.box)&&e.box>=0&&e.box<BOX_INTERVAL_DAYS.length&&Number.isFinite(e.dueAt))
   .map(([k,e])=>[k,{...e,attempts:Number.isFinite(e.attempts)?e.attempts:0,exactCount:Number.isFinite(e.exactCount)?e.exactCount:0}]));
  return {...parsed,items};
 }catch{return emptyProgress();}
}
export function saveProgress(storage,progress){
 try{storage?.setItem(STORAGE_KEY,JSON.stringify(progress));return true;}catch{return false;}
}
export function clearProgress(storage){try{storage?.removeItem(STORAGE_KEY);}catch{/* optional */}}
