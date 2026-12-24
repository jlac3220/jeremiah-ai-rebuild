// The big ones (owner, Dec 24 2026: "Add 'main' memory targets to practice ... like
// these are the big ones ... some way for me to 'check' a verse"). The owner picks the
// verses for everyone. Each person's own progress shows which they have.
import {parseStandardReference,verifiedItemFor} from './standardsPractice.js';
import {MAX_PASSAGE_VERSES,buildPassageItem,loadKjvChapter} from './passageSource.js';

export const MOST=24;
// Shown until the owner changes the list.
export const STARTING_LIST=Object.freeze(['Deuteronomy 6:4','Isaiah 44:6','John 14:9','Colossians 2:9','1 Timothy 3:16','John 3:5','Acts 2:38','Acts 2:4','Acts 19:5-6','Romans 6:4']);

// "acts 2:38" -> "Acts 2:38". Null when it is not a passage Practice can hold.
export function mainReference(text){
 if(typeof text!=='string'||text.length>40)return null;
 const p=parseStandardReference(text.replace(/[\u2013\u2014]/g,'-').trim());
 return p&&p.to-p.from<MAX_PASSAGE_VERSES?p.reference:null;
}
export const cleanList=list=>[...new Set((Array.isArray(list)?list:[]).map(mainReference).filter(Boolean))].slice(0,MOST);

// rows: this person's own verses (myVerses.js).
export function mainRows(list,rows){
 const mine=new Map(rows.filter(r=>!r.item.excerpt).map(r=>[r.item.reference,r]));
 return list.map(reference=>mine.get(reference)||{key:'main:'+reference,reference,status:'new',checks:0,line:'Start'});
}
export async function openMain(reference,load=loadKjvChapter){
 const p=parseStandardReference(reference),known=verifiedItemFor(p);
 if(known||!p)return known||null;
 const ch=await load(p.book,p.chapter);
 return ch?.error?null:buildPassageItem({book:p.book,chapter:p.chapter,from:p.from,to:p.to,verses:ch.verses}).item||null;
}
