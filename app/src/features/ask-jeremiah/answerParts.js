// Jeremiah's typed answer, ready to lay out: the Scripture he quotes, the
// references he names (each opens in the Bible), and the question he leaves
// you with, which stands on its own line. Text in, plain data out; tested in
// scripts/test-typed-jeremiah.mjs.
import {verseLink} from '../notes/sermonNotes.js';
const QUOTE=/["\u201c][^"\u201c\u201d]{3,400}["\u201d]/g;
// The last lookahead: in "See 1 Peter 3:21" the 1 belongs to Peter, not to "See".
const REFERENCE=/\b(?:[1-3] |I{1,3} )?[A-Z][a-z]+\.?(?: of (?:Songs|Solomon))? \d{1,3}(?::\d{1,3}(?:[-\u2013]\d{1,3})?)?(?!\d| [A-Z][a-z]+\.? \d)/g;
const words=s=>s.split(/\s+/).filter(Boolean).length;

function references(text){
 const out=[];let at=0;
 for(const m of text.matchAll(REFERENCE)){
  const link=verseLink(m[0].replace('\u2013','-'));if(!link)continue;
  if(m.index>at)out.push({type:'text',text:text.slice(at,m.index)});
  out.push({type:'reference',text:m[0],reference:link.reference,open:link.open});at=m.index+m[0].length;
 }
 if(at<text.length)out.push({type:'text',text:text.slice(at)});
 return out;
}
export function lineParts(text){
 const out=[];let at=0;
 for(const m of text.matchAll(QUOTE)){
  if(words(m[0])<4)continue; // a word he is pointing at, not a verse
  if(m.index>at)out.push(...references(text.slice(at,m.index)));
  out.push({type:'quote',text:m[0]});at=m.index+m[0].length;
 }
 if(at<text.length)out.push(...references(text.slice(at)));
 return out;
}
// [{question:boolean, parts:[…]}]
export function answerParts(answer){
 const paragraphs=String(answer||'').split(/\n+/).map(p=>p.trim()).filter(Boolean);
 const last=paragraphs.at(-1)||'';
 // His closing question: the last sentence, when it ends with a question mark
 // and something was said before it.
 const cut=/^([\s\S]*[.!?]["\u201d]?)\s+([^\s][^.!?]*(?:[\u201c"][^"\u201c\u201d]*["\u201d][^.!?]*)*\?["\u201d]?)$/.exec(last);
 const lines=cut?[...paragraphs.slice(0,-1),cut[1],cut[2]]:paragraphs;
 return lines.map((text,i)=>({question:i===lines.length-1&&i>0&&/\?["\u201d]?$/.test(text),parts:lineParts(text)}));
}
