// Practice with Jeremiah: one practice session, two ways to answer.
// Typing is a toggle inside the session, never a separate entry point.
// Offline only: mocked voice, no network, no paid calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createPracticeController} from '../src/core/practice/practiceController.js';
import {OG1_PRACTICE_ITEMS} from '../src/core/practice/og1Practice.js';
import {FIXED_LINES,promptLine} from '../src/core/practice/practiceLines.js';
import {createCaptureListener} from '../src/features/practice/persistentVoice.js';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};
const settle=()=>new Promise(r=>setTimeout(r,0));
const flush=async(n=6)=>{for(let i=0;i<n;i++)await settle();};
const full=OG1_PRACTICE_ITEMS.filter(i=>!i.excerpt);
const [a,b]=full;
const deferred=()=>{let resolve;const p=new Promise(r=>{resolve=r;});return {p,resolve};};

// A listen() whose answers the test hands out one at a time.
function scriptedListen(){
 const calls=[];
 const listen=({signal})=>{const d=deferred();calls.push({signal,...d});signal?.addEventListener('abort',()=>d.resolve({noSpeech:true,cancelled:true}),{once:true});return d.p;};
 return {calls,listen};
}

await test('switching to typing mid-listen cancels the microphone, without submitting or advancing',async()=>{
 const {calls,listen}=scriptedListen();
 const c=createPracticeController({items:[a,b],welcome:false,speak:async()=>'ended',listen});
 c.start();await flush();
 assert.equal(calls.length,1);assert.equal(c.state.turn.kind,'listen');
 const before=c.state;
 c.useTyping();await flush();
 assert.equal(calls[0].signal.aborted,true,'the open listen is cancelled');
 assert.equal(c.inputMode,'typing');
 assert.equal(c.state,before,'no answer recorded, no turn advanced');
 assert.equal(c.state.index,0);assert.deepEqual(c.state.outcomes,{});
 assert.equal(calls.length,1,'no new listen while typing');
});

await test('a stale voice result arriving after the switch to typing is ignored',async()=>{
 // A listener that ignores abort (like a transcription still in flight).
 const pending=[];
 const c=createPracticeController({items:[a],welcome:false,speak:async()=>'ended',listen:()=>{const d=deferred();pending.push(d);return d.p;}});
 c.start();await flush();
 c.useTyping();
 pending[0].resolve({transcript:a.kjvText});await flush();
 assert.deepEqual(c.state.outcomes,{},'the late transcript is not graded');
 assert.equal(c.state.turn.kind,'listen');assert.equal(c.inputMode,'typing');
});

await test('persistent path: switching away while the answer is being transcribed drops that result',async()=>{
 const t=deferred();const stages=[];
 const capture={open:async()=>({ok:true}),recordTurn:async()=>({blob:{size:10},mime:'audio/mp4',ms:900,end:'silence',speechMs:800})};
 const listen=createCaptureListener({capture,transcriber:{transcribe:()=>t.p},onStage:s=>stages.push(s)});
 const c=createPracticeController({items:[a],welcome:false,speak:async()=>'ended',listen});
 c.start();await flush();
 assert.equal(stages[0],'thinking');
 c.useTyping();
 t.resolve({text:a.kjvText});await flush();
 assert.deepEqual(c.state.outcomes,{});assert.equal(c.inputMode,'typing');
});

await test('typed answers are graded strictly, across several turns, and typing stays on for the next verse',async()=>{
 const spoken=[];let listens=0;
 const c=createPracticeController({items:[a,b],welcome:false,speak:async l=>{spoken.push(l);return 'ended';},listen:async()=>{listens++;return {noSpeech:true};}});
 c.useTyping();c.start();await flush();
 assert.equal(listens,0,'the microphone is never used while typing');
 assert.equal(c.state.turn.kind,'listen');
 assert.equal(c.submitTyped('not the verse at all'),true);await flush();
 assert.equal(c.state.index,0);assert.equal(c.state.lastCheck.source,'typed');assert.equal(c.state.hintLevel,1);
 assert.equal(c.state.turn.kind,'listen');assert.equal(c.inputMode,'typing','no switch back to voice on the next turn');
 c.submitTyped(a.kjvText);await flush();
 assert.equal(c.state.outcomes[a.id].result,'exact');assert.equal(c.state.index,1);
 assert.equal(c.inputMode,'typing');assert.equal(listens,0);
 c.submitTyped(b.kjvText);await flush();
 assert.equal(c.state.phase,'done');assert.equal(listens,0);
 assert.ok(spoken.includes(FIXED_LINES.exact)&&spoken.includes(FIXED_LINES.done),'Jeremiah still speaks his lines while you type');
});

await test('switching while Jeremiah is speaking does not restart his lines; the answer is then taken by typing',async()=>{
 const spoken=[];const gate=deferred();let listens=0;
 const c=createPracticeController({items:[a],welcome:true,speak:async l=>{spoken.push(l);if(spoken.length===1)await gate.p;return 'ended';},listen:async()=>{listens++;return {noSpeech:true};}});
 c.start();await flush();
 assert.equal(c.state.turn.kind,'speak');
 c.useTyping();gate.resolve();await flush();
 assert.deepEqual(spoken,[FIXED_LINES.welcome,promptLine(a)],'each line once, none replayed');
 assert.equal(c.state.turn.kind,'listen');assert.equal(listens,0);
});

await test('switching back to voice listens in the same tap and keeps the same passage and progress',async()=>{
 const {calls,listen}=scriptedListen();
 const c=createPracticeController({items:[a,b],welcome:false,speak:async()=>'ended',listen});
 c.useTyping();c.start();await flush();
 c.submitTyped('wrong words');await flush();
 const hint=c.state.hintLevel;
 assert.equal(calls.length,0);
 c.useVoice();
 assert.equal(calls.length,1,'listen starts synchronously inside the tap');
 assert.equal(c.state.index,0);assert.equal(c.state.hintLevel,hint);
 assert.equal(c.submitTyped(a.kjvText),false,'typed text is refused once voice is chosen');
 calls[0].resolve({transcript:a.kjvText});await flush();
 assert.equal(c.state.outcomes[a.id].result,'exact');
 assert.equal(c.inputMode,'voice');assert.equal(calls.length,2,'voice continues on the next verse');
});

await test('switching to voice while Jeremiah speaks: he finishes, then the microphone opens once',async()=>{
 const gate=deferred();const {calls,listen}=scriptedListen();let n=0;
 const c=createPracticeController({items:[a],welcome:false,speak:async()=>{if(++n===1)await gate.p;return 'ended';},listen});
 c.useTyping();c.start();await flush();
 c.useVoice();assert.equal(calls.length,0,'never listens over Jeremiah');
 gate.resolve();await flush();
 assert.equal(calls.length,1);
});

await test('pause and stop while typing: nothing is submitted; resume returns to the typed answer',async()=>{
 let listens=0;
 const c=createPracticeController({items:[a],welcome:false,speak:async()=>'ended',listen:async()=>{listens++;return {noSpeech:true};}});
 c.useTyping();c.start();await flush();
 c.pause();assert.equal(c.state.phase,'paused');
 assert.equal(c.submitTyped(a.kjvText),false,'no submit while paused');
 c.resume();await flush();
 assert.equal(c.state.turn.kind,'listen');assert.equal(c.inputMode,'typing');assert.equal(listens,0);
 c.stop();assert.equal(c.submitTyped(a.kjvText),false);assert.equal(c.state.phase,'stopped');assert.deepEqual(c.state.outcomes,{});
});

await test('a microphone failure falls back to the same typing field, and "Try voice again" returns to voice',async()=>{
 const answers=[{error:'audio-capture'},{transcript:a.kjvText}];let listens=0;
 const c=createPracticeController({items:[a],welcome:false,speak:async()=>'ended',listen:async()=>{listens++;return answers.shift();}});
 c.start();await flush();
 assert.equal(c.inputMode,'typing');
 c.useVoice();await flush();
 assert.equal(listens,2);assert.equal(c.state.outcomes[a.id].result,'exact');
});

// ---- The screens: one way in, one toggle inside. ----
const src=f=>fs.readFileSync(new URL(`../src/features/practice/${f}`,import.meta.url),'utf8');
const page=src('PracticeWithJeremiah.jsx'),topics=src('StandardTopics.jsx'),picker=src('PassagePicker.jsx');

await test('no separate typing entry points on home, Today’s Verse, lesson, topics, custom passage or completion',()=>{
 for(const [name,text] of [['page',page],['topics',topics],['picker',picker]]){
  assert.doesNotMatch(text,/by typing|Type instead<\/button>.*home|forceTyping/i,name);
  assert.doesNotMatch(text,/start\(true/,name);
 }
 assert.doesNotMatch(page,/>By typing</);
 // Every entry starts the same session with voice.
 assert.match(page,/start\(today\)/);assert.match(page,/start\(null\)/);assert.match(page,/start\(passage\)/);assert.match(page,/start\(chosen\)/);
 assert.match(topics,/onStart\(shown\.item\)/);assert.match(picker,/onStart\(built\.item,\{book,chapter,range\}\)/);
});

await test('exactly one answer-mode toggle, in the session’s voice area (not the dock)',()=>{
 const session=page.slice(page.indexOf('if(active&&item){'),page.indexOf('return <Shell>\n  {phase===\'done\''));
 assert.equal((session.match(/<InputToggle /g)||[]).length,1);
 const dock=session.slice(session.indexOf('<nav className="pwj-dock"'),session.indexOf('</nav>'));
 assert.doesNotMatch(dock,/useTyping|useVoice|keys/,'the dock no longer switches input');
 assert.ok(session.indexOf('<InputToggle ')<session.indexOf('<nav className="pwj-dock"'));
 // Typing releases the microphone; voice re-opens it inside the tap.
 assert.match(page,/const toTyping=[\s\S]*?releaseMic\(\)[\s\S]*?focus\(\)/);
 assert.match(page,/const toVoice=[\s\S]*?openMic\(\)[\s\S]*?useVoice\(\)/);
 assert.match(page,/if\(typingNow\)releaseMic\(\)/);
 // Accessible: labelled field and toggle, at least 44px tall.
 assert.match(page,/<label htmlFor="pwj-typed">/);assert.match(page,/aria-label="Type your answer instead"/);
 assert.match(src('PracticeWithJeremiah.css'),/\.pwj-input-toggle\{[^}]*min-height:44px/);
});

console.log(`\n${passed} practice input tests passed (offline, mocked voice, no paid calls).`);
