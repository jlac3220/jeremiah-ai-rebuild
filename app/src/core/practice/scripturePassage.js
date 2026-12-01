// Learner-chosen Scripture for Practice with Jeremiah (prototype).
// A passage is one book, one chapter and a contiguous verse range. Its text
// comes ONLY from the existing KJV source behind Bible Support
// (/api/bible/chapter?translation=kjv, eBible.org eng-kjv2006). Nothing here
// authors, completes or repairs Scripture: if any verse in the range is
// missing from the source, the passage is reported unavailable instead.
// Arbitrary passages are memorization/recall only, never doctrinal teaching.
import {BIBLE_BOOKS,normalizeBibleBookName} from '../bible/bibleCatalog.js';
import {phrasesOf,spokenReference} from './practiceSource.js';

// One spoken answer is capped at 30 s (voiceEndpointer + server), so a
// passage must be sayable in one turn.
export const MAX_PASSAGE_VERSES=5;
export const MAX_PASSAGE_WORDS=60;
export const KJV_SOURCE_ID='kjv';

const wordCount=text=>String(text).split(/\s+/).filter(w=>/[A-Za-z0-9]/.test(w)).length;

// Strict book lookup. (findBibleBook falls back to Genesis, which must never
// happen when choosing Scripture to memorize.)
export function resolveBook(value){
 const target=normalizeBibleBookName(value);
 if(!target)return null;
 return BIBLE_BOOKS.find(b=>[b.name,b.osis,...(b.aliases||[])].some(n=>normalizeBibleBookName(n)===target))||null;
}

// "Psalms" is a book; a single psalm is cited as "Psalm".
const citeName=book=>book.osis==='Ps'?'Psalm':book.name;

export function passageReference(book,chapter,start,end=start){
 return `${citeName(book)} ${chapter}:${start}${end>start?`-${end}`:''}`;
}

// "John 3:16-17" -> {book, chapter, start, end} | null
export function parsePassage(text){
 const m=String(text||'').trim().match(/^((?:[123]\s*)?[A-Za-z][A-Za-z .]*?)\s+(\d+)\s*:\s*(\d+)(?:\s*[-–]\s*(\d+))?$/);
 if(!m)return null;
 const book=resolveBook(m[1]);
 const chapter=Number(m[2]),start=Number(m[3]),end=Number(m[4]||m[3]);
 if(!book||chapter<1||chapter>book.chapters||start<1||end<start)return null;
 return {book,chapter,start,end};
}

// Validates a selection against a loaded chapter and builds a practice item.
// Returns {item} or {error}: 'invalid' | 'unavailable' | 'too-many-verses' | 'too-long'.
export function passageItem({book,chapter,start,end=start},chapterData){
 if(!book||!Number.isInteger(chapter)||!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start)return {error:'invalid'};
 if(end-start+1>MAX_PASSAGE_VERSES)return {error:'too-many-verses'};
 if(chapterData?.translation!==KJV_SOURCE_ID||chapterData.book!==book.osis||Number(chapterData.chapter)!==chapter)return {error:'unavailable'};
 const byNumber=new Map((chapterData.verses||[]).map(v=>[Number(v.verse),String(v.text||'').replace(/\s+/g,' ').trim()]));
 const verses=[];
 for(let n=start;n<=end;n++){
  const text=byNumber.get(n);
  if(!text||!/[A-Za-z]/.test(text))return {error:'unavailable',missingVerse:n};
  verses.push({verse:n,text});
 }
 const kjvText=verses.map(v=>v.text).join(' ');
 if(wordCount(kjvText)>MAX_PASSAGE_WORDS)return {error:'too-long',words:wordCount(kjvText)};
 const reference=passageReference(book,chapter,start,end);
 return {item:Object.freeze({
  id:`${KJV_SOURCE_ID}:${reference}`,
  reference,
  spokenReference:spokenReference(reference),
  kjvText,
  excerpt:false,
  phrases:Object.freeze(phrasesOf(kjvText)),
  sourceId:KJV_SOURCE_ID,
  verses:Object.freeze(verses),
 })};
}

// Loads one KJV chapter from the existing Bible Support endpoint.
// Returns {chapter} or {error:'unavailable'|'restricted'|'offline', status?}.
export async function loadKjvChapter(book,chapter,{fetcher=globalThis.fetch}={}){
 if(!book||!Number.isInteger(chapter)||chapter<1||chapter>book.chapters)return {error:'unavailable'};
 if(typeof fetcher!=='function')return {error:'offline'};
 const params=new URLSearchParams({translation:KJV_SOURCE_ID,book:book.osis,chapter:String(chapter)});
 let res;
 try{res=await fetcher('/api/bible/chapter?'+params,{headers:{Accept:'application/json'}});}
 catch{return {error:'offline'};}
 if(!res?.ok)return {error:res?.status===403||res?.status===401?'restricted':'unavailable',status:res?.status};
 let data=null;
 try{data=await res.json();}catch{return {error:'unavailable',status:res.status};}
 if(data?.translation!==KJV_SOURCE_ID||data.book!==book.osis||Number(data.chapter)!==chapter||!Array.isArray(data.verses)||!data.verses.length)return {error:'unavailable',status:res.status};
 return {chapter:{translation:KJV_SOURCE_ID,book:book.osis,chapter,source:data.source||'eBible.org',sourceId:data.sourceId||'',
  verses:data.verses.map(v=>({verse:Number(v.verse),text:String(v.text||'')})).filter(v=>v.verse>0&&v.text)}};
}

export async function loadPassage(selection,opts){
 const loaded=await loadKjvChapter(selection?.book,selection?.chapter,opts);
 if(loaded.error)return loaded;
 return passageItem(selection,loaded.chapter);
}

export const PASSAGE_ERROR={
 invalid:'That reference is not a passage Jeremiah can practice. Choose a book, chapter and verses.',
 unavailable:'This passage could not be loaded from the KJV source, so it cannot be practiced right now. Nothing is filled in by guesswork.',
 restricted:'On this build, the KJV source only serves the lesson passages, so this passage can’t be opened here. Today’s Verse and the One True God verses still work.',
 offline:'The KJV source could not be reached. Check the connection and try again.',
 'too-many-verses':`Choose up to ${MAX_PASSAGE_VERSES} verses at a time.`,
 'too-long':`That passage is too long to say in one answer. Choose fewer verses (up to about ${MAX_PASSAGE_WORDS} words).`,
};
