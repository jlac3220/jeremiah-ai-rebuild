// Practice with Jeremiah: Today's Verse, topic suggestions and learner-chosen
// KJV passages. Offline: the Bible source is mocked, no paid calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import OG_1_LESSON from '../src/core/classroom/content/OG_1_LESSON.js';
import {OG1_PRACTICE_ITEMS,OG1_PRACTICE_LINES} from '../src/core/practice/og1Practice.js';
import {allPracticeLines,promptLine} from '../src/core/practice/practiceLines.js';
import {checkRecall} from '../src/core/practice/speechAmbiguity.js';
import {createPracticeController} from '../src/core/practice/practiceController.js';
import {createAshSpeaker} from '../src/features/practice/practiceVoice.js';
import {parsePassage,passageItem,loadKjvChapter,loadPassage,resolveBook,passageReference,MAX_PASSAGE_VERSES,MAX_PASSAGE_WORDS,PASSAGE_ERROR} from '../src/core/practice/scripturePassage.js';
import {todaysVerse,topicSuggestions,PRACTICE_TOPICS,DAILY_REFERENCES,standardItem,localDayNumber} from '../src/core/practice/dailyVerse.js';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};

// A mocked KJV chapter as /api/bible/chapter returns it. Text is test data only.
const JOHN3={translation:'kjv',source:'eBible.org',sourceId:'eng-kjv2006',book:'John',chapter:3,verses:[
 {verse:16,text:'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.'},
 {verse:17,text:'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.'},
 {verse:18,text:'He that believeth on him is not condemned:'},
]};
const john=resolveBook('John');
const okFetch=(payload,calls=[])=>async(url,opts)=>{calls.push({url,opts});return {ok:true,status:200,json:async()=>payload};};

await test('single verse: exact KJV text from the source, stable id and reference',()=>{
 const {item}=passageItem({book:john,chapter:3,start:16},JOHN3);
 assert.equal(item.reference,'John 3:16');
 assert.equal(item.id,'kjv:John 3:16');
 assert.equal(item.kjvText,JOHN3.verses[0].text);
 assert.equal(item.spokenReference,'John chapter three, verse sixteen');
 assert.equal(item.phrases.join(' '),item.kjvText,'phrases rebuild the exact verse');
 assert.equal(item.excerpt,false);
});

await test('multi-verse contiguous range: verses joined verbatim, in order',()=>{
 const {item}=passageItem({book:john,chapter:3,start:16,end:17},JOHN3);
 assert.equal(item.reference,'John 3:16-17');
 assert.equal(item.kjvText,JOHN3.verses[0].text+' '+JOHN3.verses[1].text);
 assert.deepEqual(item.verses.map(v=>v.verse),[16,17]);
 assert.equal(item.spokenReference,'John chapter three, verses sixteen to seventeen');
});

await test('intentional mistakes are caught; the exact answer passes',()=>{
 const {item}=passageItem({book:john,chapter:3,start:16,end:17},JOHN3);
 assert.equal(checkRecall(item,item.kjvText,{source:'typed'}).status,'exact');
 const changed=checkRecall(item,item.kjvText.replace('everlasting','eternal'),{source:'typed'});
 assert.notEqual(changed.status,'exact');
 assert.ok(changed.differences.some(d=>d.expected==='everlasting'));
 const missing=checkRecall(item,JOHN3.verses[0].text,{source:'typed'});
 assert.notEqual(missing.status,'exact','leaving out verse 17 is not exact');
 assert.ok(missing.missedPhrase>0,'the hint points at the first missed phrase');
});

await test('unavailable passages are never filled in',async()=>{
 const gap={...JOHN3,verses:JOHN3.verses.filter(v=>v.verse!==17)};
 assert.deepEqual(passageItem({book:john,chapter:3,start:16,end:18},gap),{error:'unavailable',missingVerse:17});
 assert.equal(passageItem({book:john,chapter:3,start:40},JOHN3).error,'unavailable','verse beyond the chapter');
 assert.equal(passageItem({book:john,chapter:3,start:16},{...JOHN3,translation:'web'}).error,'unavailable','only KJV');
 assert.equal(passageItem({book:john,chapter:4,start:16},JOHN3).error,'unavailable','chapter mismatch');
 assert.equal(passageItem({book:john,chapter:3,start:16},{...JOHN3,verses:[{verse:16,text:'  '}]}).error,'unavailable');
 assert.equal((await loadKjvChapter(john,3,{fetcher:async()=>({ok:false,status:404})}))?.error,'unavailable');
 assert.equal((await loadKjvChapter(john,3,{fetcher:async()=>({ok:false,status:502})}))?.error,'unavailable');
 assert.equal((await loadKjvChapter(john,3,{fetcher:async()=>({ok:false,status:403})}))?.error,'restricted','OG.1-scoped deployments');
 assert.equal((await loadKjvChapter(john,3,{fetcher:async()=>{throw new Error('offline');}}))?.error,'offline');
 assert.equal((await loadKjvChapter(john,3,{fetcher:okFetch({...JOHN3,verses:[]})}))?.error,'unavailable');
 assert.equal((await loadKjvChapter(john,3,{fetcher:okFetch({...JOHN3,book:'Gen'})}))?.error,'unavailable');
 assert.equal((await loadKjvChapter(john,22))?.error,'unavailable','John has 21 chapters');
 for(const code of ['invalid','unavailable','restricted','offline','too-many-verses','too-long'])assert.ok(PASSAGE_ERROR[code],code);
});

await test('length limits keep a passage sayable in one 30 s answer',()=>{
 const many={...JOHN3,verses:Array.from({length:10},(_,i)=>({verse:i+1,text:'Jesus wept.'}))};
 assert.equal(passageItem({book:john,chapter:3,start:1,end:MAX_PASSAGE_VERSES},many).item.verses.length,MAX_PASSAGE_VERSES);
 assert.equal(passageItem({book:john,chapter:3,start:1,end:MAX_PASSAGE_VERSES+1},many).error,'too-many-verses');
 const long={...JOHN3,verses:[{verse:1,text:Array(MAX_PASSAGE_WORDS+1).fill('word').join(' ')+'.'}]};
 assert.equal(passageItem({book:john,chapter:3,start:1},long).error,'too-long');
});

await test('loads through the existing Bible Support endpoint, KJV only',async()=>{
 const calls=[];
 const r=await loadPassage({book:john,chapter:3,start:16,end:17},{fetcher:okFetch(JOHN3,calls)});
 assert.equal(r.item.reference,'John 3:16-17');
 assert.equal(calls.length,1);
 const u=new URL(calls[0].url,'http://x');
 assert.equal(u.pathname,'/api/bible/chapter');
 assert.deepEqual(Object.fromEntries(u.searchParams),{translation:'kjv',book:'John',chapter:'3'});
});

await test('references parse strictly (no silent fallback to Genesis)',()=>{
 assert.equal(parsePassage('Hezekiah 1:1'),null);
 assert.equal(parsePassage('John 22:1'),null);
 assert.equal(parsePassage('John 3:17-16'),null);
 const p=parsePassage('1 Thessalonians 5:17');assert.equal(p.book.osis,'1Thess');
 assert.equal(passageReference(parsePassage('Psalm 46:1').book,46,1),'Psalm 46:1');
 assert.equal(resolveBook(''),null);
});

await test('Today\'s Verse: standards text only, stable for the local day',()=>{
 const morning=new Date(2026,11,1,0,5),night=new Date(2026,11,1,23,55),next=new Date(2026,11,2,9,0);
 assert.equal(todaysVerse(morning).item.id,todaysVerse(night).item.id,'same verse all day');
 assert.equal(localDayNumber(next)-localDayNumber(morning),1);
 const seen=new Set();
 for(let d=0;d<DAILY_REFERENCES.length;d++)seen.add(todaysVerse(new Date(2026,0,1+d)).item.reference);
 assert.equal(seen.size,DAILY_REFERENCES.length,'rotates through every daily passage');
 const lessonTexts=new Set(OG_1_LESSON.instructionalMoves.flatMap(m=>m.scripture||[]).concat(OG_1_LESSON.brain.requiredScripture).map(v=>v.text));
 for(const ref of DAILY_REFERENCES){
  const item=standardItem(ref);
  assert.ok(item,ref);assert.equal(item.excerpt,false,ref);
  assert.ok(item.id.startsWith('OG.1.LESSON.18:')||item.id.startsWith('NB.1.1.18:'),ref);
  if(item.id.startsWith('OG.1'))assert.ok(lessonTexts.has(item.kjvText),'verbatim lesson text: '+ref);
 }
});

await test('topics: references only; every one resolves to standards text or the KJV source',()=>{
 const ids=PRACTICE_TOPICS.map(t=>t.id);
 for(const want of ['faith','prayer','repentance','salvation','one-true-god','peace','strength'])assert.ok(ids.includes(want),want);
 for(const t of PRACTICE_TOPICS)for(const sug of topicSuggestions(t.id)){
  assert.ok(sug.selection,'parses: '+sug.reference);
  if(sug.item)assert.equal(sug.item.reference,sug.reference);
 }
 const src=fs.readFileSync(new URL('../src/core/practice/dailyVerse.js',import.meta.url),'utf8');
 assert.ok(!/kjvText\s*:|text\s*:\s*['"]/.test(src),'no Scripture text is authored in the curation file');
});

await test('lesson regression: OG.1 items, ids and clip lines unchanged; Today\'s Verse shares them',()=>{
 assert.equal(OG1_PRACTICE_ITEMS.length,16);
 assert.equal(OG1_PRACTICE_LINES.length,116);
 const shema=standardItem('Deuteronomy 6:4');
 assert.deepEqual(shema,OG1_PRACTICE_ITEMS[0],'same item and id: shared schedule and Ash clips');
 assert.ok(OG1_PRACTICE_LINES.includes(promptLine(shema)));
 const {item}=passageItem({book:john,chapter:3,start:16},JOHN3);
 const lines=allPracticeLines([item]);
 assert.ok(!OG1_PRACTICE_LINES.includes(promptLine(item)),'a chosen passage has no pre-generated prompt clip');
 assert.ok(lines.every(l=>typeof l==='string'));
});

await test('a chosen passage runs the same recall loop; listen gets no expected words',async()=>{
 const {item}=passageItem({book:john,chapter:3,start:16,end:17},JOHN3);
 const listenCalls=[],outcomes=[];
 const answers=[{transcript:item.kjvText.replace('saved','condemned')},{transcript:item.kjvText}];
 const c=createPracticeController({items:[item],welcome:false,
  speak:async()=>'ended',
  listen:async opts=>{listenCalls.push(opts);return answers.shift()||{noSpeech:true};},
  onOutcome:(id,o)=>outcomes.push([id,o]),
 });
 c.start();
 for(let i=0;i<50&&c.state.phase!=='done';i++)await new Promise(r=>setTimeout(r,0));
 assert.equal(c.state.phase,'done');
 assert.deepEqual(outcomes,[['kjv:John 3:16-17',{result:'exact',hints:1}]]);
 for(const opts of listenCalls){
  assert.deepEqual(Object.keys(opts).sort(),['expectedWords','signal']);
  assert.equal(typeof opts.expectedWords,'number','only a word count, never the words');
 }
});

await test('lines without a clip are shown, never sent to the narration endpoint',async()=>{
 const seen=[];
 const clipUrls=new Map([['Word for word. Well done.','/practice-audio/x.mp3']]);
 const requested=[];
 class FakeAudio{set src(v){requested.push(v);setTimeout(()=>this.onended?.(),0);}play(){return Promise.resolve();}pause(){}removeAttribute(){}load(){}}
 const speak=createAshSpeaker({Audio:FakeAudio,clipUrls,skipClip:line=>{seen.push(line);return !clipUrls.has(line);}});
 const ctl=new AbortController();
 setTimeout(()=>ctl.abort(),20);
 assert.equal(await speak('Say John chapter three, verse sixteen.',{signal:ctl.signal}),'ended');
 assert.equal(await speak('Word for word. Well done.'),'ended');
 assert.deepEqual(seen,['Say John chapter three, verse sixteen.','Word for word. Well done.']);
 assert.deepEqual(requested,['/practice-audio/x.mp3'],'no /api/jeremiah/narration request for free text');
});

console.log(`\n${passed} passage practice tests passed (offline, mocked KJV source, no paid calls).`);
