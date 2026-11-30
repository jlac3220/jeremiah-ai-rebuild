// Contextual speech-transcript normalization (owner direction, Nov 30 2026,
// after the real iPhone "here O Israel" test). Reusable for every assessment.
//
// What it may do, and only to words the microphone produced (never typed text):
//  - choose the spelling of the SAME sound when the question context decides
//    it (here→hear, won→one, oh→O, Isreal→Israel, 1→one);
//  - capitalize (sentence starts, "I", names of God and Bible names);
//  - punctuate (Bible references "Acts 2 38"→"Acts 2:38", vocative "Hear, O").
// What it must never do: add, remove or reorder words; swap words that sound
// different; complete or "repair" a quotation from an answer key. Anything
// ambiguous is left exactly as heard. The raw transcript is always returned
// alongside, and every change is listed so the learner can undo it.
//
// Leakage guard: the reference context is only a tie-breaker between spellings
// of a sound the learner already said. Callers must not pass the expected
// answer of a recall item; OG1ResponseWorkspace passes the prompt and the
// Scripture already on screen. Even so, a word can only ever become another
// member of its own sound group, so no context can add or fix content.

// Each group is one sound. A word can only become another member of its group.
const SOUND_GROUPS=[
 ['hear','here'],
 ['one','won','1'],
 // "owe" only ever becomes O in a call to hear ("Here owe Israel", real iPhone
 // test, Nov 30 2026); "we owe him" has no vocative and stays.
 ['o','oh','owe'],
 ['israel','isreal','isrel'],
 ['whole','hole'],
 ['holy','wholly'],
 ['knew','new'],
 ['know','no'],
 ['son','sun'],
 ['prophet','profit'],
 ['pray','prey'],
 ['seen','scene'],
];
const GROUP_OF=new Map();
SOUND_GROUPS.forEach((group,index)=>group.forEach(word=>GROUP_OF.set(word,index)));

// Spellings that are recognizer errors for a name, not separate words.
const MISSPELLINGS={isreal:'israel',isrel:'israel'};

// Local rules that decide a sound without any reference text. Each returns
// the chosen spelling or null (undecided). `p`/`n` are the lowercased bare
// previous/next words. Rules are deliberately narrow; when unsure, null.
const HEAR_BEFORE=new Set(['o','oh','ye','thou','me','him','us','them','my','his','her','our','your','their','what','that','this','it','the']);
const HEAR_AFTER=new Set(['to','will','shall','can','cannot','could','would','should','did','didnt','must','may','might','not','ears']);
const HERE_AFTER_SAFE=new Set(['is','am','are','was','were','be','been','being','come','came','coming','stay','stayed','live','lived','from','right','over','near','in','out','up','down']);
const DIVINE_NEXT=new Set(['lord','god']);
const VOCATIVE_NEXT=new Set(['israel','isreal','isrel','lord','god','jerusalem','zion','jacob','judah','heavens']);
// Names addressed in a call to hear (no "lord"/"god": "Here, Lord, I am" is a
// real use of "here").
const VOCATIVE_NAME=new Set(['israel','isreal','isrel','jerusalem','zion','jacob','judah','heavens']);
// "Moses said here Israel": a quoted call after a verb of speaking.
const SPEECH_VERB=new Set(['said','says','saying','say','declared','declares','wrote','writes','commanded','commands','proclaimed','cried','spoke','spake','quoted','quotes','answered','answers','replied','taught','teaches','told']);
const RULES={
 hear(p,n,nn,pp){
  // "here O Israel", "here ye", "ears to here" → hear. "is here", "came here" stay.
  if(HERE_AFTER_SAFE.has(p))return null;
  if(GROUP_OF.get(n)===2){return VOCATIVE_NEXT.has(nn)?'hear':null;}
  if(n==='ye')return 'hear';
  // Recognizers often drop the "O": "Here Israel, the Lord..." is still the
  // call to hear. Only at the start of a clause and only before a name being
  // addressed; nothing is inserted ("O" stays missing). "Israel is here" stays.
  if((p===''||SPEECH_VERB.has(p))&&VOCATIVE_NAME.has(n))return 'hear';
  if(p==='to'&&pp==='ears')return 'hear';
  if(HEAR_AFTER.has(p)&&(HEAR_BEFORE.has(n)||n===''))return 'hear';
  return null;
 },
 one(p,n){
  // "is won Lord", "1 God" → one. Only directly before a divine name.
  if(DIVINE_NEXT.has(n))return 'one';
  return null;
 },
 o(p,n){
  // "Hear, oh Israel" → O (KJV vocative). An interjection ("oh, I see") stays.
  if(VOCATIVE_NEXT.has(n)&&(p==='hear'||p==='here'||p===''))return 'o';
  return null;
 },
 israel(){return 'israel';},
};
// How many following words each rule reads. While recording, a word this close
// to the end of what has been heard may still change, so it is held back.
const LOOKAHEAD_FOR_GROUP=new Map([[0,2],[1,1],[2,1]]);
const RULE_FOR_GROUP=new Map([[0,RULES.hear],[1,RULES.one],[2,RULES.o],[3,RULES.israel]]);

// Names capitalized whenever heard. "god" is capitalized only when not
// preceded by a word that makes it common ("a god", "false gods", "no god"):
// that last case is ambiguous ("there is no God"), so it is left as heard.
const ALWAYS_CAPITAL=new Map(Object.entries({
 lord:'Lord',jesus:'Jesus',christ:'Christ',israel:'Israel',moses:'Moses',isaiah:'Isaiah',paul:'Paul',peter:'Peter',
 jerusalem:'Jerusalem',zion:'Zion',jacob:'Jacob',judah:'Judah',jehovah:'Jehovah',messiah:'Messiah',
 pentecost:'Pentecost',kjv:'KJV',i:'I',
}));
const GOD_COMMON_BEFORE=new Set(['a','an','any','another','other','false','strange','no','many','some','their','your','his','her','pagan','foreign','little']);
const BOOKS=['genesis','exodus','leviticus','numbers','deuteronomy','joshua','judges','ruth','samuel','kings','chronicles','ezra','nehemiah','esther','job','psalm','psalms','proverbs','ecclesiastes','isaiah','jeremiah','lamentations','ezekiel','daniel','hosea','joel','amos','obadiah','jonah','micah','nahum','habakkuk','zephaniah','haggai','zechariah','malachi','matthew','mark','luke','john','acts','romans','corinthians','galatians','ephesians','philippians','colossians','thessalonians','timothy','titus','philemon','hebrews','james','jude','revelation'];
const BOOK_SET=new Set(BOOKS);

const bare=word=>String(word||'').toLowerCase().replace(/[’]/g,"'").replace(/[^\p{L}\p{N}']/gu,'').replace(/'/g,'');
const tokens=text=>String(text||'').trim().split(/\s+/).filter(Boolean);
// Keep any punctuation the recognizer attached around the word.
function respell(token,spelling){
 const match=/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(token);
 const [,lead,core,trail]=match||['','',token,''];
 let next=spelling;
 if(core&&core[0]===core[0].toUpperCase()&&core[0]!==core[0].toLowerCase())next=next.charAt(0).toUpperCase()+next.slice(1);
 return lead+next+trail;
}

// Reference bigrams from on-screen context break ties the rules leave open:
// if exactly one spelling in the group appears next to the same neighbour in
// the context, use it. Otherwise leave the word as heard.
function referenceBigrams(referenceText){
 const list=tokens(referenceText).map(bare).filter(Boolean),pairs=new Set();
 for(let i=0;i<list.length-1;i++)pairs.add(list[i]+' '+list[i+1]);
 return pairs;
}
function fromReference(group,p,n,pairs){
 if(!pairs.size)return null;
 const supported=SOUND_GROUPS[group].filter(member=>(p&&pairs.has(p+' '+member))||(n&&pairs.has(member+' '+n)));
 return supported.length===1?supported[0]:null;
}

/**
 * @param {string} raw  what the speech recognizer produced
 * @param {{referenceText?:string, sentenceStart?:boolean}} [context]
 *   referenceText: prompt and Scripture already visible to the learner
 *   (never the expected answer of a recall item).
 *   sentenceStart: whether this text begins a new sentence in the answer box.
 * @returns {{raw:string,text:string,changes:Array<{index:number,from:string,to:string,reason:'sound'|'spelling'|'capital'|'punctuation'}>}}
 */
export function normalizeSpokenTranscript(raw,{referenceText='',sentenceStart=true}={}){
 const source=String(raw??'');
 const list=tokens(source);
 if(!list.length)return {raw:source,text:source.trim(),changes:[]};
 const {out,changes}=normalizeTokens(list,{referenceText,sentenceStart});
 // No closing full stop is added: the learner often keeps speaking or typing.
 return {raw:source,text:out.filter(token=>token!==null).join(' '),changes};
}

// Token-aligned core: out[i] is the shown form of list[i] (null when merged
// into the previous token, e.g. the "38" of "2:38").
function normalizeTokens(list,{referenceText='',sentenceStart=true}={}){
 const pairs=referenceBigrams(referenceText);
 const out=[...list],changes=[];
 const note=(index,from,to,reason)=>{if(from!==to)changes.push({index,from,to,reason});};
 const keys=list.map(bare);

 // 1. Sound-equivalent spellings.
 for(let i=0;i<out.length;i++){
  const key=keys[i];
  const group=GROUP_OF.get(key);
  if(group===undefined)continue;
  // A word after . ! ? ; : (or a comma) starts a clause in a longer answer, so
  // the previous sentence's last word is not used as its neighbour.
  const boundary=i===0||/[.!?;:,]["”’)]?$/.test(list[i-1]);
  const p=boundary?'':(keys[i-1]||''),n=keys[i+1]||'',nn=keys[i+2]||'',pp=boundary?'':(keys[i-2]||'');
  const chosen=MISSPELLINGS[key]||RULE_FOR_GROUP.get(group)?.(p,n,nn,pp)||fromReference(group,p,n,pairs);
  if(!chosen||chosen===key)continue;
  if(GROUP_OF.get(chosen)!==group)continue;// invariant: same sound only
  const before=out[i];
  out[i]=respell(before,chosen);
  keys[i]=chosen;
  note(i,before,out[i],MISSPELLINGS[key]?'spelling':'sound');
 }

 // 2. Capitalization of names, "I", and sentence starts.
 for(let i=0;i<out.length;i++){
  const key=keys[i];
  const before=out[i];
  let next=before;
  if(key==='o'&&VOCATIVE_NEXT.has(keys[i+1]||''))next=respell(before,'O');
  else if(ALWAYS_CAPITAL.has(key))next=before.replace(new RegExp(key.split('').join("['’]?"),'i'),ALWAYS_CAPITAL.get(key));
  else if(key==='god'&&!GOD_COMMON_BEFORE.has(keys[i-1]||''))next=respell(before,'God');
  else if(key==='holy'&&keys[i+1]==='ghost'){next=respell(before,'Holy');}
  else if(key==='ghost'&&keys[i-1]==='holy'){next=respell(before,'Ghost');}
  else if(BOOK_SET.has(key)&&/^\d/.test(list[i+1]||''))next=respell(before,key.charAt(0).toUpperCase()+key.slice(1));
  const startsSentence=(i===0&&sentenceStart)||(i>0&&/[.!?]["”’)]?$/.test(out[i-1]));
  if(startsSentence)next=next.replace(/^([^\p{L}\p{N}]*)(\p{Ll})/u,(m,lead,c)=>lead+c.toUpperCase());
  if(next!==before){out[i]=next;note(i,before,next,'capital');}
 }

 // 3. Punctuation that does not change words.
 // Bible references: "Acts 2 38" → "Acts 2:38" (two numbers after a book).
 for(let i=0;i<out.length-2;i++){
  if(BOOK_SET.has(keys[i])&&/^\d{1,3}$/.test(out[i+1])&&/^\d{1,3}[.,;:!?]?$/.test(out[i+2])){
   const before=out[i+1]+' '+out[i+2];
   out[i+1]=out[i+1]+':'+out[i+2];
   out[i+2]=null;
   note(i+1,before,out[i+1],'punctuation');
   i+=2;
  }
 }
 // Vocative: "Hear O Israel" → "Hear, O Israel".
 for(let i=0;i<out.length-2;i++){
  if(out[i]&&keys[i]==='hear'&&out[i+1]==='O'&&VOCATIVE_NEXT.has(keys[i+2])&&!/[,;:.!?]$/.test(out[i])){
   const before=out[i];out[i]=before+',';note(i,before,out[i],'punctuation');
  }
 }
 // Report each spelling change as finally shown (after capitals/punctuation).
 for(const change of changes)if((change.reason==='sound'||change.reason==='spelling')&&out[change.index])change.to=out[change.index];
 return {out,changes};
}

/**
 * Live view while the learner is still speaking (owner direction, Nov 30 2026:
 * no misleading raw text such as "Here owe Israel" on screen while listening).
 * The whole session so far (final + not-yet-final words) is normalized together,
 * so a final word is spelled using the words that follow it. A same-sound word
 * whose rule still needs words that have not arrived yet is HELD: it and
 * everything after it are not shown as text; `held` tells the caller to show a
 * brief "…" instead. When the next words arrive it appears once, already
 * spelled, so the screen does not flip "Here" → "Hear".
 * Never adds, removes, reorders or completes words. Pure and synchronous: the
 * caller derives it from the newest recognizer event, so no stale result can
 * overwrite a newer one.
 * @returns {{committed:string, live:string, held:boolean, changes:Array}}
 *   committed: settled final words, safe to write into the answer box;
 *   live: settled words after that (not yet final), for the one-line preview.
 */
export function normalizeLiveTranscript(finalText,pendingText,{referenceText='',sentenceStart=true}={}){
 const finals=tokens(finalText),pending=tokens(pendingText),list=[...finals,...pending];
 if(!list.length)return {committed:'',live:'',held:false,changes:[]};
 const {out,changes}=normalizeTokens(list,{referenceText,sentenceStart});
 // First index that might still change once more words arrive.
 let cut=list.length;
 for(let i=0;i<list.length;i++){
  const key=bare(list[i]);
  const group=GROUP_OF.get(key);
  if(group===undefined||MISSPELLINGS[key])continue;
  const need=LOOKAHEAD_FOR_GROUP.get(group)||0;
  if(list.length-1-i<need){cut=i;break;}
 }
 // A Bible reference split at the cut ("Acts 2" | "38") waits too.
 while(cut>0&&cut<list.length&&out[cut]===null)cut--;
 const shown=index=>out.slice(0,index).filter(token=>token!==null).join(' ');
 const committedEnd=Math.min(cut,finals.length);
 const committed=shown(committedEnd);
 const live=out.slice(committedEnd,cut).filter(token=>token!==null).join(' ');
 return {committed,live,held:cut<list.length,changes:changes.filter(change=>change.index<cut)};
}

// Words only, for invariant checks: every word of the result must be the
// same word as heard, or a member of the same sound group.
export function sameSpokenWords(raw,normalized){
 const a=tokens(raw).map(bare).filter(Boolean);
 const b=tokens(String(normalized).replace(/(\d):(\d)/g,'$1 $2')).map(bare).filter(Boolean);
 if(a.length!==b.length)return false;
 return a.every((word,i)=>word===b[i]||(GROUP_OF.has(word)&&GROUP_OF.get(word)===GROUP_OF.get(b[i])));
}

export const SPOKEN_SOUND_GROUPS=SOUND_GROUPS;
