// The exact words a person keeps missing (owner, Dec 24 2026: Practice "should be a place
// to get really good at scripture recall"). Every time a verse is said with nothing
// showing, the words that were wrong are remembered by their place in it. A word leaves
// after it has been right twice. Positions only; what the person said is never kept.
import {diffRecallWords,normalizeRecall} from '../classroom/scriptureRecall.js';
import {checkRecall,recallWords} from './speechAmbiguity.js';
import {passageKey} from './masteryEvidence.js';

export const WEAK_KEY='jeremiah.practice.weak.v1';
export const CLEAN_NEEDED=2,ROUND=5;
const TAIL=3; // lost the thread: only where it was lost, not every word after it
export function loadWeak(storage){
 try{const v=JSON.parse(storage?.getItem(WEAK_KEY)||'null');if(v?.version===1&&v.items&&typeof v.items==='object')return v;}catch{/* start over */}
 return {version:1,items:{}};
}
export function saveWeak(storage,weak){try{storage?.setItem(WEAK_KEY,JSON.stringify(weak));}catch{/* optional */}}

const shownWords=text=>String(text).split(/\s+/).filter(w=>/[A-Za-z0-9]/.test(w));
// Checked words back to the words on screen: "sons-in-law" is checked as three.
const places=text=>shownWords(text).flatMap((w,i)=>normalizeRecall(w).map(()=>i));

// Where in the verse the wrong words are, by their place on screen.
export function missedPlaces(item,transcript,{source='voice'}={}){
 const at=places(item.kjvText),{steps}=diffRecallWords(normalizeRecall(item.kjvText),normalizeRecall(recallWords(item,transcript,source)));
 let i=0,end=steps.length;const out=new Set();
 while(end>0&&steps[end-1].type==='missing')end--;
 steps.forEach((s,n)=>{
  if(s.type==='same'){i++;return;}
  if(s.type==='extra'){out.add(at[Math.min(i,at.length-1)]);return;}
  if(n<end+TAIL)out.add(at[i]);
  i++;
 });
 return [...out].filter(Number.isInteger).sort((a,b)=>a-b);
}
const snap=item=>({id:item.id,reference:item.reference,spokenReference:item.spokenReference,kjvText:item.kjvText,phrases:[...(item.phrases||[item.kjvText])],excerpt:Boolean(item.excerpt),passage:Boolean(item.passage),verseCount:item.verseCount||1,sourceId:item.sourceId||null,source:item.source||null});

function change(weak,item,f){
 const key=passageKey(item),words=f({...(weak.items[key]?.words||{})}),items={...weak.items};
 if(Object.keys(words).length)items[key]={item:snap(item),words};else delete items[key];
 return {...weak,items};
}
const missed=(words,list,now)=>{for(const i of list)words[i]={misses:(words[i]?.misses||0)+1,clean:0,at:now};return words;};
const right=(words,list)=>{for(const i of list){const w=words[i];if(!w)continue;if(w.clean+1>=CLEAN_NEEDED)delete words[i];else words[i]={...w,clean:w.clean+1};}return words;};

// One whole verse, said or typed with only the reference showing.
export function noteRecall(weak,item,transcript,{source='voice',confidence=null,helped=false,now=Date.now()}={}){
 if(!item?.kjvText)return weak;
 const c=checkRecall(item,transcript,{source,confidence});
 // Nothing heard, or a word the microphone may have got wrong, is not a miss.
 if(['empty','ambiguous'].includes(c.status))return weak;
 if(c.status==='exact')return helped?weak:change(weak,item,w=>right(w,Object.keys(w)));
 // Barely any of the verse: they tried something else, or only began.
 const list=missedPlaces(item,transcript,{source}),n=shownWords(item.kjvText).length;
 return list.length>n*.6?weak:change(weak,item,w=>missed(w,list,now));
}

// A spot is one phrase of a verse with the words that slip in it.
export function weakSpots(weak,{only=null}={}){
 const out=[];
 for(const [key,{item,words}] of Object.entries(weak.items)){
  if(only&&key!==only)continue;
  let from=0;
  item.phrases.forEach((text,p)=>{
   const all=text.split(/\s+/).filter(Boolean),n=shownWords(text).length,mine=[];let k=from;
   const parts=all.map(t=>{const word=/[A-Za-z0-9]/.test(t);const i=word?k++:-1,slips=word&&Boolean(words[i]);if(slips)mine.push(i);return {text:t,slips};});
   from+=n;
   if(mine.length)out.push({key,item,phrase:p,text,before:item.phrases[p-1]||'',parts,places:mine,misses:Math.max(...mine.map(i=>words[i].misses)),at:Math.max(...mine.map(i=>words[i].at||0))});
  });
 }
 return out.sort((a,b)=>b.misses-a.misses||b.at-a.at);
}
export const spotRight=(weak,spot)=>change(weak,spot.item,w=>right(w,spot.places));
export function checkSpot(spot,transcript,opts){return checkRecall({...spot.item,kjvText:spot.text,phrases:[spot.text]},transcript,opts);}
