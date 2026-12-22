// "Practice with Jeremiah" content sources (prototype).
// A PracticeSource item is {id, reference, spokenReference, kjvText, phrases,
// sourceId}. Items are derived mechanically from a lesson's existing canonical
// KJV passages: nothing is authored, paraphrased or generated here, so the
// practice engine can never teach wording the standards don't already carry.
// OG.1 is the first source; any lesson with brain.requiredScripture can be one.

const ONES=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const TENS=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
export function numberWords(n){
 n=Number(n);
 if(!Number.isInteger(n)||n<0||n>199)return String(n);
 if(n<20)return ONES[n];
 if(n<100)return TENS[Math.floor(n/10)]+(n%10?' '+ONES[n%10]:'');
 return 'one hundred'+(n%100?' and '+numberWords(n%100):'');
}
const ORDINAL_BOOK={'1':'First','2':'Second','3':'Third'};

// "1 Corinthians 8:4-6" -> "First Corinthians chapter eight, verses four to six"
export function spokenReference(reference){
 const m=String(reference).match(/^(?:([123])\s+)?([A-Za-z ]+?)\s+(\d+):(\d+)(?:-(\d+))?$/);
 if(!m)return String(reference);
 const [,ord,book,ch,v1,v2]=m;
 const name=(ord?ORDINAL_BOOK[ord]+' ':'')+book;
 return `${name} chapter ${numberWords(ch)}, ${v2?`verses ${numberWords(v1)} to ${numberWords(v2)}`:`verse ${numberWords(v1)}`}`;
}

// Phrase boundaries come only from the KJV punctuation (, ; : . ? !), but not
// every mark is a boundary (owner, Dec 22 2026: "one word isn't enough"):
// "Hear," is a word, "Hear, O Israel:" is a phrase. Neighboring pieces are
// joined into parts of about 4 to 8 words, breaking at the stronger marks.
const wordsIn=p=>p.split(/\s+/).filter(w=>/[A-Za-z0-9]/.test(w)).length;
const sizeCost=n=>n<3?50:n===3?3:n<=8?0:n<=10?4:12+(n-10)*3;
const breakCost=p=>/[;:.?!]["'”’)\]]*$/.test(p)?0:1;
// Every punctuated piece, however short. The recorded hint clips are cut here.
export const piecesOf=text=>String(text).match(/[^,;:.?!]+[,;:.?!]*/g)?.map(p=>p.trim()).filter(p=>/[A-Za-z]/.test(p))||[];
export function phrasesOf(text){
 const pieces=piecesOf(text);
 const size=pieces.map(wordsIn),best=[{cost:0,from:0}];
 for(let end=1;end<=pieces.length;end++){
  let words=0;best[end]={cost:Infinity,from:0};
  for(let from=end-1;from>=0;from--){
   words+=size[from];
   const cost=best[from].cost+sizeCost(words)+(from?breakCost(pieces[from-1]):0);
   if(cost<best[end].cost)best[end]={cost,from};
  }
 }
 const parts=[];
 for(let end=pieces.length;end>0;end=best[end].from)parts.unshift(pieces.slice(best[end].from,end).join(' '));
 return parts;
}

// A saved verse keeps the parts it was split into when it was saved. Read it
// with today's parts, counting only parts that were already fully built.
export function withCurrentPhrases(item,known=0){
 const old=item?.phrases;
 if(!Array.isArray(old)||!old.length||typeof item.kjvText!=='string')return {item,known};
 const phrases=phrasesOf(item.kjvText);
 if(!phrases.length||phrases.join('|')===old.join('|'))return {item,known};
 let words=old.slice(0,known).reduce((n,p)=>n+wordsIn(p),0),k=0;
 while(k<phrases.length&&(words-=wordsIn(phrases[k]))>=0)k++;
 return {item:{...item,phrases},known:k};
}

export function practiceItemsFromLesson(lesson){
 const seen=new Set(),items=[];
 const sourceId=lesson?.id||lesson?.standardId;
 if(!sourceId)throw new Error('A practice source needs a lesson id or standardId.');
 for(const verse of lesson?.brain?.requiredScripture||[]){
  if(!verse?.reference||!verse?.text||!/^KJV\b/.test(String(verse.note||'')))continue;
  if(seen.has(verse.reference))continue;
  seen.add(verse.reference);
  items.push(Object.freeze({
   id:`${sourceId}:${verse.reference}`,
   reference:verse.reference,
   spokenReference:spokenReference(verse.reference),
   kjvText:verse.text,
   // The lesson quotes part of the verse; practice asks only for that part.
   excerpt:/^KJV excerpt\b/.test(String(verse.note)),
   phrases:Object.freeze(phrasesOf(verse.text)),
   sourceId,
  }));
 }
 return Object.freeze(items);
}
