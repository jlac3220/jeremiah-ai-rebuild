// Local, deterministic review aids for a spoken answer (owner direction,
// Nov 30 2026, after the first real iPhone test). Rules:
//  - Nothing is removed silently. Every check below only FLAGS text for the
//    learner; any change happens only when the learner taps an explicit fix.
//  - No check sees the expected answer (KJV text or rubric), so review can
//    never bias a transcript toward the "right" words or supply missing words.
//  - No audio or text leaves the device for this review.
// Recording "takes" (what the microphone produced, before learner edits) are
// kept in sessionStorage for this browser tab only, for side-by-side
// comparison. Only the learner-confirmed textbox answer is ever graded.

const words=text=>String(text||'').trim().split(/\s+/).filter(Boolean);
const bare=word=>word.toLowerCase().replace(/[^\p{L}\p{N}']/gu,'');

// Explicit spoken self-corrections. Flag only; meaning is the learner's call.
const CORRECTION_PATTERNS=[
 /\b(i mean|sorry|scratch that|let me (?:start|try|say (?:it|that)) (?:again|over)|start(?:ing)? (?:again|over)|no,? wait|wait,? no|actually,? no|let me rephrase)\b/i
];

// A run of 3+ words said twice in a row ("hear o israel hear o israel") is
// usually a restart or a second recitation picked up by the microphone.
export function findRepeatedRuns(text,minRun=3){
 const list=words(text),keys=list.map(bare),found=[];
 let i=0;
 while(i<list.length){
  let best=0;
  for(let len=Math.floor((list.length-i)/2);len>=minRun;len--){
   let same=true;
   for(let k=0;k<len;k++)if(!keys[i+k]||keys[i+k]!==keys[i+len+k]){same=false;break;}
   if(same){best=len;break;}
  }
  if(best){found.push({start:i,length:best,text:list.slice(i,i+best).join(' ')});i+=best*2;}
  else i++;
 }
 return found;
}

// Remove ONE occurrence of a flagged repeat: only called from an explicit tap.
export function removeRepeatedRun(text,run){
 const list=words(text);
 if(!run||run.start<0||run.start+run.length*2>list.length)return String(text||'');
 return [...list.slice(0,run.start),...list.slice(run.start+run.length)].join(' ');
}

export function reviewFlags(text){
 const flags=[];
 for(const run of findRepeatedRuns(text))flags.push({type:'repeat',run,message:`You may have said “${run.text}” twice.`});
 const list=words(text);
 for(let i=1;i<list.length;i++){
  if(bare(list[i])&&bare(list[i])===bare(list[i-1])&&!flags.some(f=>f.type==='repeat'&&i>=f.run.start&&i<f.run.start+f.run.length*2))
   flags.push({type:'stutter',word:list[i],message:`“${list[i-1]} ${list[i]}”: a repeated word, possibly a false start.`});
 }
 for(const pattern of CORRECTION_PATTERNS){
  const match=String(text||'').match(pattern);
  if(match)flags.push({type:'self-correction',phrase:match[0],message:`You said “${match[0]}”. If you corrected yourself, remove the part you didn’t mean.`});
 }
 return flags;
}

// Undo one recording without touching anything the learner typed before it.
// If the learner edited after recording, Jeremiah won't guess: it returns null
// and the learner edits the box directly.
export function removeTake(value,take){
 const current=String(value||'');
 if(!take)return null;
 if(current===take.after)return take.before;
 const inserted=take.after.slice(take.before.replace(/\s+$/,'').length).trim();
 if(inserted&&current.trimEnd().endsWith(inserted)){
  return current.trimEnd().slice(0,current.trimEnd().length-inserted.length).replace(/\s+$/,'');
 }
 return null;
}

// Put back the exact words the microphone heard for one recording (undo the
// spelling/punctuation tidy-up). Same rule as removeTake: if the learner has
// edited that part since, return null rather than guess.
export function untidyTake(value,take){
 const current=String(value||'');
 if(!take||!take.changes?.length||!take.shown)return null;
 const base=take.before.replace(/\s+$/,'');
 const shown=take.after.slice(base.length).trim();
 const raw=String(take.heard||'').trim();
 const rawJoined=base?raw:raw.charAt(0).toUpperCase()+raw.slice(1);
 if(current===take.after)return base?base+' '+rawJoined:rawJoined;
 const end=current.trimEnd();
 if(shown&&end.endsWith(shown))return end.slice(0,end.length-shown.length)+rawJoined;
 return null;
}

const takesKey=id=>'og1.voice.takes:'+id;
function session(){try{return typeof window!=='undefined'?window.sessionStorage:null;}catch{return null;}}
export function loadTakes(id){try{return JSON.parse(session()?.getItem(takesKey(id))||'[]');}catch{return [];}}
export function saveTakes(id,takes){try{session()?.setItem(takesKey(id),JSON.stringify(takes.slice(-12)));}catch{/* comparison is a convenience */}}
