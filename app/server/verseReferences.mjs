// The verse under what he said (owner, Dec 23 2026: "I'd like a verse reference
// at the end. He doesn't need to say it."). Worked out from his words, never
// guessed by the model: a quotation is found in the KJV text itself; a story
// told without one gets the passage he read to tell it.
import STUDY_PASSAGES from './data/studyPassages.mjs';
import {normalizeWords} from '../prototypes/jeremiah-live/safety/scripture.mjs';
import {writeReferences} from '../src/core/bible/spokenReference.js';
const spell=n=>n.replace(/([a-z])\1+/g,'$1');
const norm=t=>spell(normalizeWords(t));
let index=null;
function chapters(){
 return index||(index=Object.entries(STUDY_PASSAGES).map(([name,verses])=>{
  let text=' ';const starts=[];
  verses.forEach(v=>{starts.push(text.length);text+=norm(v)+' ';});
  return {name,text,starts};
 }));
}
const verseAt=(c,at)=>{let i=0;while(i+1<c.starts.length&&c.starts[i+1]<=at)i++;return i+1;};
const chapterOf=passage=>String(passage).split(':')[0];
export function findQuotation(quote,read=[]){
 const n=norm(quote);if(n.split(' ').length<4)return null;
 const hits=chapters().filter(c=>c.text.includes(' '+n+' '));if(!hits.length)return null;
 // The same words can stand in two places (Mark 12 quotes Deuteronomy 6): the
 // passage he just read is the one he means.
 const recent=[...read].reverse().map(chapterOf);
 const c=hits.sort((a,b)=>rank(recent,a.name)-rank(recent,b.name))[0];
 if(hits.length>1&&!recent.includes(c.name))return null; // not certain: show nothing
 const at=c.text.indexOf(' '+n+' ')+1,from=verseAt(c,at),to=verseAt(c,at+n.length-1);
 return `${c.name}:${from}${to>from?'-'+to:''}`;
}
const rank=(recent,name)=>{const i=recent.indexOf(name);return i<0?99:i;};
const COMMON=new Set('about after again because before could their there these those which while would where people jesus things every other people heard ghost'.split(' '));
const telling=t=>new Set(normalizeWords(t).split(' ').filter(w=>w.length>4&&!COMMON.has(w)));
// The chapters he has named so far. "Peter told them, in Acts 2, ..." says which
// one a short quotation comes from, even when he did not stop to open it.
const named=t=>[...t.matchAll(/((?:[1-3] )?[A-Z][a-z]+(?: of Solomon)?) (\d{1,3})(?::\d{1,3})?/g)].map(m=>`${m[1]==='Psalm'?'Psalms':m[1]} ${m[2]}`).filter(n=>STUDY_PASSAGES[n]);
// Told in his own words with the chapter named ("Romans 10, where Paul says..."):
// the one verse there that shares the most of that sentence, or nothing.
function toldFrom(said){
 const out=[];
 for(const sentence of said.split(/(?<=[.!?])\s+/))for(const name of named(sentence).slice(0,1)){
  const given=Number(sentence.split(name)[1]?.match(/^:(\d+)/)?.[1]);
  if(given){if(STUDY_PASSAGES[name][given-1]&&!out.includes(`${name}:${given}`))out.push(`${name}:${given}`);continue;}
  const words=new Set(norm(sentence).split(' ').filter(w=>w.length>3&&!COMMON.has(w)));
  const scored=STUDY_PASSAGES[name].map((v,i)=>({n:new Set(norm(v).split(' ').filter(w=>words.has(w))).size,verse:i+1})).sort((a,b)=>b.n-a.n);
  if(scored[0].n>=3&&scored[0].n>(scored[1]?.n||0)&&!out.includes(`${name}:${scored[0].verse}`))out.push(`${name}:${scored[0].verse}`);
 }
 return out.slice(0,2);
}
export function versesFor(text,read=[]){
 const passages=(Array.isArray(read)?read:[]).filter(p=>typeof p==='string'&&STUDY_PASSAGES[chapterOf(p)]).slice(-12);
 const said=writeReferences(String(text||'').slice(0,4000)),out=[];
 for(const m of said.matchAll(/["\u201c]([^"\u201c\u201d]{3,400})["\u201d]/g)){const r=findQuotation(m[1],[...passages,...named(said.slice(m.index)).slice(0,1),...named(said.slice(0,m.index))]);if(r&&!out.includes(r))out.push(r);}
 if(out.length)return out.slice(0,3);
 const told=toldFrom(said);if(told.length||!passages.length)return told;
 const words=telling(said);let best=null,most=0;
 for(const p of [...new Set(passages)].reverse()){
  const [name,range]=[chapterOf(p),p.split(':')[1]||''],[from,to]=range.split('-').map(Number);
  const theirs=telling((STUDY_PASSAGES[name]).slice((from||1)-1,to||from||undefined).join(' '));
  const n=[...words].filter(w=>theirs.has(w)).length;if(n>most){most=n;best=p;}
 }
 return most>=5?[best]:[];
}
