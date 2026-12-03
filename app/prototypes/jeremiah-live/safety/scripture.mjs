// Scripture reference and quotation checks (assignment #81 7383105978).
// DETERMINISTIC. Used to prove that every reference and every quotation in a
// teaching answer comes from the evidence of the standards that the server
// selected. A reference that cannot be parsed is treated as unsupported
// (fail closed), not ignored.
const BOOKS=[
 ['genesis','gen','ge','gn'],['exodus','exod','exo','ex'],['leviticus','lev'],['numbers','num'],['deuteronomy','deut','deu','dt'],
 ['joshua','josh'],['judges','judg'],['ruth'],['samuel','sam'],['kings','kgs'],['chronicles','chron','chr'],['ezra'],['nehemiah','neh'],
 ['esther','esth'],['job'],['psalms','psalm','ps','psa'],['proverbs','prov'],['ecclesiastes','eccl','eccles'],['song of solomon','song of songs'],
 ['isaiah','isa'],['jeremiah','jer'],['lamentations','lam'],['ezekiel','ezek'],['daniel','dan'],['hosea','hos'],['joel'],['amos'],
 ['obadiah','obad'],['jonah'],['micah','mic'],['nahum','nah'],['habakkuk','hab'],['zephaniah','zeph'],['haggai','hag'],['zechariah','zech'],
 ['malachi','mal'],['matthew','matt','mt'],['mark','mk'],['luke','lk'],['john','jn'],['acts'],['romans','rom'],['corinthians','cor'],
 ['galatians','gal'],['ephesians','eph'],['philippians','phil'],['colossians','col'],['thessalonians','thess'],['timothy','tim'],
 ['titus'],['philemon','philem'],['hebrews','heb'],['james','jas'],['peter','pet'],['jude'],['revelation','revelations','rev'],
];
const NUMBERED=new Set(['samuel','kings','chronicles','corinthians','thessalonians','timothy','peter','john']);
const ALIAS=new Map();for(const [canon,...alts] of BOOKS)for(const a of [canon,...alts])ALIAS.set(a,canon);
const BOOK_ALT=[...ALIAS.keys()].sort((a,b)=>b.length-a.length).map(a=>a.replace(/ /g,'\\s+')).join('|');
const PREFIX='(1|2|3|i{1,3}|first|second|third|1st|2nd|3rd)';
const PREFIX_NUM={1:1,2:2,3:3,i:1,ii:2,iii:3,first:1,second:2,third:3,'1st':1,'2nd':2,'3rd':3};
// "Deut. 6:4", "Deuteronomy 6:4-5", "1 Cor. 8:4–6", "Deuteronomy chapter 6, verse 4", "Isaiah 45".
const REF=new RegExp('(?:\\b'+PREFIX+'\\s*)?\\b('+BOOK_ALT+')\\b\\.?\\s*(?:chapter\\s+)?(\\d{1,3})(?:\\s*(?::|,?\\s*verses?\\s+)\\s*(\\d{1,3})(?:\\s*(?:-|to|through|and)\\s*(\\d{1,3}))?)?','gi');
// A book name directly followed by a number is a citation attempt.
const BOOK_THEN_NUMBER=new RegExp('\\b('+BOOK_ALT+')\\b\\.?\\s*(?:chapter\\s+)?\\d','gi');
const clean=t=>String(t??'').replace(/[–—]/g,'-');

export function parseReferences(text){
 const out=[];const t=clean(text);
 for(const m of t.matchAll(REF)){
  const [,prefix,bookRaw,ch,v1,v2]=m;
  const base=ALIAS.get(bookRaw.toLowerCase().replace(/\s+/g,' '));
  let book=base;
  if(prefix){
   // "I" before a non-numbered book is the pronoun, not a prefix.
   if(NUMBERED.has(base))book=PREFIX_NUM[prefix.toLowerCase()]+' '+base;
  }else if(NUMBERED.has(base)&&base!=='john')book=null; // "Corinthians 8:4" alone is ambiguous
  const chapter=Number(ch),from=v1?Number(v1):null,to=v2?Number(v2):from;
  out.push({book,chapter,from,to,raw:m[0].trim(),valid:Boolean(book)&&chapter>0&&(from===null||(to>=from))});
 }
 return out;
}
export const countCitationAttempts=text=>[...clean(text).matchAll(BOOK_THEN_NUMBER)].length;

// Is `cited` inside one of the `evidence` references? A chapter-only
// citation needs the same book and chapter in the evidence.
export function referenceSupported(cited,evidence){
 if(!cited.valid)return false;
 return evidence.some(e=>e.valid&&e.book===cited.book&&e.chapter===cited.chapter&&(
  cited.from===null||(e.from!==null&&cited.from>=e.from&&cited.to<=e.to)));
}
export const normalizeWords=t=>String(t??'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
// EVERY quoted span, of any length (Codex #96 7385802476 finding 5):
//  - double quotes "..." and curly “...”;
//  - single quotes, straight '...' or curly ‘...’, delimited by
//    singleQuoteScan below.
// Spans with no letters or digits are ignored. The validator checks every
// span returned here; nothing is skipped for being short or single-quoted.
export function quotedSpans(text){
 const r=quotationReadings(text);
 return [...new Set(r.flat())];
}
// Every consistent way of delimiting the quotations in `text` (Codex #105
// 7388161206 finding 5). Each reading is the list of quoted spans (double
// quotes plus that reading's single-quoted spans). [] when no reading is
// consistent (the validator then refuses as ambiguous). The validator
// requires EVERY reading to be fully supported, so a possessive can never
// make a fabricated tail pass: if any consistent reading quotes it, it fails.
export function quotationReadings(text){
 const t=String(text??'');const dbl=[];
 for(const m of t.matchAll(/["“]([^"“”]{1,600})["”]/g))dbl.push(m[1]);
 const keep=q=>normalizeWords(q).length>0;
 return singleQuoteScan(t).readings.map(r=>[...dbl,...r].filter(keep));
}
// Single-quote delimiting (Codex #104 7387216202 finding 4; Codex #105
// 7388161206 finding 5). Each ' ’ ‘ is classified by its neighbours:
//  - between two letters/digits (LORD's, don't, LORD’s): an apostrophe,
//    part of the text, never a delimiter;
//  - ‘, or ' / ’ after start, whitespace or opening punctuation and before a
//    non-space: an OPENER;
//  - ' / ’ after a non-space and before end, whitespace or punctuation: a
//    CLOSER. After an "s" it may instead be a plural possessive:
//     * s' followed by whitespace and a word (prophets' words, Jesus'
//       teaching) is POSSESSIVE-SHAPED: inside an open quotation the scan
//       FORKS into both readings (it closed / it is part of the quotation);
//       outside a quotation it is a possessive;
//     * s' followed by punctuation or the end (is', is'.) is a CLOSER only
//       inside a quotation; outside one it cannot be a possessive and is a
//       stray closer (inconsistent).
// A reading becomes INCONSISTENT (dropped) on: a mark with spaces on both
// sides, an opener inside an open quotation, a stray closer, ‘ inside a
// word, a quotation longer than 600 characters, or a quotation still open
// at the end. More than 16 live readings fails closed (no readings).
// The result is `ambiguous` when no consistent reading remains; `spans` is
// the union over consistent readings (for display/diagnostics only).
const WORDCH=/[\p{L}\p{N}]/u;
const OPEN_BEFORE=/[\s(\[{:;,—–\-"“]/u;
const CLOSE_AFTER=/[\s.,;:!?)\]}—–\-"”]/u;
const MAX_READINGS=16;
export function singleQuoteScan(text){
 const t=String(text??'');
 let readings=[{open:-1,spans:[]}];
 const dedupe=rs=>{const seen=new Map();for(const r of rs)seen.set(r.open+'\u0000'+r.spans.join('\u0001'),r);return [...seen.values()];};
 for(let i=0;i<t.length&&readings.length;i++){
  const c=t[i];if(c!=="'"&&c!=='’'&&c!=='‘')continue;
  const prev=i>0?t[i-1]:'',next=i+1<t.length?t[i+1]:'';
  if(WORDCH.test(prev)&&WORDCH.test(next)){if(c==='‘')readings=[];continue;}  // apostrophe (‘ in a word: inconsistent)
  const atOpen=prev===''||OPEN_BEFORE.test(prev);
  const atClose=next===''||CLOSE_AFTER.test(next);
  let out=[];
  if(atOpen&&!atClose||c==='‘'&&atOpen){                        // opener
   for(const r of readings)if(r.open<0)out.push({open:i+1,spans:r.spans});
  }else if(c!=='‘'&&!atOpen&&atClose){                          // closer
   const sBefore=/s/i.test(prev);
   const possessiveShaped=sBefore&&/\s/u.test(next)&&WORDCH.test(t.slice(i+1).trimStart()[0]||'');
   for(const r of readings){
    if(r.open>=0){
     if(i-r.open>600)continue;
     out.push({open:-1,spans:[...r.spans,t.slice(r.open,i)]});
     if(possessiveShaped)out.push(r);                          // also: possessive inside the quotation
    }else if(possessiveShaped)out.push(r);                     // possessive outside a quotation
   }
  }
  readings=dedupe(out);
  if(readings.length>MAX_READINGS)readings=[];
 }
 const consistent=readings.filter(r=>r.open<0).map(r=>r.spans);
 return {readings:consistent,spans:[...new Set(consistent.flat())],ambiguous:consistent.length===0};
}
// Whole-word containment of normalized text (no partial-word matches: "is
// on" is NOT inside "is one").
export const containsWords=(haystack,needle)=>(' '+haystack+' ').includes(' '+needle+' ');
// Unbalanced or ambiguous quotation marks mean a quotation could not be
// delimited: double quotes by count, single quotes by singleQuoteScan.
export function unbalancedQuotes(text){
 const t=String(text??'');
 const straight=(t.match(/"/g)||[]).length;
 const open=(t.match(/“/g)||[]).length,close=(t.match(/”/g)||[]).length;
 return straight%2===1||open!==close||singleQuoteScan(t).ambiguous;
}

// Book names a learner refers to without a chapter ("the book of Revelation",
// "in Genesis"). Only explicit phrasings count, so ordinary words such as
// "mark" or "acts" are not mistaken for books.
const BOOK_PHRASE=new RegExp('\\b(?:book of|gospel of|epistle to the|letter to the|in|from|according to)\\s+(?:(1|2|3|i{1,3}|first|second|third)\\s+)?('+BOOK_ALT+')\\b','gi');
export function bookNamesIn(text){
 const out=new Set();
 for(const m of clean(text).matchAll(BOOK_PHRASE)){
  const base=ALIAS.get(m[2].toLowerCase().replace(/\s+/g,' '));
  if(!base||['job','acts','mark'].includes(base)&&!/book of|gospel of/i.test(m[0]))continue;
  out.add(m[1]&&NUMBERED.has(base)?PREFIX_NUM[m[1].toLowerCase()]+' '+base:base);
 }
 for(const r of parseReferences(text))if(r.book)out.add(r.book);
 return [...out];
}
