// Practice home (six banners): offline checks for the helpers behind them.
import assert from 'node:assert/strict';
import {summarize,verseRows,referenceForId,parsePassageId,resolveItems,recordPracticeDay,practiceStreak,DAYS_KEY} from '../src/core/practice/practiceHome.js';
import {OG1_PRACTICE_ITEMS} from '../src/core/practice/og1Practice.js';
import {applyOutcome,emptyProgress} from '../src/core/practice/spacedRepetition.js';

const DAY=86400000,NOW=Date.parse('2026-12-13T15:00:00Z');
const [a,b,c]=OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt);
let passed=0;const ok=async(n,f)=>{await f();passed++;console.log('ok - '+n);};

await ok('summary: due = learned and due; learning = box 0, newest first; memorized = box 1+',()=>{
 let p=emptyProgress();
 p=applyOutcome(p,a.id,{result:'exact',hints:0},NOW-2*DAY);      // box 1, due NOW-1 day
 p=applyOutcome(p,b.id,{result:'learning',hints:0},NOW-DAY);     // box 0
 p=applyOutcome(p,c.id,{result:'exact',hints:0},NOW);            // box 1, due tomorrow
 const s=summarize(p,NOW);
 assert.deepEqual(s.due,[a.id]);assert.deepEqual(s.learning,[b.id]);assert.deepEqual(s.memorized.sort(),[a.id,c.id].sort());assert.equal(s.total,3);
 const rows=verseRows(p,NOW);
 assert.deepEqual(rows.map(r=>r.kind),['due','learning','memorized']);
 assert.equal(rows[2].status,'Memorized · review in 1 day');
});
await ok('chosen passages: id parsed back to a reference; text re-read from the KJV source',async()=>{
 const id='kjv-passage:John.11.35-35';
 assert.deepEqual(parsePassageId(id),{osis:'John',chapter:11,from:35,to:35});
 assert.equal(referenceForId(id),'John 11:35');
 assert.equal(parsePassageId('nope'),null);assert.equal(referenceForId('nope'),null);
 const fetcher=async url=>{assert.match(String(url),/book=John&chapter=11/);return new Response(JSON.stringify({translation:'kjv',verses:[{verse:35,text:'Jesus wept.'}]}),{status:200});};
 const items=await resolveItems([a.id,id,'nope'],{fetcher});
 assert.deepEqual(items.map(i=>i.id),[a.id,id]);assert.equal(items[1].kjvText,'Jesus wept.');
 const down=await resolveItems([id],{fetcher:async()=>new Response('',{status:500})});
 assert.deepEqual(down,[],'unreadable passages are left out, never invented');
});
await ok('streak: consecutive practice days ending today or yesterday',()=>{
 const m=new Map();const st={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
 assert.equal(practiceStreak(st,NOW),0);
 for(const d of [3,2,1])recordPracticeDay(st,NOW-d*DAY);
 assert.equal(practiceStreak(st,NOW),3,'yesterday still counts');
 recordPracticeDay(st,NOW);assert.equal(practiceStreak(st,NOW),4);
 assert.equal(practiceStreak(st,NOW+2*DAY),0,'a missed day resets it');
 assert.ok(JSON.parse(m.get(DAYS_KEY)).every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)),'only dates are stored');
 assert.equal(practiceStreak({getItem:()=>{throw new Error('blocked');}},NOW),0);
});
console.log(`Practice home checks passed (${passed})`);
