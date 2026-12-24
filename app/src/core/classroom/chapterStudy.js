// What to study after a chapter (owner, Dec 24 2026: "give appropriate feedback and help
// the person understand what they should study ... questions and verse memorization").
// Only from what they answered and what the checker found. A question that was never
// answered is "still to answer", never a miss.
import LESSON from './content/OG_1_LESSON.js';

// The one verse to carry from each chapter: its own memory verse where it has one.
export const KEEP=Object.freeze(['Deuteronomy 6:4','Isaiah 44:6','Mark 12:29','1 Timothy 2:5','Deuteronomy 6:5']);
// Whole verses, as Practice teaches them. The lesson prints only the end of Isaiah 44:6.
const TEXT=new Map([...LESSON.instructionalMoves.flatMap(m=>m.scripture||[]).map(s=>[s.reference,s.text]),
 ['Isaiah 44:6','Thus saith the LORD the King of Israel, and his redeemer the LORD of hosts; I am the first, and I am the last; and beside me there is no God.']]);
export const keptText=reference=>TEXT.get(reference);
export const sameWords=(a,b)=>[a,b].map(s=>String(s).toLowerCase().replace(/[^a-z]+/g,' ').trim()).every((s,_,x)=>s===x[0]);
const clip=(s,n)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n);

// Kept beside each answer, so the reason is still there when they look back.
// coached: he helped them to it (owner, Dec 24 2026: "flag when someone gets coached").
export function feedbackFor(move,decision,coached=false){
 const missed=(decision.itemResults||[]).filter(r=>!r.correct).map(r=>r.message).filter(Boolean);
 const recall=move.interaction?.type==='scripture_recall';
 return {verdict:decision.verdict,...(coached||decision.supportedPass?{helped:true}:{}),
  why:clip((coached||decision.supportedPass)&&recall?'You said it with help. Practice it until it comes on your own.':missed.length?missed.slice(0,2).join(' '):recall?(decision.verdict==='strong'?'':'Some of the words were off. Say it a few more times with the verse in front of you, then without.'):decision.teacherMessage,420)};
}
export function chapterStudy(state,chapter,{knows=()=>false}={}){
 const c=LESSON.lessonChapters[chapter-1];if(!c)return null;
 const good=[],again=[],helped=[],open=[],seen=state.experience?.feedback||{};let said=null;
 for(const m of LESSON.instructionalMoves){
  if(m.standardIds?.[0]!==c.standardId||m.type==='teach'||m.type==='complete')continue;
  const recall=m.interaction?.type==='scripture_recall',f=seen[m.id],done=state.completedMoveIds?.includes(m.id);
  if(recall&&sameWords(m.interaction.expectedText,TEXT.get(m.interaction.reference)))said=done||f?.verdict==='strong';
  const item={id:m.id,title:m.title,ask:recall?`Say ${m.interaction.reference} from memory.`:m.prompt,verses:recall?[m.interaction.reference]:(m.scripture||[]).map(s=>s.reference).slice(0,3)};
  if(done||f?.verdict==='strong')good.push(item);
  else if(f?.helped)helped.push({...item,why:f.verdict==='unscored'?'':f.why});
  else if(f&&f.verdict!=='unscored')again.push({...item,why:f.why});
  else open.push({...item,...(f?{unchecked:true}:{})});
 }
 const reference=KEEP[chapter-1];
 return {chapter,title:c.title,good,helped,again,open,keep:{reference,kjv:TEXT.get(reference),known:Boolean(said)||knows(reference)}};
}
// For him, so the close is about what they really did.
export const studyForHim=s=>({
 ...(s.good.length?{they_have:s.good.map(q=>q.title)}:{}),
 ...(s.helped.length?{had_with_your_help:s.helped.map(q=>q.title)}:{}),
 ...(s.again.length?{go_over_again:s.again.map(q=>({question:q.title,why:q.why,read:q.verses}))}:{}),
 verse_to_keep:{reference:s.keep.reference,kjv:s.keep.kjv,they_already_know_it:s.keep.known},
});
