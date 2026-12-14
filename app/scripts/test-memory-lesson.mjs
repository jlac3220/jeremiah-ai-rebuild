// Scripture memory lesson (owner, Dec 14 2026): see -> build -> whole -> done,
// the focus card's choice of verse, and its wording. Offline only.
import assert from 'node:assert/strict';
import {buildView,coachLine,emptyLessonStore,focusCopy,lessonOutcome,pickFocus,reduceLesson,rememberLesson,startLesson} from '../src/core/practice/memoryLesson.js';
import {emptyLedger,passageKey,recordEvidence} from '../src/core/practice/masteryEvidence.js';
import {OG1_PRACTICE_ITEMS} from '../src/core/practice/og1Practice.js';

let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('ok -',name);};
const shema=OG1_PRACTICE_ITEMS.find(i=>i.reference==='Deuteronomy 6:4');
const DAY=86400000;
const typed=text=>({type:'answer',text,source:'typed'});

test('the Shema has more than one phrase, taken from the KJV text',()=>{
 assert.ok(shema,'Deuteronomy 6:4 is a practice item');
 assert.ok(shema.phrases.length>1);
 assert.equal(shema.phrases.join(' ').replace(/\s+/g,' '),shema.kjvText.replace(/\s+/g,' '));
});

test('a new verse: see, then build phrase by phrase, then the whole verse, then learned',()=>{
 let s=startLesson(shema);
 assert.equal(s.stage,'see');
 s=reduceLesson(shema,s,{type:'continue'});
 assert.equal(s.stage,'build');
 assert.deepEqual(buildView(shema,s).map(x=>x.hidden),shema.phrases.map((_,i)=>i===0));
 for(let k=0;k<shema.phrases.length;k++){
  assert.equal(s.stage,'build');
  s=reduceLesson(shema,s,typed(shema.phrases.slice(0,k+1).join(' ')));
 }
 assert.equal(s.stage,'whole');
 s=reduceLesson(shema,s,typed(shema.kjvText));
 assert.equal(s.stage,'done');
 assert.equal(s.result,'learned');
 assert.deepEqual(lessonOutcome(s),{result:'exact',hints:0});
});

test('a miss while building stays on that round and shows what was missed',()=>{
 let s=reduceLesson(shema,startLesson(shema),{type:'continue'});
 s=reduceLesson(shema,s,typed('Listen Israel'));
 assert.equal(s.stage,'build');assert.equal(s.k,0);
 assert.equal(s.feedback.kind,'miss');
 assert.ok(s.feedback.diff.length>0);
});

test('the whole verse: a miss shows the missed phrase, the retry counts as helped',()=>{
 let s=startLesson(shema,{review:true});
 assert.equal(s.stage,'whole');
 s=reduceLesson(shema,s,typed(shema.phrases[0]));
 assert.equal(s.stage,'whole');
 assert.equal(s.feedback.kind,'miss');
 const line=coachLine(shema,s);
 assert.ok(line.includes(shema.phrases[0].replace(/[,:;.]$/,''))||line.includes(shema.phrases[1]),'the coaching quotes the KJV phrases');
 s=reduceLesson(shema,s,typed(shema.kjvText));
 assert.equal(s.result,'helped');
 assert.deepEqual(lessonOutcome(s),{result:'exact',hints:1},'helped recall never counts toward mastery');
});

test('a correct opening is credited: the hint names what you got and the next phrase',()=>{
 let s=startLesson(shema,{review:true});
 s=reduceLesson(shema,s,typed(shema.phrases[0]));
 assert.equal(s.feedback.missedPhrase,1);
 const line=coachLine(shema,s);
 assert.ok(line.startsWith('You’ve got “'),line);
 assert.ok(line.includes(shema.phrases[1].replace(/[,;:.?!]+$/,'')),line);
});

test('two misses on the whole verse end the lesson as not yet',()=>{
 let s=startLesson(shema,{review:true});
 s=reduceLesson(shema,s,typed('Hear'));
 s=reduceLesson(shema,s,typed('Hear O'));
 assert.equal(s.stage,'done');assert.equal(s.result,'missed');
 assert.deepEqual(lessonOutcome(s),{result:'learning',hints:1});
});

test('coaching lines quote only the verse’s own KJV words',()=>{
 let s=reduceLesson(shema,startLesson(shema),{type:'continue'});
 s=reduceLesson(shema,s,typed(shema.phrases[0]));
 const line=coachLine(shema,s);
 for(const q of line.match(/“([^”]+)”/g)||[])assert.ok(shema.kjvText.includes(q.slice(1,-1)),q);
});

test('progress is kept phrase by phrase, and a verse in progress resumes at the next phrase',()=>{
 let s=reduceLesson(shema,startLesson(shema),{type:'continue'});
 s=reduceLesson(shema,s,typed(shema.phrases[0]));
 const store=rememberLesson(emptyLessonStore(),shema,s,1000);
 const key=passageKey(shema);
 assert.equal(store.current,key);
 assert.equal(store.items[key].phrasesKnown,1);
 const focus=pickFocus({ledger:emptyLedger(),store,suggestions:[],now:2000});
 assert.equal(focus.status,'building');
 assert.equal(focusCopy(focus).line,'You know the opening. Let’s put the whole verse together.');
 assert.equal(focusCopy(focus).action,'Continue memorizing');
 const resumed=startLesson(shema,{phrasesKnown:1});
 assert.equal(resumed.stage,'build');assert.equal(resumed.k,1);
});

test('a verse learned yesterday is due: review from memory, words hidden on the card',()=>{
 const t0=new Date(2026,11,13,9).getTime();
 const ledger=recordEvidence(emptyLedger(),shema,{result:'exact',hints:0},{now:t0});
 const now=new Date(2026,11,14,9).getTime();
 const focus=pickFocus({ledger,store:emptyLessonStore(),suggestions:[],now});
 assert.equal(focus.status,'due');
 const copy=focusCopy(focus,now);
 assert.equal(copy.line,'You learned this yesterday. Can you still say it?');
 assert.equal(copy.action,'Review from memory');
 assert.equal(copy.hideText,true);
});

test('learned today is not due again today; the card offers the next suggestion',()=>{
 const now=new Date(2026,11,14,9).getTime();
 const ledger=recordEvidence(emptyLedger(),shema,{result:'exact',hints:0},{now});
 const other=OG1_PRACTICE_ITEMS.find(i=>i!==shema&&!i.excerpt);
 const focus=pickFocus({ledger,store:emptyLessonStore(),suggestions:[shema,other],now:now+DAY/4});
 assert.equal(focus.status,'new');
 assert.equal(focus.item,other);
});

test('where a verse was picked from stays with it, on the card and once learned',()=>{
 const src={standards:['NB.7'],topic:'Baptism',study:null};
 const item={...shema,source:src};
 let s=reduceLesson(item,startLesson(item),{type:'continue'});
 s=reduceLesson(item,s,typed(item.phrases[0]));
 let store=rememberLesson(emptyLessonStore(),item,s,1000);
 store=rememberLesson(store,shema,s,2000); // a later save without the source keeps it
 assert.deepEqual(store.items[passageKey(shema)].item.source,src);
 const ledger=recordEvidence(emptyLedger(),item,{result:'exact',hints:0},{now:1000});
 assert.deepEqual(ledger.items[passageKey(shema)].item.source,src);
});

test('the main card stays on the lesson list; a verse picked elsewhere does not take it over',()=>{
 const other={...OG1_PRACTICE_ITEMS.find(i=>i!==shema&&!i.excerpt),id:'other'};
 const lessonKeys=new Set([passageKey(shema)]);
 let s=reduceLesson(other,startLesson(other),{type:'continue'});
 const store=rememberLesson(emptyLessonStore(),other,s,1000);
 const main=pickFocus({ledger:emptyLedger(),store,suggestions:[shema],only:k=>lessonKeys.has(k)});
 assert.equal(main.item,shema);
 const side=pickFocus({ledger:emptyLedger(),store,suggestions:[],only:k=>!lessonKeys.has(k)});
 assert.equal(side.item.reference,other.reference);
 assert.equal(side.status,'building');
});

console.log(`${passed} memory lesson checks passed`);
