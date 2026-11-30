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

// Phrase boundaries come only from the KJV punctuation (, ; : . ? !).
export function phrasesOf(text){
 return String(text).match(/[^,;:.?!]+[,;:.?!]*/g)?.map(p=>p.trim()).filter(p=>/[A-Za-z]/.test(p))||[];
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
