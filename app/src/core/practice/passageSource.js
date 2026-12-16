// Learner-selected Scripture for Practice with Jeremiah (prototype).
// A chosen passage becomes an ordinary practice item, so the same recall
// session, checking and voice loop run unchanged. The words come only from the
// app's existing KJV chapter source (/api/bible/chapter, eBible.org KJV, the
// same source Bible Support reads). Nothing is typed in, paraphrased or filled
// in here: if any verse in the range is missing, the passage is refused rather
// than practiced with a gap.
//
// This is memorization only. Choosing a passage never produces teaching or
// doctrine; Jeremiah only says the reference, fixed feedback lines and the
// verse words themselves.
import {BIBLE_BOOKS,normalizeBibleBookName} from '../bible/bibleCatalog.js';
import {phrasesOf,spokenReference} from './practiceSource.js';

// One spoken answer is at most 30 seconds of audio (TRANSCRIBE_LIMITS.maxMs),
// so a passage is kept to what can be recited inside that.
export const MAX_PASSAGE_VERSES=6;
export const MAX_PASSAGE_WORDS=70;
export const PASSAGE_SOURCE_ID='kjv-passage';

export const PASSAGE_ERROR=Object.freeze({
 book:'Choose a book of the Bible.',
 chapter:'That chapter is not in this book.',
 range:'Choose a starting verse, and an ending verse that comes after it.',
 'too-many':`Choose up to ${MAX_PASSAGE_VERSES} verses at a time.`,
 'too-long':`That passage is longer than one spoken answer allows (about ${MAX_PASSAGE_WORDS} words). Choose fewer verses.`,
 'missing-verse':'That verse is not in this chapter of the KJV source.',
 scope:'Choosing your own passage is not available on this build. Practice the lesson verses instead.',
 'not-found':'That chapter could not be found in the KJV source.',
 network:'The Bible text could not be loaded. Check the connection and try again.',
 source:'The Bible text could not be loaded right now. Try again in a moment.',
});

export const BOOKS=BIBLE_BOOKS.map(b=>Object.freeze({osis:b.osis,name:b.name,chapters:b.chapters,testament:b.testament}));
// Exact name, OSIS id or alias only. (The catalog's own lookup falls back to
// Genesis for an unknown name; a passage must never silently change book.)
export function findBook(value){
 const target=normalizeBibleBookName(value);
 if(!target)return null;
 const b=BIBLE_BOOKS.find(x=>[x.name,x.osis,...(x.aliases||[])].some(n=>normalizeBibleBookName(n)===target));
 return b?BOOKS.find(x=>x.osis===b.osis):null;
}

const wordCount=text=>String(text).split(/\s+/).filter(w=>/[A-Za-z0-9]/.test(w)).length;
// Source clean-up only (paragraph marks, spacing). Words and punctuation are kept as given.
export const cleanVerseText=text=>String(text??'').replace(/[¶§]/g,' ').replace(/\s+/g,' ').trim();

export function passageReference(book,chapter,from,to){
 return `${book.name} ${chapter}:${from}${to>from?`-${to}`:''}`;
}

// verses: [{verse, text}] for the whole chapter, as the KJV source returned it.
// Returns {item} or {error, verse?}.
export function buildPassageItem({book,chapter,from,to=from,verses}){
 const b=typeof book==='string'?findBook(book):book;
 if(!b)return {error:'book'};
 chapter=Number(chapter);from=Number(from);to=Number(to);
 if(!Number.isInteger(chapter)||chapter<1||chapter>b.chapters)return {error:'chapter'};
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from)return {error:'range'};
 if(to-from+1>MAX_PASSAGE_VERSES)return {error:'too-many'};
 const byNumber=new Map((verses||[]).map(v=>[Number(v.verse),cleanVerseText(v.text)]));
 const texts=[];
 for(let n=from;n<=to;n++){
  const text=byNumber.get(n);
  if(!text||!/[A-Za-z]/.test(text))return {error:'missing-verse',verse:n};
  texts.push(text);
 }
 const kjvText=texts.join(' ');
 if(wordCount(kjvText)>MAX_PASSAGE_WORDS)return {error:'too-long'};
 const reference=passageReference(b,chapter,from,to);
 return {item:Object.freeze({
  id:`${PASSAGE_SOURCE_ID}:${b.osis}.${chapter}.${from}-${to}`,
  reference,
  spokenReference:spokenReference(reference),
  kjvText,
  excerpt:false,
  passage:true,
  verseCount:to-from+1,
  verses:Object.freeze(texts.map((text,i)=>Object.freeze({verse:from+i,text}))),
  phrases:Object.freeze(phrasesOf(kjvText)),
  sourceId:PASSAGE_SOURCE_ID,
 })};
}

// Loads one KJV chapter from the app's existing Bible route.
// Returns {verses} or {error} (a PASSAGE_ERROR key). Never invents text.
export async function loadKjvChapter(book,chapter,{fetcher=globalThis.fetch?.bind(globalThis)}={}){
 const b=typeof book==='string'?findBook(book):book;
 if(!b)return {error:'book'};
 if(!Number.isInteger(Number(chapter))||chapter<1||chapter>b.chapters)return {error:'chapter'};
 if(typeof fetcher!=='function')return {error:'network'};
 let res;
 try{res=await fetcher('/api/bible/chapter?'+new URLSearchParams({translation:'kjv',book:b.osis,chapter:String(chapter)}),{headers:{Accept:'application/json'}});}
 catch{return {error:'network'};}
 if(res.status===403)return {error:'scope'};
 if(res.status===404||res.status===400)return {error:'not-found'};
 if(!res.ok)return {error:'source'};
 let data;
 try{data=await res.json();}catch{return {error:'source'};}
 if(data?.translation&&data.translation!=='kjv')return {error:'source'};
 const verses=(Array.isArray(data?.verses)?data.verses:[])
  .map(v=>({verse:Number(v?.verse),text:cleanVerseText(v?.text)}))
  .filter(v=>Number.isInteger(v.verse)&&v.verse>0&&v.text);
 if(!verses.length)return {error:'source'};
 return {verses,source:data.source||'eBible.org',sourceId:data.sourceId||null};
}
