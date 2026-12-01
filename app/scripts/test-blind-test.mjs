// Blind Test and the provisional mastery rule. Offline only: voice, audio and
// transcription are mocked; no paid calls.
import assert from 'node:assert/strict';
import {createPracticeController} from '../src/core/practice/practiceController.js';
import {createSession,reduceSession} from '../src/core/practice/recallSession.js';
import {emptyLedger,recordEvidence,masteredEntries,inProgressEntries,sampleBlindRound,passageKey,loadLedger,saveLedger,MASTERY_KEY} from '../src/core/practice/masteryEvidence.js';
import {FIXED_LINES,promptLine} from '../src/core/practice/practiceLines.js';
import {OG1_PRACTICE_ITEMS} from '../src/core/practice/og1Practice.js';
import {applyOutcome,emptyProgress,loadProgress,saveProgress} from '../src/core/practice/spacedRepetition.js';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};
const settle=()=>new Promise(r=>setTimeout(r,0));
const items=OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt);
const [A,B]=items;
const H=3600000,DAY=24*H;
const T0=new Date(2026,11,1,9,0,0).getTime();
const EX={result:'exact',hints:0};
const master=(ledger,item,start=T0)=>[0,1,4].reduce((l,d)=>recordEvidence(l,item,EX,{now:start+d*DAY}),ledger);
const memStorage=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};

// ---- Eligibility: the provisional rule ----
await test('three unaided exact recalls on days 0, 1 and 4 master a passage',()=>{
 const l=master(emptyLedger(),A);
 assert.equal(masteredEntries(l).length,1);
});
await test('repeats on the same day count once (box height is not evidence)',()=>{
 let l=emptyLedger();
 for(let i=0;i<6;i++)l=recordEvidence(l,A,EX,{now:T0+i*H});
 assert.equal(masteredEntries(l).length,0);
 assert.equal(l.items[passageKey(A)].streak.length,1);
});
await test('the 3rd success must come at least 3 days after the 2nd',()=>{
 let l=emptyLedger();
 for(const d of [0,1,2,3])l=recordEvidence(l,A,EX,{now:T0+d*DAY});
 assert.equal(masteredEntries(l).length,0,'days 0,1,2,3 are not enough');
 l=recordEvidence(l,A,EX,{now:T0+4*DAY});
 assert.equal(masteredEntries(l).length,1);
});
await test('a calendar-day change alone is not a day apart',()=>{
 let l=recordEvidence(emptyLedger(),A,EX,{now:new Date(2026,11,1,23,30).getTime()});
 l=recordEvidence(l,A,EX,{now:new Date(2026,11,2,0,30).getTime()});
 assert.equal(l.items[passageKey(A)].streak.length,1);
});
await test('hinted, read-first, unclear and skipped answers are never evidence',()=>{
 let l=emptyLedger();
 [0,1,4,9].forEach(d=>{
  l=recordEvidence(l,A,{result:'exact',hints:1},{now:T0+d*DAY});
  l=recordEvidence(l,A,{result:'exact',hints:0,studied:true},{now:T0+d*DAY+H});
  l=recordEvidence(l,A,{result:'unclear',hints:0},{now:T0+d*DAY+2*H});
  l=recordEvidence(l,A,{result:'skipped',hints:0},{now:T0+d*DAY+3*H});
 });
 assert.equal(masteredEntries(l).length,0);
 assert.equal(inProgressEntries(l).length,0);
});
await test('a miss before mastery restarts the count; history is kept',()=>{
 let l=recordEvidence(emptyLedger(),A,EX,{now:T0});
 l=recordEvidence(l,A,EX,{now:T0+DAY});
 l=recordEvidence(l,A,{result:'learning',hints:3},{now:T0+2*DAY});
 const e=l.items[passageKey(A)];
 assert.equal(e.streak.length,0);
 assert.equal(e.history.length,3);
});
await test('legacy Leitner progress grants no mastery',()=>{
 let p=emptyProgress();
 for(let i=0;i<6;i++)p=applyOutcome(p,A.id,EX,T0+i*H);
 assert.equal(p.items[A.id].box,5);
 const s=memStorage();saveProgress(s,p);
 assert.equal(masteredEntries(loadLedger(s)).length,0);
});
await test('the same reference and words share evidence across paths; different words do not',()=>{
 const daily={...A,id:'daily-copy'};
 assert.equal(passageKey(daily),passageKey(A));
 assert.notEqual(passageKey({...A,kjvText:A.kjvText+' extra'}),passageKey(A));
});

// ---- Sampling ----
await test('empty pool: no round is drawn',()=>{
 assert.deepEqual(sampleBlindRound(emptyLedger()),[]);
});
await test('small pool: every mastered passage once, no more',()=>{
 let l=master(emptyLedger(),A);l=master(l,B);
 const r=sampleBlindRound(l,{limit:5});
 assert.equal(r.length,2);
 assert.equal(new Set(r.map(i=>i.masteryKey)).size,2);
});
await test('large pool: up to 5, unique, drawn only from mastered, random',()=>{
 let l=emptyLedger();
 items.forEach((it,i)=>{l=i<items.length-1?master(l,it):recordEvidence(l,it,EX,{now:T0});});
 const masteredKeys=new Set(masteredEntries(l).map(e=>e.key));
 assert.ok(masteredKeys.size>=5,'fixture needs at least 5 mastered');
 const seen=new Set();
 for(let k=0;k<40;k++){
  const r=sampleBlindRound(l,{limit:5});
  assert.equal(r.length,5);
  assert.equal(new Set(r.map(i=>i.masteryKey)).size,5,'without replacement');
  r.forEach(i=>{assert.ok(masteredKeys.has(i.masteryKey));seen.add(i.masteryKey);});
 }
 assert.equal(seen.size,masteredKeys.size,'every mastered passage can be drawn');
 let n=0;const rng=()=>[0.99,0.0,0.5,0.25,0.75,0.1][n++%6];
 const first=sampleBlindRound(l,{random:rng}).map(i=>i.reference);
 n=0;assert.deepEqual(sampleBlindRound(l,{random:rng}).map(i=>i.reference),first,'injected randomness is deterministic');
});
await test('items are rebuilt from the stored verified text (works for custom passages)',()=>{
 const custom={id:'kjv-passage:JHN.3.16-16',reference:'John 3:16',spokenReference:'John chapter three, verse sixteen',kjvText:'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',phrases:['For God so loved the world,'],passage:true,verseCount:1,sourceId:'kjv-passage'};
 const l=master(emptyLedger(),custom);
 const [it]=sampleBlindRound(l);
 assert.equal(it.kjvText,custom.kjvText);assert.equal(it.passage,true);
});

// ---- The scored session: no aids, no reveal ----
function harness(round){
 const spoken=[],outcomes=[];let listenResolve=null;
 const speak=line=>{spoken.push(line);return Promise.resolve('ended');};
 const listen=()=>new Promise(r=>{listenResolve=r;});
 const c=createPracticeController({items:round,blind:true,welcome:false,speak,listen,onOutcome:(id,o)=>outcomes.push([id,o])});
 return {c,spoken,outcomes,hear:async t=>{listenResolve(t);await settle();await settle();}};
}
const roundOf=(...its)=>{let l=emptyLedger();its.forEach(i=>{l=master(l,i);});return sampleBlindRound(l,{random:()=>0});};

await test('a miss is recorded at once as learning, with no hint and no words of the verse spoken',async()=>{
 const round=roundOf(A,B);const h=harness(round);
 h.c.start();await settle();await settle();
 assert.equal(h.c.state.phase,'listening');
 await h.hear({transcript:'something else entirely'});
 assert.equal(h.outcomes[0][1].result,'learning');
 assert.equal(h.outcomes[0][1].hints,0);
 for(const line of h.spoken)for(const p of round[0].phrases)assert.ok(!line.includes(p),`spoke verse words: ${line}`);
 assert.ok(h.spoken.includes(FIXED_LINES.moveOn));
 assert.equal(h.c.state.index,1);
});
await test('exact is recorded as unaided Blind Test recall',async()=>{
 const round=roundOf(A);const h=harness(round);
 h.c.start();await settle();await settle();
 await h.hear({transcript:round[0].kjvText,confidence:0.95});
 assert.deepEqual(h.outcomes[0][1],{result:'exact',hints:0,blind:true});
 assert.equal(h.c.state.phase,'done');
});
await test('reading the verse is refused during the test',async()=>{
 const h=harness(roundOf(A));h.c.start();await settle();await settle();
 assert.equal(h.c.study(),false);
 assert.equal(h.c.state.phase,'listening','the open answer turn is not interrupted');
 assert.equal(reduceSession({...createSession(roundOf(A),{blind:true}),phase:'listening'},{type:'STUDY'}).phase,'listening');
});
await test('silence is not a miss; skip and stop work; typing works',async()=>{
 const round=roundOf(A,B);const h=harness(round);
 h.c.start();await settle();await settle();
 await h.hear({noSpeech:true});
 assert.equal(h.outcomes.length,0);
 h.c.skip();await settle();
 assert.equal(h.outcomes[0][1].result,'skipped');
 h.c.useTyping();await settle();
 assert.equal(h.c.submitTyped(round[1].kjvText),true);await settle();
 assert.equal(h.outcomes[1][1].result,'exact');
 const h2=harness(round);h2.c.start();await settle();h2.c.stop();
 assert.equal(h2.c.state.phase,'stopped');assert.equal(h2.outcomes.length,0);
});
await test('a low-confidence answer gets one "say it again", then is unclear, never a miss',()=>{
 const round=roundOf(A);const wrong=round[0].kjvText.replace(/\w+/,'Zebra');
 let st={...createSession(round,{blind:true}),phase:'listening',turn:{kind:'listen'}};
 st=reduceSession(st,{type:'HEARD',transcript:wrong,confidence:0.2});
 assert.equal(st.clarified,true);assert.deepEqual(st.turn.lines,[FIXED_LINES.clarify]);
 st=reduceSession({...st,phase:'listening',turn:{kind:'listen'}},{type:'HEARD',transcript:wrong,confidence:0.2});
 assert.equal(st.outcomes[round[0].id].result,'unclear');
});

// ---- Results feed back without changing mastery ----
await test('a Blind Test miss flags review and keeps mastery; an unaided exact clears it',()=>{
 let l=master(emptyLedger(),A);
 const key=passageKey(A);const at=l.items[key].masteredAt;
 l=recordEvidence(l,A,{result:'learning',hints:0,blind:true},{now:T0+10*DAY,mode:'blind'});
 assert.equal(l.items[key].masteredAt,at,'mastery kept');
 assert.ok(l.items[key].review,'flagged for review');
 assert.equal(l.items[key].blind.tests,1);assert.equal(l.items[key].blind.exact,0);
 assert.equal(sampleBlindRound(l).length,1,'still eligible');
 l=recordEvidence(l,A,{result:'exact',hints:1},{now:T0+11*DAY});
 assert.ok(l.items[key].review,'aided recall does not clear the flag');
 l=recordEvidence(l,A,EX,{now:T0+12*DAY,mode:'blind'});
 assert.equal(l.items[key].review,null);
 assert.equal(l.items[key].blind.exact,1);
});
await test('Blind Test results are kept apart from aided practice',()=>{
 let l=master(emptyLedger(),A);
 const e=l.items[passageKey(A)];
 assert.equal(e.blind.tests,0,'practice successes are not Blind Test results');
 assert.ok(e.history.every(h=>h.mode==='practice'));
});
await test('ledger persists separately and never touches the lesson schedule',()=>{
 const s=memStorage();
 const p=applyOutcome(emptyProgress(),A.id,EX,T0);saveProgress(s,p);
 const before=s.getItem('jeremiah.practice.v1');
 saveLedger(s,master(emptyLedger(),A));
 assert.equal(s.getItem('jeremiah.practice.v1'),before);
 assert.equal(masteredEntries(loadLedger(s)).length,1);
 s.setItem(MASTERY_KEY,'{broken');
 assert.deepEqual(loadLedger(s),emptyLedger());
 assert.equal(loadProgress(s).items[A.id].box,1);
});

console.log(`\n${passed} blind-test checks passed`);
