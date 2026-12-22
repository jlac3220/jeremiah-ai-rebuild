// Scripture memory lesson (owner, Dec 14 2026): see -> build -> whole -> done,
// the focus card's choice of verse, and its wording. Offline only.
import assert from 'node:assert/strict';
import {buildView,coachLine,emptyLessonStore,focusCopy,lessonOutcome,pickFocus,nextPathStep,pathSteps,reduceLesson,rememberLesson,startLesson} from '../src/core/practice/memoryLesson.js';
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

// One verse path (owner, Dec 22 2026): Read, Order, Fill in, Say it.
{
 const p=shema.phrases;
 let s=startLesson(shema,{path:true});assert.equal(s.stage,'see');
 s=reduceLesson(shema,s,{type:'continue'});assert.equal(s.stage,'order');
 assert.equal(startLesson(shema,{path:true,seen:true}).stage,'order','the card already showed the verse');
 s=reduceLesson(shema,s,{type:'ordered'});assert.equal(s.stage,'build');
 let store=rememberLesson(emptyLessonStore(),shema,s,1);
 const saved=Object.values(store.items)[0];
 assert.equal(saved.ordered,true);assert.equal(nextPathStep(shema,saved),'build','leaving after Order does not repeat it');
 assert.equal(startLesson(shema,{path:true,seen:true,ordered:true}).stage,'build');
 s=reduceLesson(shema,s,{type:'hint'});assert.equal(s.helped,false,'help while filling in does not mark the whole verse as helped');
 for(let k=1;k<=p.length;k++)s=reduceLesson(shema,s,{type:'answer',text:p.slice(0,k).join(' '),source:'typed'});
 assert.equal(s.stage,'whole');assert.equal(s.hint,false,'first letters are hidden again for the whole verse');
 const clean=reduceLesson(shema,s,{type:'answer',text:shema.kjvText,source:'typed'});
 assert.equal(clean.result,'learned');
 const aided=reduceLesson(shema,reduceLesson(shema,s,{type:'hint'}),{type:'answer',text:shema.kjvText,source:'typed'});
 assert.equal(aided.result,'helped','first letters on the whole verse count as help');
 // "I already know it" is a try, not proof that the phrases were built.
 const direct=startLesson(shema,{path:true,seen:true,fromMemory:true});
 assert.equal(direct.stage,'whole');
 assert.equal(Object.values(rememberLesson(emptyLessonStore(),shema,direct,1).items)[0].phrasesKnown,0);
 // A one-phrase verse skips Fill in.
 const short={...shema,phrases:[shema.kjvText]};
 assert.deepEqual(pathSteps(short).map(([id])=>id),['see','order','whole']);
 assert.equal(reduceLesson(short,startLesson(short,{path:true,seen:true}),{type:'ordered'}).stage,'whole');
 // Reviews still go straight to memory.
 assert.equal(startLesson(shema,{review:true,path:true}).stage,'whole');
}
console.log('ok - verse path: one order, saved place, honest help, direct try');

// Every verse has a picture, and a scene appears only inside its own passage.
{
 const {verseArt}=await import('../src/data/curriculum/dailyDiscovery.js');
 const {BOOKS,passageReference}=await import('../src/core/practice/passageSource.js');
 const {existsSync}=await import('node:fs');
 const src=r=>verseArt(r)?.src;
 for(const b of BOOKS)for(const chapter of [1,b.chapters]){
  const art=verseArt(passageReference(b,chapter,1,1));
  assert.ok(art?.alt,b.name+' '+chapter+' has a picture');
  assert.ok(existsSync(new URL('../public'+art.src,import.meta.url)),art.src);
 }
 for(const i of OG1_PRACTICE_ITEMS)assert.ok(verseArt(i.reference),i.reference);
 assert.equal(src('John 3:3'),src('John 3:5'),'a verse inside a scene’s passage uses that scene');
 assert.equal(src('Isaiah 44:8'),src('Isaiah 44:6'));
 assert.equal(verseArt('John 3:16').setting,true,'a verse outside the passage does not borrow its scene');
 assert.equal(verseArt('John 3:5-16').setting,true,'nor does a selection that runs past it');
 assert.equal(src('Psalms 23:1'),src('Psalms 23:1'),'the same verse keeps the same picture');
 assert.equal(verseArt('not a verse'),null);
 console.log('ok - every verse has a fitting picture');
}

// My verses and the review count.
{
 const {dueCount,learnedCount,myVerses}=await import('../src/core/practice/myVerses.js');
 const {emptyLedger,recordEvidence}=await import('../src/core/practice/masteryEvidence.js');
 const {settingArt}=await import('../src/data/curriculum/dailyDiscovery.js');
 const D=86400000,t0=new Date(2026,11,22,9).getTime(),ok={result:'exact',hints:0};
 const [a,b,c]=OG1_PRACTICE_ITEMS;
 let led=recordEvidence(emptyLedger(),a,ok,{now:t0});led=recordEvidence(led,b,ok,{now:t0});
 let store=rememberLesson(emptyLessonStore(),c,{...startLesson(c,{path:true,seen:true}),stage:'build',ordered:true},t0);
 let rows=myVerses(led,store,t0+3600e3);
 assert.equal(rows.length,3);assert.equal(learnedCount(rows),2);assert.equal(dueCount(led,t0+3600e3),0);
 assert.deepEqual(rows.map(x=>x.status).sort(),['learned','learned','learning']);
 assert.equal(rows.find(x=>x.status==='learned').line,'Back tomorrow');
 rows=myVerses(led,store,t0+D+3600e3);
 assert.equal(dueCount(led,t0+D+3600e3),2);assert.deepEqual(rows.map(x=>x.status),['due','due','learning'],'reviews come first');
 led=recordEvidence(led,a,ok,{now:t0+D+1e3});
 assert.equal(myVerses(led,store,t0+D+2e3).find(x=>x.item.reference===a.reference).line,'Back in 3 days');
 led=recordEvidence(led,a,ok,{now:t0+4*D+2e3});
 const done=myVerses(led,store,t0+4*D+3e3).find(x=>x.item.reference===a.reference);
 assert.equal(done.status,'mastered');assert.equal(done.checks,3);
 led=recordEvidence(led,b,{result:'learning',hints:1},{now:t0+4*D});
 assert.ok(!myVerses(led,emptyLessonStore(),t0+4*D).some(x=>x.item.reference===b.reference&&x.status!=='learning'),'a missed verse is not shown as learned');
 for(const i of OG1_PRACTICE_ITEMS)assert.equal(settingArt(i.reference).setting,true,'review art is scenery only');
 const redo=reduceLesson(a,startLesson(a,{review:true}),{type:'again'});
 assert.equal(redo.path,true,'building again after a missed review uses the path');
 console.log('ok - my verses, review count and review art');
}
