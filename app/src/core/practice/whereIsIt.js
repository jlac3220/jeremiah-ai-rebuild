// Name the reference (owner, Dec 24 2026): the verse is on the screen, you say where it
// is. Four real references to pick from at first; once a verse has been placed right
// twice, you type it. A miss comes round again before the round ends. It never changes
// what counts as learned or mastered.
import {STARTING_LIST} from './mainVerses.js';
import {TODAY_POOL,parseStandardReference} from './standardsPractice.js';

export const WHERE_KEY='jeremiah.practice.where.v1',ROUND=5,TYPE_AFTER=2;
export function loadWhere(storage){
 try{const v=JSON.parse(storage?.getItem(WHERE_KEY)||'null');if(v?.version===1&&v.items&&typeof v.items==='object')return v;}catch{/* start over */}
 return {version:1,items:{}};
}
export function saveWhere(storage,v){try{storage?.setItem(WHERE_KEY,JSON.stringify(v));}catch{/* optional */}}

// "first timothy chapter 2 verse 5", "acts 2 38" -> the passage. Null when it isn't one.
const ORD={first:'1',second:'2',third:'3','1st':'1','2nd':'2','3rd':'3'};
export function typedPlace(text){
 const t=String(text||'').toLowerCase().replace(/[–—]/g,'-').replace(/^(first|second|third|1st|2nd|3rd)\b/,w=>ORD[w]).replace(/\b(chapter|verses?)\b/g,' ').replace(/[.,]/g,' ').replace(/\s+/g,' ').trim()
  .replace(/^(.*[a-z]) (\d+) ?[: ] ?(\d+(?: ?- ?\d+)?)$/,'$1 $2:$3');
 return parseStandardReference(t);
}
const place=r=>parseStandardReference(r);
const overlap=(a,b)=>a.book.osis===b.book.osis&&a.chapter===b.chapter&&a.from<=b.to&&b.from<=a.to;
// right: it starts at that verse. near: right chapter, wrong verse.
export function checkPlace(reference,text){
 const want=place(reference),got=typedPlace(text);
 if(!got)return 'unclear';
 if(got.book.osis!==want.book.osis||got.chapter!==want.chapter)return 'wrong';
 return got.from===want.from?'right':'near';
}
const shuffle=(list,random)=>{const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
export function choicesFor(reference,others=[],random=Math.random){
 const me=place(reference),used=[me],picks=[];
 const pool=shuffle([...new Set([...others,...STARTING_LIST,...TODAY_POOL.map(i=>i.reference)])],random).map(r=>[r,place(r)]).filter(([,p])=>p);
 const take=(list,n)=>{for(const [r,p] of list){if(picks.length>=n)return;if(used.some(u=>overlap(u,p)))continue;used.push(p);picks.push(r);}};
 take(pool.filter(([,p])=>p.book.osis===me.book.osis),2); // the ones worth telling apart
 take(pool,3);
 return shuffle([reference,...picks],random);
}
// Fewest right first, so the ones you can't place come up most.
export function whereRound(items,where,{random=Math.random,limit=ROUND}={}){
 const list=[...new Map(items.filter(i=>i?.kjvText&&!i.excerpt&&place(i.reference)).map(i=>[i.reference,i])).values()],refs=list.map(i=>i.reference);
 return shuffle(list,random).sort((a,b)=>(where.items[a.reference]?.right||0)-(where.items[b.reference]?.right||0)).slice(0,limit)
  .map(item=>({item,type:(where.items[item.reference]?.right||0)>=TYPE_AFTER,choices:choicesFor(item.reference,refs,random)}));
}
// A miss starts that verse over at picking.
export function notePlace(where,reference,ok,now=Date.now()){
 return {...where,items:{...where.items,[reference]:{right:ok?(where.items[reference]?.right||0)+1:0,at:now}}};
}
