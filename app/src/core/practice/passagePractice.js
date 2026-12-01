// Learner-chosen Scripture practice: any contiguous KJV passage becomes a
// practice item. The text comes ONLY from the app's KJV source (the same
// /api/bible/chapter feed Bible Support reads). If any verse in the range is
// missing or empty the passage is refused: nothing is filled in, paraphrased
// or generated. The expected words are used only to check the learner's
// answer on this device; they are never sent with the audio.
import {BIBLE_BOOKS,loadBibleChapter,normalizeBibleBookName} from '../bible/bibleCatalog.js';
import {phrasesOf,spokenReference} from './practiceSource.js';

// One spoken turn is capped at 30 s of audio by the transcriber, so a passage
// must fit comfortably in one breath-paced answer.
export const PASSAGE_LIMITS=Object.freeze({maxVerses:5,maxWords:75});

export class PassageError extends Error{
 constructor(code,message){super(message);this.name='PassageError';this.code=code;}
}

const ALIASES={gen:'Gen',ex:'Exod',exod:'Exod',lev:'Lev',num:'Num',deut:'Deut',josh:'Josh',judg:'Judg',
 '1sam':'1Sam','2sam':'2Sam','1kgs':'1Kgs','2kgs':'2Kgs',ps:'Ps',psa:'Ps',psalm:'Ps',prov:'Prov',eccl:'Eccl',
 isa:'Isa',jer:'Jer',ezek:'Ezek',dan:'Dan',hos:'Hos',mic:'Mic',hab:'Hab',zech:'Zech',mal:'Mal',
 matt:'Matt',mk:'Mark',lk:'Luke',jn:'John',rom:'Rom','1cor':'1Cor','2cor':'2Cor',gal:'Gal',eph:'Eph',
 phil:'Phil',col:'Col','1thess':'1Thess','2thess':'2Thess','1tim':'1Tim','2tim':'2Tim',tit:'Titus',
 heb:'Heb',jas:'Jas',james:'Jas','1pet':'1Pet','2pet':'2Pet',rev:'Rev'};

export function findBook(name){
 const key=normalizeBibleBookName(String(name||'').replace(/^III\s+/,'3 ').replace(/^II\s+/,'2 ').replace(/^I\s+/,'1 '));
 if(!key)return null;
 return BIBLE_BOOKS.find(b=>b.osis===ALIASES[key]||[b.name,b.osis,...(b.aliases||[])].some(n=>normalizeBibleBookName(n)===key))||null;
}

// KJV convention: "Psalm 23:1", not "Psalms 23:1".
export function passageReference(book,chapter,from,to=from){
 const name=book.osis==='Ps'?'Psalm':book.name;
 return `${name} ${chapter}:${from}${to!==from?'-'+to:''}`;
}

// "Gen. 2:15–17", "I John 1:8-10", "Psalm 23:1" -> {book,chapter,from,to,reference}.
// Whole-chapter references are not passages and return null.
export function parsePassageReference(text){
 const m=String(text||'').replace(/[–—]/g,'-').trim().match(/^((?:[1-3]|I{1,3})\s+)?([A-Za-z][A-Za-z .]*?)\.?\s+(\d+):(\d+)(?:-(\d+))?\b/);
 if(!m)return null;
 const book=findBook((m[1]||'')+m[2]);
 const chapter=Number(m[3]),from=Number(m[4]),to=m[5]?Number(m[5]):from;
 if(!book||chapter<1||chapter>book.chapters||from<1||to<from)return null;
 return {book,chapter,from,to,reference:passageReference(book,chapter,from,to)};
}

const clean=text=>String(text||'').replace(/\s+/g,' ').trim();
const wordCount=text=>clean(text).split(' ').filter(w=>/[A-Za-z0-9]/.test(w)).length;

// Builds the practice item from verses already loaded from the KJV source.
export function passageItem({book,chapter,from,to=from,verses}){
 const reference=passageReference(book,chapter,from,to);
 if(to-from+1>PASSAGE_LIMITS.maxVerses)throw new PassageError('too-long',`Choose up to ${PASSAGE_LIMITS.maxVerses} verses at a time.`);
 const byNumber=new Map((verses||[]).map(v=>[Number(v.verse),clean(v.text)]));
 const parts=[];
 for(let v=from;v<=to;v++){
  const text=byNumber.get(v);
  if(!text)throw new PassageError('missing',`${passageReference(book,chapter,v)} is not in the KJV text we have, so it can't be practiced.`);
  parts.push(text);
 }
 const kjvText=parts.join(' ');
 if(wordCount(kjvText)>PASSAGE_LIMITS.maxWords)throw new PassageError('too-long','That passage is too long to say in one answer. Choose fewer verses.');
 return Object.freeze({
  id:'kjv:'+reference,reference,spokenReference:spokenReference(reference),kjvText,excerpt:false,
  phrases:Object.freeze(phrasesOf(kjvText)),sourceId:'kjv',verses:Object.freeze(parts),
 });
}

// Loads a passage from the KJV source. Errors are PassageErrors with a plain
// message the learner can read: 'invalid' | 'source-unavailable' | 'missing' | 'too-long'.
export async function loadPassage({book,chapter,from,to=from},{loadChapter=loadBibleChapter}={}){
 if(!book||!Number.isInteger(chapter)||chapter<1||chapter>book.chapters||!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from)
  throw new PassageError('invalid','Choose a book, a chapter and the verses to practice.');
 let data;
 try{data=await loadChapter('kjv',book,chapter);}
 catch{throw new PassageError('source-unavailable','The KJV text for this passage can’t be loaded on this build right now (the connection, or a build that serves only lesson chapters). Lesson verses still work.');}
 if(String(data?.translation||'').toLowerCase()!=='kjv')throw new PassageError('source-unavailable','Only the King James Version can be practiced here.');
 return passageItem({book,chapter,from,to,verses:data.verses});
}
