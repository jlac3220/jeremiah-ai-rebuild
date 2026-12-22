// My verses: what the learner has, in one list (owner, Dec 22 2026: the page
// tracks learning but never showed it). Reads the same on-device records as
// the rest of Practice and writes nothing.
import {MASTERY_RULE,countsAsDue} from './masteryEvidence.js';
import {nextDue,phrasesFor} from './memoryLesson.js';

const midnight=t=>{const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());};

// Waiting for a review now. The same rule that picks the review on the card.
export const isDue=(e,now=Date.now())=>Boolean(e.masteredAt?e.review:e.streak.length&&countsAsDue(e.streak,now));
export const dueCount=(ledger,now=Date.now())=>Object.values(ledger.items||{}).filter(e=>isDue(e,now)).length;

const ORDER={due:0,learning:1,learned:2,mastered:3};
export function myVerses(ledger,store,now=Date.now()){
 const rows=[];
 const items=ledger.items||{};
 for(const [key,e] of Object.entries(items)){
  if(!e.streak.length&&!e.masteredAt)continue;
  const status=isDue(e,now)?'due':e.masteredAt?'mastered':'learned';
  const days=Math.max(1,Math.round((midnight(nextDue(e))-midnight(now))/86400000));
  rows.push({key,item:e.item,status,checks:e.masteredAt?MASTERY_RULE.successes:e.streak.length,at:e.masteredAt||e.streak.at(-1),
   line:status==='due'?'Review today':status==='mastered'?'Mastered':days===1?'Back tomorrow':`Back in ${days} days`});
 }
 for(const [key,e] of Object.entries(store.items||{})){
  if(!e.item||rows.some(r=>r.key===key))continue;
  const missed=Boolean(items[key]?.history?.length);
  const n=phrasesFor(e.item).length,known=Math.min(n,e.phrasesKnown||0);
  if(!known&&!e.ordered&&!missed&&key!==store.current)continue;
  rows.push({key,item:e.item,status:'learning',checks:0,at:e.updatedAt||0,
   line:known>=n?'Ready to say it':known?`${known} of ${n} parts filled in`:e.ordered?'Words in order':'Just started'});
 }
 return rows.sort((a,b)=>ORDER[a.status]-ORDER[b.status]||b.at-a.at);
}
export const learnedCount=rows=>rows.filter(r=>r.status!=='learning').length;
