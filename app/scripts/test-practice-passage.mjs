// Practice with Jeremiah: learner-chosen KJV passages. Offline tests only:
// the Bible route, voice and audio are mocked. No network, no paid calls.
import assert from 'node:assert/strict';
import {BOOKS,MAX_PASSAGE_VERSES,MAX_PASSAGE_WORDS,PASSAGE_ERROR,buildPassageItem,findBook,loadKjvChapter} from '../src/core/practice/passageSource.js';
import {FIXED_LINES,allPracticeLines,hintFullLine,promptLine} from '../src/core/practice/practiceLines.js';
import {checkRecall} from '../src/core/practice/speechAmbiguity.js';
import {createPracticeController} from '../src/core/practice/practiceController.js';
import {OG1_PRACTICE_ITEMS,OG1_PRACTICE_LINES} from '../src/core/practice/og1Practice.js';
import {createAshSpeaker} from '../src/features/practice/practiceVoice.js';
import {createCaptureListener,createServerTranscriber} from '../src/features/practice/persistentVoice.js';
import {EXPECTED_LINE_COUNT} from './generate-practice-clips.mjs';
import {isAllowedNarrationText} from '../server/narrationHandler.mjs';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};

// Mock chapter in the shape /api/bible/chapter returns (verse 18 deliberately absent).
const JOHN3=[
 {verse:16,text:'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.'},
 {verse:17,text:'¶ For God sent not his Son into the world to condemn the world; but that the world through him might be saved.'},
 {verse:19,text:'And this is the condemnation, that light is come into the world, and men loved darkness rather than light, because their deeds were evil.'},
];
const V16=JOHN3[0].text,V17='For God sent not his Son into the world to condemn the world; but that the world through him might be saved.';
const okFetch=(verses,extra={})=>async url=>{okFetch.last=url;return {ok:true,status:200,json:async()=>({translation:'kjv',source:'eBible.org',sourceId:'eng-kjv2006',verses,...extra})};};
const statusFetch=status=>async()=>({ok:false,status,json:async()=>({error:'x'})});

// ---- Selection: single verse and ranges, exact text ----
await test('catalog: all 66 books by testament, found by name or alias',()=>{
 assert.equal(BOOKS.length,66);
 assert.equal(BOOKS.filter(b=>b.testament==='OT').length,39);
 assert.equal(findBook('John').osis,'John');
 assert.equal(findBook('Psalms').chapters,150);
 assert.equal(findBook('Nope'),null);
});
await test('single verse: exact KJV words from the source, reference and spoken reference',()=>{
 const {item}=buildPassageItem({book:'John',chapter:3,from:16,verses:JOHN3});
 assert.equal(item.reference,'John 3:16');
 assert.equal(item.spokenReference,'John chapter three, verse sixteen');
 assert.equal(item.kjvText,V16);
 assert.equal(item.phrases.join(' '),item.kjvText,'phrases rebuild the exact text');
 assert.equal(item.verseCount,1);
 assert.equal(item.excerpt,false);
 assert.equal(item.id,'kjv-passage:John.3.16-16');
 assert.equal(promptLine(item),'Say John chapter three, verse sixteen.');
 assert.equal(hintFullLine(item),'Here is the whole verse. '+V16);
});
await test('multi-verse range: verses joined in order, paragraph marks removed, words untouched',()=>{
 const {item}=buildPassageItem({book:findBook('John'),chapter:3,from:16,to:17,verses:JOHN3});
 assert.equal(item.reference,'John 3:16-17');
 assert.equal(item.spokenReference,'John chapter three, verses sixteen to seventeen');
 assert.equal(item.kjvText,V16+' '+V17);
 assert.deepEqual(item.verses.map(v=>v.verse),[16,17]);
 assert.equal(hintFullLine(item),'Here is the whole passage. '+V16+' '+V17);
 assert.equal(item.phrases.join(' '),item.kjvText);
});
await test('numbered books read naturally',()=>{
 const {item}=buildPassageItem({book:'1 Corinthians',chapter:8,from:6,verses:[{verse:6,text:'But to us there is but one God, the Father, of whom are all things, and we in him; and one Lord Jesus Christ, by whom are all things, and we by him.'}]});
 assert.equal(item.reference,'1 Corinthians 8:6');
 assert.equal(item.spokenReference,'First Corinthians chapter eight, verse six');
});

// ---- Unavailable or invalid passages: refused, never filled in ----
await test('a missing verse in the range refuses the whole passage (no gaps, no invented text)',()=>{
 assert.deepEqual(buildPassageItem({book:'John',chapter:3,from:17,to:19,verses:JOHN3}),{error:'missing-verse',verse:18});
 assert.deepEqual(buildPassageItem({book:'John',chapter:3,from:40,verses:JOHN3}),{error:'missing-verse',verse:40});
});
await test('bad book, chapter, range, too many verses and too many words are refused with plain reasons',()=>{
 assert.equal(buildPassageItem({book:'Nope',chapter:1,from:1,verses:JOHN3}).error,'book');
 assert.equal(buildPassageItem({book:'John',chapter:22,from:1,verses:JOHN3}).error,'chapter');
 assert.equal(buildPassageItem({book:'John',chapter:3,from:17,to:16,verses:JOHN3}).error,'range');
 const many=Array.from({length:10},(_,i)=>({verse:i+1,text:'Jesus wept.'}));
 assert.equal(buildPassageItem({book:'John',chapter:11,from:1,to:MAX_PASSAGE_VERSES+1,verses:many}).error,'too-many');
 assert.ok(buildPassageItem({book:'John',chapter:11,from:1,to:MAX_PASSAGE_VERSES,verses:many}).item);
 const long=[{verse:1,text:Array.from({length:MAX_PASSAGE_WORDS+1},()=>'word').join(' ')+'.'}];
 assert.equal(buildPassageItem({book:'John',chapter:1,from:1,verses:long}).error,'too-long');
 for(const key of ['book','chapter','range','too-many','too-long','missing-verse','scope','not-found','network','source'])assert.ok(PASSAGE_ERROR[key],key);
});
await test('chapter loader: uses the existing KJV route and maps every failure without text',async()=>{
 const got=await loadKjvChapter('John',3,{fetcher:okFetch(JOHN3)});
 assert.equal(okFetch.last,'/api/bible/chapter?translation=kjv&book=John&chapter=3');
 assert.equal(got.verses[1].text,V17);
 assert.deepEqual(await loadKjvChapter('John',3,{fetcher:statusFetch(403)}),{error:'scope'},'OG.1-only builds refuse other chapters');
 assert.deepEqual(await loadKjvChapter('John',3,{fetcher:statusFetch(404)}),{error:'not-found'});
 assert.deepEqual(await loadKjvChapter('John',3,{fetcher:statusFetch(502)}),{error:'source'});
 assert.deepEqual(await loadKjvChapter('John',3,{fetcher:async()=>{throw new Error('offline');}}),{error:'network'});
 assert.deepEqual(await loadKjvChapter('John',3,{fetcher:okFetch([])}),{error:'source'});
 assert.deepEqual(await loadKjvChapter('John',3,{fetcher:okFetch(JOHN3,{translation:'web'})}),{error:'source'},'never another translation');
 assert.deepEqual(await loadKjvChapter('John',99,{fetcher:okFetch(JOHN3)}),{error:'chapter'});
});

// ---- Checking: the chosen text is what is checked ----
await test('exact recall of a chosen passage passes; intentional mistakes are caught',()=>{
 const {item}=buildPassageItem({book:'John',chapter:3,from:16,to:17,verses:JOHN3});
 assert.equal(checkRecall(item,V16+' '+V17,{source:'typed'}).status,'exact');
 assert.equal(checkRecall(item,(V16+' '+V17).toLowerCase().replace(/[,.;]/g,''),{source:'voice'}).status,'exact','punctuation and case do not matter');
 const changed=checkRecall(item,(V16+' '+V17).replace('everlasting','eternal'),{source:'typed'});
 assert.notEqual(changed.status,'exact');
 assert.ok(changed.differences.some(d=>d.type==='changed'&&d.expected==='everlasting'&&d.given==='eternal'));
 const dropped=checkRecall(item,V16,{source:'typed'});
 assert.notEqual(dropped.status,'exact','the second verse is required');
 assert.equal(dropped.missedPhrase,4,'the hint points at the first missed phrase (start of verse 17)');
});
await test('controller: a chosen passage runs the same loop, Jeremiah never says anything outside the fixed lines and the passage',async()=>{
 const {item}=buildPassageItem({book:'John',chapter:3,from:16,verses:JOHN3});
 const spoken=[],answers=[{transcript:V16.replace('loved','love')},{transcript:V16}];
 const outcomes=[];
 let view;
 const c=createPracticeController({items:[item],speak:async line=>{spoken.push(line);return 'ended';},listen:async()=>answers.shift(),onChange:v=>{view=v;},onOutcome:(id,o)=>outcomes.push([id,o])});
 c.start();
 for(let i=0;i<50&&view.state.phase!=='done';i++)await new Promise(r=>setTimeout(r,0));
 assert.equal(view.state.phase,'done');
 assert.deepEqual(outcomes,[['kjv-passage:John.3.16-16',{result:'exact',hints:1}]]);
 const allowed=new Set([...Object.values(FIXED_LINES),...allPracticeLines([item])]);
 for(const line of spoken)assert.ok(allowed.has(line),line);
 assert.ok(spoken.includes('Say John chapter three, verse sixteen.'));
});

// ---- Voice: no new paid audio, no expected words sent to transcription ----
await test('speaker: passage lines without a clip are shown on screen and never requested from the server',async()=>{
 const urls=[];
 class FakeAudio{play(){urls.push(this.src);queueMicrotask(()=>this.onended?.());return Promise.resolve();}pause(){}removeAttribute(){}load(){}}
 const lesson=new Set(OG1_PRACTICE_LINES);
 const diag=[];
 const speak=createAshSpeaker({Audio:FakeAudio,clipUrls:new Map([[FIXED_LINES.welcome,'/practice-audio/a.mp3']]),textOnly:l=>!lesson.has(l),onDiag:d=>diag.push(d)});
 const ac=new AbortController();
 const p=speak('Say John chapter three, verse sixteen.',{signal:ac.signal});ac.abort();
 assert.equal(await p,'ended');
 assert.equal(await speak(FIXED_LINES.welcome),'ended');
 assert.deepEqual(urls,['/practice-audio/a.mp3'],'only the static fixed-line clip played');
 assert.ok(diag.includes('clip text-only'));
 assert.equal(isAllowedNarrationText('Say John chapter three, verse sixteen.',{JEREMIAH_PRACTICE_NARRATION:'true'}),false,'server allow-list unchanged');
});
await test('transcription request carries audio only: no reference, no expected words; thinking state is reported',async()=>{
 const sent=[];
 const transcriber=createServerTranscriber({fetcher:async(url,init)=>{sent.push(init);return {ok:true,status:200,json:async()=>({text:'For God so loved'})};}});
 const stages=[];
 const listen=createCaptureListener({capture:{open:async()=>({}),recordTurn:async()=>({blob:{size:2000,type:'audio/mp4'},ms:1200,mime:'audio/mp4'})},transcriber,onStage:s=>stages.push(s)});
 assert.deepEqual(await listen({expectedWords:25}),{transcript:'For God so loved'});
 assert.deepEqual(stages,['thinking',null]);
 const headers=JSON.stringify(sent[0].headers);
 assert.ok(!/God|John|loved/i.test(headers));
 assert.deepEqual(Object.keys(sent[0].headers).sort(),['Content-Type','X-Recording-Ms']);
});

// ---- Lesson regression ----
await test('lesson practice unchanged: same items, same allow-listed lines, same clip count',()=>{
 assert.equal(OG1_PRACTICE_LINES.length,EXPECTED_LINE_COUNT);
 assert.ok(OG1_PRACTICE_ITEMS.every(i=>!i.passage));
 for(const item of OG1_PRACTICE_ITEMS)assert.ok(/^Here (is the whole verse|are the words)\. /.test(hintFullLine(item)),item.reference);
});

console.log(`\n${passed} passage practice tests passed (offline, mocked Bible route and voice, no paid calls).`);
