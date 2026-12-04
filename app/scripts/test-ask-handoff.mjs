// Lesson / Practice -> Ask Jeremiah handoff (#127), offline. The handoff
// record carries only the learner's chosen question and a whitelisted return
// target; it is refused during an assessment; Ask reads the question once.
// The server's askHandoffFor() offers a handoff only for a clean,
// non-assessment lesson/practice redirect that the approved Ask standards
// cover. No provider calls.
import assert from 'node:assert/strict';
import {createHandoff,takeHandoff,peekHandoff,readReturn,dismissReturn,beginReturn,peekLessonResume,peekPracticeResume,clearResume,cleanQuestion,cleanReturn,HANDOFF_KEY,RETURN_KEY,RESUME_KEY} from '../src/features/ask-jeremiah/askHandoff.js';
import {askHandoffFor} from '../prototypes/jeremiah-live/safety/surfaceContext.mjs';
import {selectAskStandards} from '../server/askJeremiahCore.mjs';

function memory(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),dump:()=>Object.fromEntries(m)};}
const NOW=Date.parse('2026-12-04T20:00:00Z');
const LESSON={kind:'lesson',lessonId:'OG.1.LESSON.18',title:'The One True God',moveId:'shema-show',moment:3,reveal:2};
let passed=0;const tests=[];const test=(n,f)=>tests.push([n,f]);

test('only the chosen question and a whitelisted return target are stored; extra fields are dropped',()=>{
 const storage=memory();
 const r=createHandoff({question:'  What does it mean\n to be born again?  ',from:{...LESSON,responseText:'my graded answer',score:80,transcript:'x',drafts:{a:1},kjv:'Hear, O Israel'}},{storage,now:NOW});
 assert.deepEqual(r,{v:1,question:'What does it mean to be born again?',from:LESSON,at:NOW});
 const raw=JSON.stringify(storage.dump());
 for(const leak of ['graded','score','transcript','drafts','Hear, O Israel'])assert.ok(!raw.includes(leak),leak);
});
test('refused during any assessment (lesson assessment, Practice recall, Blind Test): nothing is written',()=>{
 for(const assessment of [true,'recall',1,{}]){const storage=memory();assert.equal(createHandoff({question:'What is the new birth?',from:LESSON,assessment},{storage,now:NOW}),null);assert.deepEqual(storage.dump(),{});}
});
test('empty, too long, non-text questions and unknown or malformed return targets are refused',()=>{
 const storage=memory();
 for(const q of ['','   ','x'.repeat(501),null,42,{}])assert.equal(createHandoff({question:q,from:LESSON},{storage,now:NOW}),null);
 assert.equal(cleanQuestion('x'.repeat(500)).length,500);
 for(const from of [null,{kind:'ask'},{kind:'lesson',lessonId:'../x',moveId:'a'},{kind:'lesson',lessonId:'OG.1.LESSON.18',moveId:'BAD ID'},{kind:'practice',passage:'<script>'},{kind:'practice',passage:''}])
  assert.equal(createHandoff({question:'Why be baptized?',from},{storage,now:NOW}),null,JSON.stringify(from));
 assert.deepEqual(storage.dump(),{});
 assert.deepEqual(cleanReturn({kind:'practice',passage:'1 Corinthians 8:4'}),{kind:'practice',passage:'1 Corinthians 8:4'});
 assert.deepEqual(cleanReturn({kind:'practice',passage:'Mark 12:29–30'}),{kind:'practice',passage:'Mark 12:29–30'});
 assert.equal(cleanReturn({...LESSON,moment:-1}).moment,0);assert.equal(cleanReturn({...LESSON,moment:1.5}).moment,0);
});
test('Ask takes the question exactly once; the way back stays until used or dismissed',()=>{
 const storage=memory();createHandoff({question:'Why be baptized in Jesus name?',from:LESSON},{storage,now:NOW});
 assert.equal(peekHandoff({storage,now:NOW}).question,'Why be baptized in Jesus name?');
 const h=takeHandoff({storage,now:NOW+1000});assert.deepEqual(h,{question:'Why be baptized in Jesus name?',from:LESSON});
 assert.equal(takeHandoff({storage,now:NOW+2000}),null,'never re-sent');assert.equal(storage.getItem(HANDOFF_KEY),null);
 assert.deepEqual(readReturn({storage}),LESSON);
 dismissReturn({storage});assert.equal(readReturn({storage}),null);
});
test('a stale or tampered handoff is dropped, not sent',()=>{
 const storage=memory();createHandoff({question:'Why be baptized?',from:LESSON},{storage,now:NOW});
 assert.equal(takeHandoff({storage,now:NOW+11*60*1000}),null);
 storage.setItem(HANDOFF_KEY,JSON.stringify({v:1,question:'q',from:{kind:'lesson',lessonId:'OG.1.LESSON.18',moveId:'x y'},at:NOW}));assert.equal(takeHandoff({storage,now:NOW}),null);
 storage.setItem(HANDOFF_KEY,'not json');assert.equal(takeHandoff({storage,now:NOW}),null);
 assert.equal(storage.getItem(RETURN_KEY),null);
});
test('Back to your lesson: the place is restored for the same lesson and step only, then cleared',()=>{
 const storage=memory();createHandoff({question:'What is repentance?',from:LESSON},{storage,now:NOW});takeHandoff({storage,now:NOW});
 assert.deepEqual(beginReturn({storage}),LESSON);assert.equal(storage.getItem(RETURN_KEY),null);
 assert.equal(peekLessonResume({lessonId:'OG.1.LESSON.18',moveId:'learn'},{storage}),null,'a different step starts at its beginning');
 assert.deepEqual(peekLessonResume({lessonId:'OG.1.LESSON.18',moveId:'shema-show'},{storage}),{moment:3,reveal:2});
 assert.equal(peekPracticeResume({storage}),null);
 clearResume({storage});assert.equal(storage.getItem(RESUME_KEY),null);
});
test('Back to Practice: the passage reference comes back; nothing else',()=>{
 const storage=memory();createHandoff({question:'Who is the Holy Ghost?',from:{kind:'practice',passage:'Deuteronomy 6:4',mode:'recall',kjv:'Hear, O Israel'}},{storage,now:NOW});
 assert.ok(!JSON.stringify(storage.dump()).includes('Hear, O Israel'));
 takeHandoff({storage,now:NOW});beginReturn({storage});
 assert.equal(peekPracticeResume({storage}),'Deuteronomy 6:4');assert.equal(peekLessonResume({lessonId:'OG.1.LESSON.18',moveId:'shema-show'},{storage}),null);
});

// ---- server: when may the page OFFER the handoff? ----
const askScope=q=>selectAskStandards(q).length>0;
const lesson={kind:'lesson',lessonId:'OG.1.LESSON.18',step:'teach',standardIds:['OG.1.1.18'],assessment:false};
const redirect=(...steps)=>({decision:'redirect',trace:[{step:'classify',kind:'deterministic',result:'question'},...steps]});
const clear={step:'input-moderation',kind:'model',result:'clear'};
const none={step:'retrieval',kind:'deterministic',result:'none'};
test('server: offered only for a clean, moderated, non-assessment lesson/practice redirect that Ask covers',()=>{
 assert.equal(askHandoffFor({surface:lesson,decision:redirect(clear,none),transcript:'What does it mean to be born again?',askScope}),true);
 assert.equal(askHandoffFor({surface:{...lesson,kind:'practice'},decision:redirect(clear,none),transcript:'Why be baptized in Jesus name?',askScope}),true);
 assert.equal(askHandoffFor({surface:lesson,decision:redirect(clear,{step:'retrieval',result:'standards:OG.1.1.18'},{step:'mixed-topic',result:'uncovered-clause'}),transcript:'What is the Shema and what is the new birth?',askScope}),true);
});
test('server: fail closed for Ask, assessment, other decisions, flagged/unmoderated, teacher-not-covered, out-of-scope, missing scope',()=>{
 const q='What does it mean to be born again?';
 const cases=[
  {surface:{...lesson,kind:'ask'},decision:redirect(clear,none),transcript:q,askScope},
  {surface:{...lesson,assessment:true},decision:redirect(clear,none),transcript:q,askScope},
  {surface:lesson,assessment:{active:true},decision:redirect(clear,none),transcript:q,askScope},
  {surface:lesson,decision:{...redirect(clear,none),decision:'teach'},transcript:q,askScope},
  {surface:lesson,decision:{...redirect(clear,none),decision:'assessment-hold'},transcript:q,askScope},
  {surface:lesson,decision:redirect(),transcript:q,askScope},
  {surface:lesson,decision:redirect({...clear,result:'flagged:violence'},none),transcript:q,askScope},
  {surface:lesson,decision:redirect(clear,{step:'retrieval',result:'standards:OG.1.1.18'},{step:'teacher',result:'not-covered'}),transcript:q,askScope},
  {surface:lesson,decision:redirect(clear,none),transcript:'What is the weather today?',askScope},
  {surface:lesson,decision:redirect(clear,none),transcript:q,askScope:null},
  {surface:lesson,decision:redirect(clear,none),transcript:q,askScope:()=>{throw new Error('x');}},
  {surface:lesson,decision:redirect(clear,none),transcript:'x'.repeat(501),askScope:()=>true},
  {surface:null,decision:redirect(clear,none),transcript:q,askScope},
 ];
 cases.forEach((c,i)=>assert.equal(askHandoffFor(c),false,'case '+i));
});

for(const [name,fn] of tests){try{await fn();passed++;console.log('ok - '+name);}catch(e){console.error('not ok - '+name);throw e;}}
console.log(`Ask handoff checks passed (${passed})`);
