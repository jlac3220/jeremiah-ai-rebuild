// "In Matthew twenty-eight" is what a call sounds like; "Matthew 28" is what can
// be tapped and looked up. Only a number right after a Bible book is changed.
import {BIBLE_BOOKS} from './bibleCatalog.js';
const ONES=['one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const TENS=['twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
const SMALL=`(?:(?:${TENS.join('|')})(?:[- ](?:${ONES.slice(0,9).join('|')}))?|${[...ONES].reverse().join('|')})`;
const NUMBER=`(?:(?:one|a) hundred(?: and)?(?:[- ]${SMALL})?|${SMALL})`;
export function numberOf(words){
 let n=0;for(const w of words.toLowerCase().split(/[-\s]+/)){if(w==='hundred')n=100;else if(TENS.includes(w))n+=20+10*TENS.indexOf(w);else if(ONES.includes(w)&&!(n===0&&/hundred/i.test(words)))n+=ONES.indexOf(w)+1;}
 return n;
}
const NAMES=[...new Set(BIBLE_BOOKS.flatMap(b=>b.name==='Psalms'?['Psalms','Psalm']:[b.name.replace(/^[1-3] /,'')]))].sort((a,b)=>b.length-a.length).join('|');
const NTH={first:'1',second:'2',third:'3'};
const SAID=new RegExp(`\\b(?:(First|Second|Third) )?(${NAMES})(?: chapter)? (${NUMBER}|\\d{1,3})\\b(?:,? verse (${NUMBER}|\\d{1,3})\\b)?`,'g');
const value=w=>/^\d/.test(w)?Number(w):numberOf(w);
// "Mark two things" and "Job one" are not passages.
const ORDINARY=new Set(['Mark','Job','Numbers','Acts','Judges']);
export function writeReferences(text){
 return String(text||'').replace(SAID,(all,nth,book,chapter,verse,at,whole)=>{
  if(ORDINARY.has(book)&&!verse&&!/\b(?:in|to|at|from|of|see|read|open|and|is)\s*$/i.test(whole.slice(0,at)))return all;
  const name=(nth?NTH[nth.toLowerCase()]+' ':'')+book,b=BIBLE_BOOKS.find(x=>x.name===(book==='Psalm'?'Psalms':name));
  const c=value(chapter);if(!b||!c||c>b.chapters)return all;
  return `${name} ${c}${verse?':'+value(verse):''}`;
 });
}
