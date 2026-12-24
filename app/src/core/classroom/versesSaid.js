// Which of the lesson's verses he read out loud, and how much of each (owner, Dec 24
// 2026: "track the verses he is showing while teaching"). Found in his words, so it says
// what he did, not what he was given.
import LESSON from './content/OG_1_LESSON.js';

const words=s=>String(s).toLowerCase().replace(/[\u2018\u2019']/g,'').split(/[^a-z0-9]+/).filter(Boolean);
const VERSES=[...new Map(LESSON.instructionalMoves.flatMap(m=>m.scripture||[]).map(s=>[s.reference,words(s.text)]))];
const ENOUGH=5; // words in a row before it is the verse and not just talk
function longest(said,verse){
 let best={n:0,at:0},row=[];
 for(let i=0;i<said.length;i++){
  const next=[];
  for(let j=0;j<verse.length;j++)if(said[i]===verse[j]){next[j]=(row[j-1]||0)+1;if(next[j]>best.n)best={n:next[j],at:i-next[j]+1};}
  row=next;
 }
 return best;
}
// first: the verses that belong to this part, for words two verses share.
export function versesSaid(text,first=[]){
 const said=words(text),taken=new Set(),out=[];
 VERSES.map(([ref,verse])=>({ref,verse,...longest(said,verse)})).filter(v=>v.n>=Math.min(ENOUGH,v.verse.length))
  .sort((a,b)=>b.n-a.n||Number(first.includes(b.ref))-Number(first.includes(a.ref)))
  .forEach(v=>{
   const span=Array.from({length:v.n},(_,i)=>v.at+i);if(span.some(i=>taken.has(i)))return;
   span.forEach(i=>taken.add(i));out.push({ref:v.ref,all:v.n===v.verse.length,at:v.at});
  });
 return out.sort((a,b)=>a.at-b.at).map(({ref,all})=>({ref,all}));
}
