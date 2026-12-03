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
//  - curly single quotes ‘...’;
//  - straight single quotes '...' that open after a space, start of text or
//    opening punctuation and close before a space, punctuation or end, so an
//    apostrophe inside a word (LORD's, don't) is not taken for a quote mark.
// Spans with no letters or digits are ignored. The validator checks every
// span returned here; nothing is skipped for being short or single-quoted.
export function quotedSpans(text){
 const t=String(text??'');const out=[];
 for(const m of t.matchAll(/["“]([^"“”]{1,600})["”]/g))out.push(m[1]);
 for(const m of t.matchAll(/‘([^‘’]{1,600}?)’(?![a-z])/gi))out.push(m[1]);
 for(const m of t.matchAll(/(?:^|[\s(\[{:;,—-])'([^'\n]{1,600}?)'(?=[\s.,;:!?)\]}—-]|$)/g))out.push(m[1]);
 return out.filter(q=>normalizeWords(q).length>0);
}
// Whole-word containment of normalized text (no partial-word matches: "is
// on" is NOT inside "is one").
export const containsWords=(haystack,needle)=>(' '+haystack+' ').includes(' '+needle+' ');
// Unbalanced quotation marks mean a quotation could not be delimited.
export function unbalancedQuotes(text){
 const t=String(text??'');
 const straight=(t.match(/"/g)||[]).length;
 const open=(t.match(/“/g)||[]).length,close=(t.match(/”/g)||[]).length;
 return straight%2===1||open!==close;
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
