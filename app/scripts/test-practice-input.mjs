// Practice with Jeremiah: one session, two ways to answer, and "Read before you
// try". Offline only: voice, audio and transcription are mocked; no paid calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createPracticeController} from '../src/core/practice/practiceController.js';
import {createSession,reduceSession} from '../src/core/practice/recallSession.js';
import {applyOutcome,emptyProgress} from '../src/core/practice/spacedRepetition.js';
import {FIXED_LINES,promptLine} from '../src/core/practice/practiceLines.js';
import {OG1_PRACTICE_ITEMS} from '../src/core/practice/og1Practice.js';
import {createCaptureListener} from '../src/features/practice/persistentVoice.js';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};
const settle=()=>new Promise(r=>setTimeout(r,0));
const item=OG1_PRACTICE_ITEMS.find(i=>!i.excerpt);
const second=OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt)[1];

// A speaker whose lines end only when the test says so, and a listener whose
// results the test delivers by hand (late, to model stale async results).
function harness({items=[item]}={}){
 const spoken=[],listens=[];let endLine=null,view=null;const outcomes=[];
 const speak=(line,{signal}={})=>{spoken.push(line);return new Promise(r=>{endLine=()=>r('ended');signal?.addEventListener('abort',()=>r('ended'),{once:true});});};
 const listen=({signal}={})=>new Promise(resolve=>{const l={signal,resolve,aborted:false};signal?.addEventListener('abort',()=>{l.aborted=true;},{once:true});listens.push(l);});
 const c=createPracticeController({items,welcome:false,speak,listen,onChange:v=>{view=v;},onOutcome:(id,o)=>outcomes.push([id,o])});
 return {c,spoken,listens,outcomes,get view(){return view;},async endSpeech(){endLine?.();endLine=null;await settle();}};
}

// ---- Typing inside the one session ----
await test('switching to typing during Jeremiah’s line does not cut or repeat the line, then waits for typed text',async()=>{
 const h=harness();h.c.start();await settle();
 assert.deepEqual(h.spoken,[promptLine(item)]);
 h.c.useTyping();await settle();
 assert.equal(h.c.state.phase,'speaking','the line keeps playing');
 assert.equal(h.c.submitTyped(item.kjvText),false,'Check is not accepted while Jeremiah speaks');
 await h.endSpeech();
 assert.equal(h.c.state.phase,'listening');
 assert.equal(h.listens.length,0,'no microphone or recognition while typing');
 assert.deepEqual(h.spoken,[promptLine(item)],'the prompt was not replayed');
 assert.equal(h.c.submitTyped(item.kjvText),true);await settle();
 assert.equal(h.outcomes[0][1].result,'exact');
 assert.equal(h.c.state.lastCheck.source,'typed');
});

await test('switching to typing mid-listen cancels the capture; its late result is never graded or advanced',async()=>{
 const h=harness();h.c.start();await settle();await h.endSpeech();
 assert.equal(h.listens.length,1);
 h.c.useTyping();await settle();
 assert.equal(h.listens[0].aborted,true,'recording/recognition cancelled');
 h.listens[0].resolve({transcript:item.kjvText});await settle();
 assert.equal(h.outcomes.length,0,'stale voice result discarded');
 assert.equal(h.c.state.phase,'listening');assert.equal(h.c.state.index,0);assert.equal(h.c.state.lastCheck,null);
 assert.equal(h.c.inputMode,'typing');
});

await test('several typed turns stay in typing: wrong answer, hint, then exact; no automatic switch back to voice',async()=>{
 const h=harness({items:[item,second]});h.c.start();await settle();h.c.useTyping();await h.endSpeech();
 assert.equal(h.c.submitTyped('completely different words'),true);await settle();
 assert.equal(h.c.state.hintLevel,1);
 while(h.c.state.phase==='speaking')await h.endSpeech();
 assert.equal(h.c.state.phase,'listening');assert.equal(h.c.inputMode,'typing');
 h.c.submitTyped(item.kjvText);await settle();
 assert.equal(h.outcomes[0][1].result,'exact');assert.equal(h.outcomes[0][1].hints,1);
 while(h.c.state.phase==='speaking')await h.endSpeech();
 assert.equal(h.c.state.index,1);assert.equal(h.c.inputMode,'typing','next verse still typed');
 assert.equal(h.listens.length,0);
 h.c.submitTyped(second.kjvText);await settle();
 assert.equal(h.outcomes[1][1].result,'exact');
});

await test('empty typed answer is treated like silence, not graded as a mistake',async()=>{
 const h=harness();h.c.start();await settle();h.c.useTyping();await h.endSpeech();
 h.c.submitTyped('   ');await settle();
 assert.equal(h.c.state.silentTurns,1);assert.equal(h.c.state.hintLevel,0);assert.equal(h.outcomes.length,0);
});

await test('back to voice mid-turn: listening starts inside the tap and the answer is graded',async()=>{
 const h=harness();h.c.start();await settle();h.c.useTyping();await h.endSpeech();
 assert.equal(h.listens.length,0);
 h.c.useVoice();
 assert.equal(h.listens.length,1,'listen() called synchronously in the tap');
 h.listens[0].resolve({transcript:item.kjvText});await settle();
 assert.equal(h.outcomes[0][1].result,'exact');assert.equal(h.c.state.lastCheck.source,'voice');
});

await test('back to voice during Jeremiah’s line: he finishes, then listens; same passage and progress',async()=>{
 const h=harness();h.c.start();await settle();h.c.useTyping();h.c.useVoice();
 assert.equal(h.listens.length,0);
 await h.endSpeech();
 assert.equal(h.listens.length,1);assert.equal(h.c.state.index,0);
});

await test('microphone failure falls back to the same typed field; voice can be chosen again',async()=>{
 const h=harness();h.c.start();await settle();await h.endSpeech();
 h.listens[0].resolve({error:'audio-capture'});await settle();
 assert.equal(h.c.inputMode,'typing');assert.equal(h.view.voiceError,'audio-capture');
 h.c.useVoice();assert.equal(h.view.voiceError,null);assert.equal(h.listens.length,2);
});

await test('pause then stop while typing: nothing is graded later',async()=>{
 const h=harness();h.c.start();await settle();await h.endSpeech();
 h.c.pause();assert.equal(h.listens[0].aborted,true);
 h.listens[0].resolve({transcript:item.kjvText});await settle();
 assert.equal(h.outcomes.length,0);
 h.c.useTyping();await settle(); // choosing to type is choosing to go on
 assert.equal(h.c.state.phase,'speaking');
 h.c.stop();assert.equal(h.c.submitTyped(item.kjvText),false);assert.equal(h.outcomes.length,0);
});

// ---- Read before you try ----
await test('reading mid-listen cancels capture, drops its late result, grades nothing and keeps the item',async()=>{
 const h=harness();h.c.start();await settle();await h.endSpeech();
 assert.equal(h.c.study(),true);
 assert.equal(h.c.state.phase,'studying');assert.equal(h.listens[0].aborted,true);
 h.listens[0].resolve({transcript:'wrong words entirely'});await settle();
 assert.equal(h.outcomes.length,0);assert.equal(h.c.state.hintLevel,0);assert.equal(h.c.state.index,0);
 assert.equal(h.c.submitTyped(item.kjvText),false,'no answer is taken while the verse is shown');
});

await test('reading during Jeremiah’s line stops it; hiding the text gives the same reference again, then listens',async()=>{
 const h=harness();h.c.start();await settle();
 h.c.study();await settle();
 assert.equal(h.c.state.phase,'studying');assert.equal(h.listens.length,0);
 assert.equal(h.c.recall(),true);await settle();
 assert.deepEqual(h.spoken,[promptLine(item),promptLine(item)]);
 await h.endSpeech();assert.equal(h.listens.length,1);
});

await test('exact recall after reading is aided: recorded as studied and the review box does not move up',async()=>{
 const h=harness();h.c.start();await settle();await h.endSpeech();
 h.c.study();h.c.recall();await settle();await h.endSpeech();
 h.listens[1].resolve({transcript:item.kjvText});await settle();
 const [id,o]=h.outcomes[0];
 assert.deepEqual(o,{result:'exact',hints:0,studied:true});
 assert.equal(applyOutcome(emptyProgress(),id,o).items[id].box,0,'not unaided');
 assert.equal(applyOutcome(emptyProgress(),id,{result:'exact',hints:0}).items[id].box,1,'unaided still moves up');
});

await test('reading is never a failed attempt: hint level, silence count and lapse box are untouched',()=>{
 let s=reduceSession(createSession([item],{welcome:false}),{type:'START'});
 s=reduceSession(s,{type:'SPOKEN'});
 s=reduceSession(s,{type:'NO_SPEECH'});
 assert.equal(s.silentTurns,1);
 s=reduceSession(s,{type:'STUDY'});
 assert.equal(s.phase,'studying');assert.equal(s.silentTurns,0);assert.equal(s.hintLevel,0);assert.deepEqual(s.outcomes,{});
 const progress=applyOutcome(applyOutcome(emptyProgress(),item.id,{result:'exact',hints:0}),item.id,{result:'exact',hints:0,studied:true});
 assert.equal(progress.items[item.id].box,1,'studied recall holds the box, never drops it');
 // The next item starts unstudied.
 s=reduceSession(reduceSession(createSession([item,second],{welcome:false}),{type:'START'}),{type:'STUDY'});
 s=reduceSession(reduceSession(s,{type:'RECALL'}),{type:'SPOKEN'});
 s=reduceSession(s,{type:'HEARD',transcript:item.kjvText,source:'typed'});
 assert.equal(s.studied,false);assert.equal(s.outcomes[item.id].studied,true);
});

await test('reading works with typing, and with pause, skip and stop',async()=>{
 const h=harness({items:[item,second]});h.c.start();await settle();h.c.useTyping();await h.endSpeech();
 h.c.study();h.c.recall();await settle();await h.endSpeech();
 assert.equal(h.c.inputMode,'typing');assert.equal(h.listens.length,0,'still no microphone');
 h.c.submitTyped(item.kjvText);await settle();
 assert.equal(h.outcomes[0][1].studied,true);
 while(h.c.state.phase==='speaking')await h.endSpeech();
 h.c.study();h.c.pause();assert.equal(h.c.state.phase,'paused');
 h.c.study();h.c.skip();await settle();
 assert.equal(h.outcomes[1][1].result,'skipped');
 const g=harness();g.c.start();await settle();g.c.study();g.c.stop();
 assert.equal(g.c.recall(),false);assert.equal(g.c.state.phase,'stopped');
});

await test('persistent mic: a transcription that returns after cancel is dropped',async()=>{
 const ac=new AbortController();let release;
 const listen=createCaptureListener({capture:{open:async()=>({ok:true}),recordTurn:async()=>({blob:{size:2000},ms:1200,mime:'audio/mp4'})},
  transcriber:{transcribe:()=>new Promise(r=>{release=r;})}});
 const pending=listen({signal:ac.signal});
 await settle();await settle();
 ac.abort();release({text:item.kjvText});
 assert.deepEqual(await pending,{noSpeech:true,cancelled:true});
});

// ---- One way in ----
await test('one Practice action per entry: no separate typing entry points on home, topics, picker or completion',()=>{
 const src=f=>fs.readFileSync(new URL('../src/features/practice/'+f,import.meta.url),'utf8');
 const page=src('PracticeWithJeremiah.jsx'),topics=src('StandardTopics.jsx'),picker=src('PassagePicker.jsx');
 for(const s of [page,topics,picker]){
  assert.doesNotMatch(s,/by typing/i);
  assert.doesNotMatch(s,/forceTyping/);
 }
 assert.match(topics,/onStart\(shown\.item\)/);
 assert.match(picker,/onStart\(built\.item,\{book,chapter,range\}\)/);
 // The toggle lives once, in the session's answer area, not in the dock.
 const dock=page.slice(page.indexOf('className="pwj-dock"'),page.indexOf('</nav>'));
 assert.doesNotMatch(dock,/useTyping|useVoice|keys/);
 assert.equal((page.match(/Type instead<\/button>/g)||[]).length,1);
 // The study panel reuses the item's verified KJV text and only an existing recorded clip.
 assert.match(page,/\{item\.kjvText\}<\/blockquote>/);
 assert.match(page,/textOnly:\(\)=>true/);
});

await test('starting a new session never lets the old session release the microphone it just opened',()=>{
 const page=fs.readFileSync(new URL('../src/features/practice/PracticeWithJeremiah.jsx',import.meta.url),'utf8');
 // Found in the browser run: after a finished session, "Practice again" or another
 // entry opened the mic, then the old session's STOP update released it, so the
 // new session fell back to tap-to-answer.
 assert.match(page,/const previous=controllerRef\.current;controllerRef\.current=null;previous\?\.stop\(\);/);
 assert.match(page,/onChange:v=>\{if\(controllerRef\.current!==controller\)return;/);
});

console.log(`\n${passed} practice input tests passed (offline, mocked voice, no paid calls).`);
