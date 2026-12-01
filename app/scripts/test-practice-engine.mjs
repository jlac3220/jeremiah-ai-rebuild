// Practice with Jeremiah (prototype): offline tests. No network, no paid
// calls. Speech recognition, Ash audio and storage are all mocked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import OG_1_LESSON from '../src/core/classroom/content/OG_1_LESSON.js';
import {phrasesOf,spokenReference,practiceItemsFromLesson} from '../src/core/practice/practiceSource.js';
import {FIXED_LINES,allPracticeLines,promptLine} from '../src/core/practice/practiceLines.js';
import {checkRecall} from '../src/core/practice/speechAmbiguity.js';
import {createSession,reduceSession,MAX_HINT_LEVEL} from '../src/core/practice/recallSession.js';
import {applyOutcome,emptyProgress,selectRound,loadProgress,saveProgress,STORAGE_KEY} from '../src/core/practice/spacedRepetition.js';
import {createPracticeController} from '../src/core/practice/practiceController.js';
import {OG1_PRACTICE_ITEMS,OG1_PRACTICE_LINES} from '../src/core/practice/og1Practice.js';
import {createUtteranceListener,createAshSpeaker,primeAudio,holdPracticeAudioSession,listenTimeoutFor,practiceFlags,READY_TIMEOUT_MS,RESULT_READY_MS} from '../src/features/practice/practiceVoice.js';
import {isPracticeRoute} from '../src/features/practice/practiceRoute.js';
import {isAllowedNarrationText} from '../server/narrationHandler.mjs';
import {clipUrlsFromManifest,loadPracticeClipUrls,PRACTICE_MANIFEST_SCHEMA} from '../src/core/practice/practiceClips.js';
import {run as runClipGenerator,clipKey,verify as verifyClips,EXPECTED_LINE_COUNT} from './generate-practice-clips.mjs';
import os from 'node:os';
import {practiceMood,MOOD_LABEL} from '../src/core/practice/practiceMood.js';
import path from 'node:path';
import {PASSAGE_LIMITS,PassageError,loadPassage,parsePassageReference,passageItem,findBook} from '../src/core/practice/passagePractice.js';
import {PRACTICE_STUDIES,TODAYS_VERSE_POOL,todaysVerse,lessonItemFor,topicsFromStudy} from '../src/core/practice/standardsPractice.js';
import ogStandards from '../src/data/curriculum/og.json' with {type:'json'};
import nbStandards from '../src/data/curriculum/nb.json' with {type:'json'};

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};

// ---- Content: canonical KJV only, derived not authored ----
await test('items come verbatim from the OG.1 canonical KJV passages',()=>{
 const kjv=new Map(OG_1_LESSON.brain.requiredScripture.map(v=>[v.reference,v.text]));
 assert.ok(OG1_PRACTICE_ITEMS.length>=10);
 for(const item of OG1_PRACTICE_ITEMS){
  assert.equal(item.kjvText,kjv.get(item.reference),item.reference);
  assert.equal(item.phrases.join(' '),item.kjvText.replace(/\s+/g,' ').trim(),'phrases rebuild the exact verse: '+item.reference);
 }
 assert.equal(OG1_PRACTICE_ITEMS[0].reference,'Deuteronomy 6:4');
 assert.equal(OG1_PRACTICE_ITEMS[0].id,'OG.1.LESSON.18:Deuteronomy 6:4','stable ids from the lesson standardId');
 assert.equal(OG1_PRACTICE_ITEMS[0].excerpt,false);
 assert.equal(OG1_PRACTICE_ITEMS.find(i=>i.reference==='Isaiah 43:10').excerpt,true);
});
await test('no hardcoded lesson: any lesson with KJV requiredScripture is a source',()=>{
 const lesson={id:'X.1',brain:{requiredScripture:[{reference:'John 11:35',text:'Jesus wept.',note:'KJV.'},{reference:'Note 1:1',text:'Not scripture',note:'Commentary'}]}};
 const items=practiceItemsFromLesson(lesson);
 assert.deepEqual(items.map(i=>i.id),['X.1:John 11:35']);
 assert.equal(spokenReference('1 Corinthians 8:4-6'),'First Corinthians chapter eight, verses four to six');
 assert.equal(spokenReference('Mark 12:29'),'Mark chapter twelve, verse twenty nine');
 assert.deepEqual(phrasesOf('Hear, O Israel: The LORD our God is one LORD.'),['Hear,','O Israel:','The LORD our God is one LORD.']);
});

// ---- Spoken lines: finite, allow-listed only when approved ----
await test('every spoken line is in the finite list; server allows them only behind the env flag',()=>{
 assert.ok(OG1_PRACTICE_LINES.length<200,'finite, reviewable clip list');
 for(const line of OG1_PRACTICE_LINES){
  assert.ok(line.length<=1200);
  if(!isAllowedNarrationText(line,{}))assert.equal(isAllowedNarrationText(line,{JEREMIAH_PRACTICE_NARRATION:'true'}),true,line);
 }
 assert.equal(isAllowedNarrationText(FIXED_LINES.exact,{}),false,'practice lines are off by default (no new paid clips)');
 assert.equal(isAllowedNarrationText('Say anything I type.',{JEREMIAH_PRACTICE_NARRATION:'true'}),false,'still not arbitrary TTS');
});

// ---- Exact recall with speech ambiguity ----
const shema=OG1_PRACTICE_ITEMS[0];
const eph=OG1_PRACTICE_ITEMS.find(i=>i.reference==='Ephesians 4:5-6');
const james=OG1_PRACTICE_ITEMS.find(i=>i.reference==='James 2:19');
await test('exact recall: punctuation/case ignored, dictation spellings folded',()=>{
 assert.equal(checkRecall(shema,'hear o israel the lord our god is one lord').status,'exact');
 assert.equal(checkRecall(shema,'Here, oh Israel, the Lord our God is 1 Lord').status,'exact');
 assert.equal(checkRecall(shema,'hear o is real the lord our god is one lord').status,'exact','recognizer split of Israel');
 assert.equal(checkRecall(shema,'hear o is real the lord our god is one lord',{source:'typed'}).status,'different','typed text is never repaired');
});
await test('recognizer sound-alikes are uncertain, never wrong, and never exact',()=>{
 const r=checkRecall(james,'Thou believest that there is one God; you doest well: the devils also believe, and tremble.');
 assert.equal(r.status,'ambiguous');
 const typed=checkRecall(james,'Thou believest that there is one God; you doest well: the devils also believe, and tremble.',{source:'typed'});
 assert.notEqual(typed.status,'ambiguous','typed answers are strict');
 assert.equal(checkRecall(shema,'hear o israel the lord our god is the only lord').status,'different','real wording change stays wrong');
 assert.equal(checkRecall(shema,'hear o israel the lord our god is one god').status,'close','one changed word that is not a sound-alike');
 assert.equal(checkRecall(shema,'hear o israel the lord our god is one lord',{confidence:0.1}).status,'exact','low confidence never downgrades an exact match');
 assert.equal(checkRecall(shema,'hear o israel the lord our god is won guard',{confidence:0.2}).status,'ambiguous');
});
await test('missed phrase locates the hint',()=>{
 assert.equal(checkRecall(shema,'hear o israel the lord our god').missedPhrase,2);
 assert.equal(checkRecall(eph,'one lord one faith').missedPhrase,2);
});

// ---- State machine ----
const run=(s,...events)=>events.reduce(reduceSession,s);
await test('speaks before listening; exact moves on; finishes with done',()=>{
 let s=reduceSession(createSession([shema]),{type:'START'});
 assert.equal(s.turn.kind,'speak');assert.equal(s.turn.then,'listen');
 assert.deepEqual(s.turn.lines,[FIXED_LINES.welcome,promptLine(shema)]);
 assert.equal(reduceSession(s,{type:'HEARD',transcript:'x'}),s,'mic events ignored while Jeremiah speaks');
 s=run(s,{type:'SPOKEN'});assert.equal(s.turn.kind,'listen');
 s=run(s,{type:'HEARD',transcript:'Hear O Israel the LORD our God is one LORD'});
 assert.equal(s.outcomes[shema.id].result,'exact');
 assert.deepEqual(s.turn.lines,[FIXED_LINES.exact,FIXED_LINES.done]);
 assert.equal(run(s,{type:'SPOKEN'}).phase,'done');
});
await test('graduated hints: first phrase, through missed phrase, whole verse, then move on',()=>{
 let s=run(createSession([eph],{welcome:false}),{type:'START'},{type:'SPOKEN'});
 s=run(s,{type:'HEARD',transcript:'one lord one faith'});
 assert.equal(s.hintLevel,1);assert.deepEqual(s.turn.lines,[FIXED_LINES.notYet,'It begins: One Lord,']);
 s=run(s,{type:'SPOKEN'},{type:'HEARD',transcript:'one lord one faith'});
 assert.equal(s.turn.lines[1],'Listen: One Lord, one faith, one baptism,');
 s=run(s,{type:'SPOKEN'},{type:'HEARD',transcript:'one lord'});
 assert.equal(s.hintLevel,MAX_HINT_LEVEL);assert.deepEqual(s.turn.lines.slice(1),['Here is the whole verse. '+eph.kjvText,FIXED_LINES.yourTurn]);
 s=run(s,{type:'SPOKEN'},{type:'HEARD',transcript:'one lord'});
 assert.equal(s.outcomes[eph.id].result,'learning');assert.equal(s.outcomes[eph.id].hints,3);
});
await test('ambiguity: ask once, then record "unclear" (not a mistake)',()=>{
 const said='Thou believest that there is one God; you doest well: the devils also believe, and tremble.';
 let s=run(createSession([james],{welcome:false}),{type:'START'},{type:'SPOKEN'},{type:'HEARD',transcript:said});
 assert.deepEqual(s.turn.lines,[FIXED_LINES.clarify]);assert.equal(s.hintLevel,0);
 s=run(s,{type:'SPOKEN'},{type:'HEARD',transcript:said});
 assert.equal(s.outcomes[james.id].result,'unclear');
});
await test('silence: one reminder, then auto-pause (mic never loops)',()=>{
 let s=run(createSession([shema],{welcome:false}),{type:'START'},{type:'SPOKEN'},{type:'NO_SPEECH'});
 assert.deepEqual(s.turn.lines,[FIXED_LINES.noSpeech]);
 s=run(s,{type:'SPOKEN'},{type:'NO_SPEECH'});
 assert.equal(s.turn.then,'pause');s=run(s,{type:'SPOKEN'});
 assert.equal(s.phase,'paused');assert.equal(s.turn.kind,'idle');
 s=run(s,{type:'RESUME'});assert.deepEqual(s.turn.lines,[promptLine(shema)]);
});
await test('stop, pause, skip, mute',()=>{
 let s=run(createSession([shema,eph],{welcome:false}),{type:'START'},{type:'SPOKEN'},{type:'PAUSE'});
 assert.equal(s.turn.kind,'idle');
 s=run(s,{type:'RESUME'},{type:'SKIP'});
 assert.equal(s.outcomes[shema.id].result,'skipped');assert.equal(s.index,1);
 s=run(s,{type:'MUTE'});assert.equal(s.muted,true);
 s=run(s,{type:'STOP'});assert.equal(s.phase,'stopped');assert.equal(s.turn.kind,'idle');
 assert.equal(run(s,{type:'RESUME'}).phase,'stopped');
});
await test('every line the engine can emit is in the finite list',()=>{
 const lines=new Set(allPracticeLines(OG1_PRACTICE_ITEMS));
 const said=['','one','hear o israel','the lord our god is one lord','hear o israel the lord our god is won guard'];
 for(const item of OG1_PRACTICE_ITEMS)for(const t of said){
  let s=run(createSession([item]),{type:'START'});
  for(let k=0;k<8&&s.turn.kind!=='idle';k++){
   if(s.turn.kind==='speak'){for(const l of s.turn.lines)assert.ok(lines.has(l),l);s=run(s,{type:'SPOKEN'});}
   else s=run(s,t?{type:'HEARD',transcript:t}:{type:'NO_SPEECH'});
  }
 }
});

// ---- Spaced repetition and local progress ----
await test('Leitner schedule; unclear never counts as a lapse; nothing but scheduling is stored',()=>{
 const DAY=86400000,t0=Date.UTC(2026,10,30);
 let p=applyOutcome(emptyProgress(),'a',{result:'exact',hints:0},t0);
 assert.equal(p.items.a.box,1);assert.equal(p.items.a.dueAt,t0+DAY);
 p=applyOutcome(p,'a',{result:'exact',hints:2},t0+DAY);assert.equal(p.items.a.box,1,'hinted recall does not advance');
 p=applyOutcome(p,'a',{result:'unclear',hints:0},t0+DAY);assert.equal(p.items.a.box,1);
 p=applyOutcome(p,'a',{result:'learning',hints:3},t0+DAY);assert.equal(p.items.a.box,0);
 assert.deepEqual(Object.keys(p.items.a).sort(),['attempts','box','dueAt','exactCount','lastPracticedAt']);
 const items=[{id:'a'},{id:'b'},{id:'c'}];
 let q=applyOutcome(emptyProgress(),'c',{result:'exact',hints:0},t0);
 q=applyOutcome(q,'a',{result:'exact',hints:0},t0+3*DAY);
 assert.deepEqual(selectRound(items,q,{now:t0+2*DAY}).map(i=>i.id),['c','b'],'due first, then new; not-due skipped');
 const mem=new Map();const store={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)};
 saveProgress(store,q);assert.deepEqual(loadProgress(store),q);
 mem.set(STORAGE_KEY,'{broken');assert.deepEqual(loadProgress(store),emptyProgress());
 assert.deepEqual(loadProgress({getItem(){throw new Error('blocked');}}),emptyProgress());
});

// ---- Controller with mocked voice: hands-free alternating loop ----
const tick=()=>new Promise(r=>setTimeout(r,0));
async function settle(){for(let i=0;i<40;i++)await tick();}
await test('hands-free: speak, then listen, alternating with no taps; outcomes reported',async()=>{
 const log=[];const heard=['hear o israel the lord our god','Hear O Israel the LORD our God is one LORD'];
 const outcomes=[];
 const c=createPracticeController({items:[shema],welcome:false,
  speak:async line=>{log.push('speak:'+line);return 'ended';},
  listen:async()=>{log.push('listen');return {transcript:heard.shift(),confidence:0.9};},
  onOutcome:(id,o)=>outcomes.push([id,o.result])});
 c.start();await settle();
 assert.deepEqual(log,['speak:'+promptLine(shema),'listen','speak:'+FIXED_LINES.notYet,'speak:It begins: Hear,','listen','speak:'+FIXED_LINES.exact,'speak:'+FIXED_LINES.done]);
 assert.deepEqual(outcomes,[[shema.id,'exact']]);assert.equal(c.state.phase,'done');
});
await test('microphone failure falls back to typing; muted shows text without audio',async()=>{
 const spoken=[];let captions=[];
 const c=createPracticeController({items:[shema],welcome:false,
  speak:async l=>{spoken.push(l);return 'ended';},listen:async()=>({error:'audio-capture'}),onChange:v=>{captions=v.captions;}});
 c.start();await settle();
 assert.equal(c.inputMode,'typing');assert.equal(c.state.turn.kind,'listen');
 c.mute();
 assert.equal(c.submitTyped('Hear, O Israel: The LORD our God is one LORD.'),true);await settle();
 assert.equal(c.state.outcomes[shema.id].result,'exact');
 assert.deepEqual(spoken,[promptLine(shema)],'muted lines are not played');
 assert.ok(captions.includes(FIXED_LINES.done),'muted lines are still shown');
});
await test('not-allowed: switches to tap-to-answer; listenNow starts listening synchronously; second refusal types',async()=>{
 const views=[];let calls=0;const results=[{error:'not-allowed'},{transcript:'Hear O Israel the LORD our God is one LORD'}];
 const c=createPracticeController({items:[shema,{...shema,id:'second'}],welcome:false,speak:async()=>'ended',
  listen:()=>{calls++;return Promise.resolve(results.shift()||{error:'not-allowed'});},onChange:v=>views.push(v)});
 c.start();await settle();
 assert.equal(c.inputMode,'tap');assert.equal(views.at(-1).voiceError,'not-allowed');assert.equal(calls,1);
 assert.equal(c.listenNow(),true);assert.equal(calls,2,'listen is called inside the tap, before any await');
 await settle();
 assert.equal(c.state.outcomes[shema.id].result,'exact');assert.equal(views.at(-1).voiceError,null);
 assert.equal(c.inputMode,'tap','stays tap-to-answer for the next verse');assert.equal(calls,2,'does not auto-listen in tap mode');
 c.listenNow();await settle();
 assert.equal(c.inputMode,'typing');assert.equal(views.at(-1).voiceError,'not-allowed');
 c.useVoice();assert.equal(c.inputMode,'voice');assert.equal(calls,4,'Try voice again listens inside the tap');
});
await test('other recognition errors go straight to typing and are shown',async()=>{
 let v;const c=createPracticeController({items:[shema],welcome:false,speak:async()=>'ended',listen:async()=>({error:'service-not-allowed'}),onChange:x=>{v=x;}});
 c.start();await settle();
 assert.equal(c.inputMode,'typing');assert.equal(v.voiceError,'service-not-allowed');assert.equal(c.listenNow(),false);
});
await test('choosing to type while paused resumes in typing mode',async()=>{
 const c=createPracticeController({items:[shema],welcome:false,speak:async()=>'ended',listen:async()=>({noSpeech:true})});
 c.start();await settle();
 assert.equal(c.state.phase,'paused');
 c.useTyping();await settle();
 assert.equal(c.inputMode,'typing');assert.equal(c.state.phase,'listening');
});
await test('stop during listening aborts the mic and nothing else plays',async()=>{
 let aborted=false;const spoken=[];
 const c=createPracticeController({items:[shema],welcome:false,speak:async l=>{spoken.push(l);return 'ended';},
  listen:({signal})=>new Promise(r=>signal.addEventListener('abort',()=>{aborted=true;r({noSpeech:true});}))});
 c.start();await settle();c.stop();await settle();
 assert.equal(aborted,true);assert.equal(c.state.phase,'stopped');assert.equal(spoken.length,1);
});

// ---- Browser adapters with mocks ----
// A scriptable fake SpeechRecognition: each instance runs `script(rec)` on start().
function fakeRecognition(script){
 const made=[];
 class FakeRec{constructor(){made.push(this);this.calls=[];}start(){this.calls.push('start');queueMicrotask(()=>script(this,made.length));}
  stop(){this.calls.push('stop');}abort(){this.calls.push('abort');}}
 return {FakeRec,made};
}
const results=(...rs)=>rs.map(([transcript,isFinal,confidence])=>Object.assign([{transcript,confidence}],{isFinal}));
const fast={readyMs:30,silenceMs:20,flushMs:40};
const wait=ms=>new Promise(r=>setTimeout(r,ms));

await test('listener: Chrome-style final result, on-device flag, errors mapped (desktop unchanged)',async()=>{
 const {FakeRec,made}=fakeRecognition(r=>{r.onstart?.();r.onaudiostart?.();r.onresult({results:results(['hear o israel',true,0.8])});r.onend();});
 assert.deepEqual(await createUtteranceListener({mode:'on-device',Recognition:FakeRec,...fast})(),{transcript:'hear o israel',confidence:0.8});
 assert.equal(made[0].processLocally,true);assert.equal(made[0].continuous,true);assert.equal(made[0].interimResults,true);
 const e=fakeRecognition(r=>{r.onstart?.();r.onerror({error:'not-allowed'});r.onend();});
 assert.deepEqual(await createUtteranceListener({mode:'browser-service',Recognition:e.FakeRec,...fast})(),{error:'not-allowed'});
 assert.equal(e.made[0].processLocally,undefined,'browser-service does not claim on-device');
 const q=fakeRecognition(r=>{r.onstart();r.onaudiostart();r.onerror({error:'no-speech'});r.onend();});
 assert.deepEqual(await createUtteranceListener({mode:'on-device',Recognition:q.FakeRec,...fast})(),{noSpeech:true},'audio arrived but no words: plain no-speech');
 assert.deepEqual(await createUtteranceListener({mode:'typing',Recognition:q.FakeRec})(),{error:'unsupported'});
});
await test('listener: Safari-style non-final-only words followed by onend are kept',async()=>{
 const {FakeRec}=fakeRecognition(r=>{r.onstart();r.onaudiostart();r.onresult({results:results(['Hear O Israel',false])});r.onend();});
 assert.deepEqual(await createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast})(),{transcript:'Hear O Israel'});
});
await test('listener: silence after words ends with stop() (never abort) and late words are used',async()=>{
 const {FakeRec,made}=fakeRecognition(r=>{r.onstart();r.onaudiostart();r.onresult({results:results(['Hear O',false])});
  r.stop=()=>{r.calls.push('stop');setTimeout(()=>{r.onresult?.({results:results(['Hear O Israel',true,0.9])});r.onend?.();},5);};});
 assert.deepEqual(await createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast})(),{transcript:'Hear O Israel',confidence:0.9});
 assert.deepEqual(made[0].calls,['start','stop']);
});
await test('listener: time limit while speaking calls stop() and keeps the words; limit grows with verse length',async()=>{
 const {FakeRec,made}=fakeRecognition(r=>{r.onstart();r.onaudiostart();
  const talk=setInterval(()=>r.onresult?.({results:results(['Hear O Israel the LORD',false])}),5);
  r.stop=()=>{r.calls.push('stop');clearInterval(talk);setTimeout(()=>r.onend?.(),5);};});
 assert.deepEqual(await createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast,silenceMs:1000,timeoutMs:40})(),{transcript:'Hear O Israel the LORD'});
 assert.ok(!made[0].calls.includes('abort'),'pending words are not thrown away');
 assert.equal(listenTimeoutFor(0),8000);assert.equal(listenTimeoutFor(10),14000);assert.equal(listenTimeoutFor(200),30000);
});
await test('listener: onstart with no audio within the readiness window returns not-capturing',async()=>{
 const {FakeRec,made}=fakeRecognition(r=>{r.onstart();r.abort=()=>{r.calls.push('abort');setTimeout(()=>{r.onerror?.({error:'aborted'});r.onend?.();},2);};});
 assert.deepEqual(await createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast})(),{error:'not-capturing'});
 assert.ok(made[0].calls.includes('abort'));
 const silent=fakeRecognition(r=>{r.onstart();r.onerror({error:'no-speech'});r.onend();});
 assert.deepEqual(await createUtteranceListener({mode:'browser-service',Recognition:silent.FakeRec,...fast})(),{error:'not-capturing'},'silent no-speech with no audio events is not "no speech"');
});
await test('listener: waits for the recognizer to end, forces an end if Safari never sends onend',async()=>{
 let ended=false;
 const {FakeRec}=fakeRecognition(r=>{r.onstart();r.onaudiostart();r.onresult({results:results(['Hear',true,0.7])});r.stop=()=>{r.calls.push('stop');setTimeout(()=>{ended=true;r.onend?.();},15);};});
 const p=createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast})();
 assert.deepEqual(await p,{transcript:'Hear',confidence:0.7});assert.equal(ended,true,'resolved only after onend: microphone released before the next clip');
 const never=fakeRecognition(r=>{r.onstart();r.onaudiostart();r.onresult({results:results(['Hear',true,0.7])});});
 const t0=Date.now();
 assert.deepEqual(await createUtteranceListener({mode:'browser-service',Recognition:never.FakeRec,...fast})(),{transcript:'Hear',confidence:0.7});
 assert.ok(Date.now()-t0<500);assert.ok(never.made[0].calls.includes('abort'),'forced end releases the recognizer');
});
await test('listener: events from an earlier recognizer cannot change a later turn',async()=>{
 const {FakeRec,made}=fakeRecognition((r,n)=>{r.onstart();r.onaudiostart();r.onresult({results:results([n===1?'first answer':'second answer',true,0.9])});r.onend();});
 const listen=createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast});
 assert.equal((await listen()).transcript,'first answer');
 const second=listen();
 made[0].onresult?.({results:results(['stale words',true,1])});made[0].onend?.();
 assert.equal(made[0].onresult,null,'handlers of a finished recognizer are detached');
 assert.equal((await second).transcript,'second answer');
});
await test('listener: pause/stop cancels at once with abort(); diagnostics never contain words',async()=>{
 const diag=[];
 const {FakeRec,made}=fakeRecognition(r=>{r.onstart();r.onaudiostart();r.onresult({results:results(['Hear O Israel secret words',false])});});
 const ac=new AbortController();
 const p=createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast,silenceMs:5000,onDiag:x=>diag.push(x)})({signal:ac.signal});
 await wait(5);ac.abort();
 assert.deepEqual(await p,{noSpeech:true,cancelled:true});assert.ok(made[0].calls.includes('abort'));
 assert.ok(diag.some(l=>/start/.test(l))&&diag.some(l=>/results n=1 final=0/.test(l))&&diag.some(l=>/cancelled/.test(l)));
 assert.ok(diag.every(l=>!/israel|secret|hear/i.test(l)),'no transcript in diagnostics');
 assert.ok(diag.every(l=>/^#1 .* \+\d+ms$/.test(l)));
});
await test('controller + listener: several consecutive clip/listen cycles keep listening hands-free',async()=>{
 const said=['Hear O Israel the LORD our God is one LORD','Hear O Israel the LORD our God is one LORD','Hear O Israel the LORD our God is one LORD'];
 const {FakeRec,made}=fakeRecognition((r,n)=>{r.onstart();r.onaudiostart();r.onresult({results:results([said[n-1],false])});r.onend();});
 const order=[];let liveRecognizers=0;
 const listen=createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast});
 const items=[shema,{...shema,id:'b'},{...shema,id:'c'}];
 const c=createPracticeController({items,welcome:false,listenGapMs:5,
  speak:async l=>{order.push('speak');assert.equal(liveRecognizers,0,'no recognizer is open while a clip plays');return 'ended';},
  listen:async opts=>{order.push('listen:'+opts.expectedWords);liveRecognizers++;try{return await listen(opts);}finally{liveRecognizers--;}}});
 c.start();
 for(let i=0;i<100&&c.state.phase!=='done';i++)await wait(5);
 assert.equal(c.state.phase,'done');assert.equal(c.inputMode,'voice','never fell back to tap or typing');
 assert.equal(made.length,3,'one fresh recognizer per turn');
 assert.deepEqual(order.filter(x=>x.startsWith('listen')),['listen:10','listen:10','listen:10'],'time limit scales with the verse');
 assert.ok(items.every(i=>c.state.outcomes[i.id].result==='exact'));
});
await test('controller: not-capturing after a good first answer switches to tap; Answer starts listening in the tap',async()=>{
 const replies=[{transcript:'Hear O Israel the LORD our God is one LORD'},{error:'not-capturing'},{transcript:'Hear O Israel the LORD our God is one LORD'}];
 let calls=0;const views=[];
 const c=createPracticeController({items:[shema,{...shema,id:'b'}],welcome:false,speak:async()=>'ended',
  listen:()=>{calls++;return Promise.resolve(replies.shift());},onChange:v=>views.push(v)});
 c.start();await settle();
 assert.equal(c.state.outcomes[shema.id].result,'exact');
 assert.equal(c.inputMode,'tap');assert.equal(views.at(-1).voiceError,'not-capturing');assert.equal(c.state.phase,'listening');
 assert.equal(c.listenNow(),true);assert.equal(calls,3,'listen() runs synchronously inside the tap');
 await settle();assert.equal(c.state.outcomes.b.result,'exact');
});
await test('controller: the gap before listening is cancelled by pause; nothing listens afterwards',async()=>{
 let calls=0;
 const c=createPracticeController({items:[shema],welcome:false,listenGapMs:200,speak:async()=>'ended',listen:async()=>{calls++;return {noSpeech:true};}});
 c.start();await settle();c.pause();await wait(250);
 assert.equal(calls,0);assert.equal(c.state.phase,'paused');
});
await test('audio session: held as play-and-record during practice and restored on release; no-op without support',()=>{
 const nav={audioSession:{type:'auto'}};
 const h=holdPracticeAudioSession(nav);
 assert.equal(h.type,'play-and-record');assert.equal(nav.audioSession.type,'play-and-record');
 h.release();h.release();assert.equal(nav.audioSession.type,'auto');
 const none=holdPracticeAudioSession({});assert.equal(none.type,null);none.release();
 const bad=holdPracticeAudioSession({audioSession:{get type(){return 'auto';},set type(v){throw new Error('nope');}}});
 assert.equal(bad.type,null);
});
await test('speaker: releases the clip after playback so the microphone can take over',async()=>{
 const events=[];
 class A{play(){events.push('play:'+this.volume);queueMicrotask(()=>this.onended?.());return Promise.resolve();}pause(){events.push('pause');}removeAttribute(){events.push('unset');}load(){events.push('load');}}
 const speak=createAshSpeaker({player:new A()});
 await speak(FIXED_LINES.exact);await speak(FIXED_LINES.done);
 assert.deepEqual(events,['play:1','pause','unset','load','play:1','pause','unset','load']);
});
await test('American spelling: no "practise" in practice UI or spoken lines',()=>{
 for(const line of OG1_PRACTICE_LINES)assert.ok(!/practis/i.test(line),line);
 for(const f of ['../src/features/practice/PracticeWithJeremiah.jsx','../src/features/practice/practiceVoice.js','../src/core/practice/practiceLines.js','../src/core/practice/recallSession.js'])
  assert.ok(!/practis/i.test(fs.readFileSync(new URL(f,import.meta.url),'utf8')),f);
 assert.equal(FIXED_LINES.welcome,'Let us practice Scripture together. I will say a reference. When I stop, say the verse.');
});
await test('speaker: plays the allow-listed narration URL on the unlocked element; failures are reported',async()=>{
 const made=[];
 class OkAudio{constructor(){made.push(this);}play(){queueMicrotask(()=>this.onended?.());return Promise.resolve();}pause(){}removeAttribute(){this.src=undefined;}}
 const player=primeAudio(OkAudio);
 assert.ok(made[0].src.startsWith('data:audio/wav;base64,UklGR'),'Start tap plays a silent WAV to unlock sound');
 const status=[];const speak=createAshSpeaker({Audio:OkAudio,player,onStatus:x=>status.push(x)});
 let src;made[0].play=function(){src=this.src;queueMicrotask(()=>this.onended?.());return Promise.resolve();};
 assert.equal(await speak(FIXED_LINES.exact),'ended');
 assert.equal(made.length,1,'every clip reuses the element unlocked in the tap');
 assert.equal(src,'/api/jeremiah/narration?text='+encodeURIComponent(FIXED_LINES.exact));
 assert.deepEqual(status,['ok']);
 class Blocked{play(){return Promise.reject(Object.assign(new Error('no gesture'),{name:'NotAllowedError'}));}pause(){}removeAttribute(){}}
 const s2=[];const ac=new AbortController();const p=createAshSpeaker({Audio:Blocked,onStatus:x=>s2.push(x)})('Short.',{signal:ac.signal});
 await tick();ac.abort();assert.equal(await p,'failed');assert.deepEqual(s2,['blocked']);
 class Missing{play(){queueMicrotask(()=>this.onerror());return new Promise(()=>{});}pause(){}removeAttribute(){}}
 const s3=[];const ac3=new AbortController();const p3=createAshSpeaker({Audio:Missing,onStatus:x=>s3.push(x)})('Short.',{signal:ac3.signal});
 await tick();ac3.abort();assert.equal(await p3,'failed');assert.deepEqual(s3,['unavailable'],'server refusal (e.g. clips not set up) is visible');
 assert.equal(primeAudio(undefined),null);
});


// ---- Static pre-generated clips ----
await test('speaker: plays the static clip when the manifest lists the line, else the narration endpoint',async()=>{
 const srcs=[];class Rec{play(){srcs.push(this.src);queueMicrotask(()=>this.onended?.());return Promise.resolve();}pause(){}removeAttribute(){}}
 const clipUrls=new Map([[FIXED_LINES.exact,'/practice-audio/'+'a'.repeat(64)+'.mp3']]);
 const speak=createAshSpeaker({Audio:Rec,clipUrls});
 await speak(FIXED_LINES.exact);await speak(FIXED_LINES.done);
 assert.deepEqual(srcs,['/practice-audio/'+'a'.repeat(64)+'.mp3','/api/jeremiah/narration?text='+encodeURIComponent(FIXED_LINES.done)]);
});
await test('clip manifest: only well-formed, allow-listed entries become URLs; failures give no clips',async()=>{
 const good={text:FIXED_LINES.exact,file:clipKey(FIXED_LINES.exact)+'.mp3'};
 const m={schema:PRACTICE_MANIFEST_SCHEMA,clips:[good,{text:'Say anything I like.',file:'b'.repeat(64)+'.mp3'},{text:FIXED_LINES.done,file:'../../secret.mp3'},null]};
 const urls=clipUrlsFromManifest(m,OG1_PRACTICE_LINES);
 assert.deepEqual([...urls],[[good.text,'/practice-audio/'+good.file]]);
 assert.equal(clipUrlsFromManifest({...m,schema:'other'},OG1_PRACTICE_LINES).size,0);
 const asked=[];const ok=async u=>{asked.push(u);return {ok:true,headers:{get:()=>'application/json'},json:async()=>m};};
 assert.equal((await loadPracticeClipUrls(OG1_PRACTICE_LINES,{fetcher:ok})).size,1);
 assert.deepEqual(asked,['/practice-audio/manifest.json'],'only the static manifest is fetched');
 // SPA rewrite returns index.html (text/html) when no manifest is deployed.
 assert.equal((await loadPracticeClipUrls(OG1_PRACTICE_LINES,{fetcher:async()=>({ok:true,headers:{get:()=>'text/html'},json:async()=>m})})).size,0);
 assert.equal((await loadPracticeClipUrls(OG1_PRACTICE_LINES,{fetcher:async()=>{throw new Error('offline');}})).size,0);
 const clipsSrc=fs.readFileSync(new URL('../src/core/practice/practiceClips.js',import.meta.url),'utf8');
 for(const banned of ['/api/','OPENAI','Authorization'])assert.ok(!clipsSrc.includes(banned));
});

const fakeMp3=text=>{const b=Buffer.alloc(2000,7);b[0]=73;b[1]=68;b[2]=51;b.write(text.slice(0,40),10);return b;};
const okSpeech=calls=>async(url,init)=>{calls.push(JSON.parse(init.body));return {ok:true,status:200,arrayBuffer:async()=>fakeMp3(JSON.parse(init.body).input)};};
const quiet=()=>{};
await test('clip generator: dry run by default, finite list, no network, refuses without key or with unknown flags',async()=>{
 assert.equal(OG1_PRACTICE_LINES.length,EXPECTED_LINE_COUNT);
 const outDir=fs.mkdtempSync(path.join(os.tmpdir(),'pwj-'));
 const calls=[];
 const dry=await runClipGenerator([],{env:{OPENAI_API_KEY:'sk-test'},fetcher:okSpeech(calls),outDir,log:quiet});
 assert.equal(dry.mode,'dry-run');assert.equal(dry.todo,116);assert.equal(calls.length,0,'dry run makes no calls even with a key set');
 assert.ok(dry.estimate.usd<1);
 await assert.rejects(runClipGenerator(['--confirm-paid'],{env:{},fetcher:okSpeech(calls),outDir,log:quiet}),/OPENAI_API_KEY/);
 await assert.rejects(runClipGenerator(['--confirm-paid=yes'],{env:{OPENAI_API_KEY:'k'},fetcher:okSpeech(calls),outDir,log:quiet}),/Unknown option/);
 await assert.rejects(runClipGenerator([],{outDir,lines:[...OG1_PRACTICE_LINES,'Extra line.'],log:quiet}),/Expected 116/);
 assert.equal(calls.length,0);
 assert.deepEqual(fs.readdirSync(outDir),[]);
});
await test('clip generator: paid run makes exactly one request per line, verifies, then skips everything on re-run',async()=>{
 const outDir=fs.mkdtempSync(path.join(os.tmpdir(),'pwj-'));
 const calls=[];
 const r=await runClipGenerator(['--confirm-paid'],{env:{OPENAI_API_KEY:'sk-secret-value'},fetcher:okSpeech(calls),outDir,log:quiet});
 assert.equal(r.ok,true,r.problems?.join('; '));assert.equal(r.made,116);assert.equal(calls.length,116);
 assert.deepEqual(new Set(calls.map(c=>c.input)),new Set(OG1_PRACTICE_LINES),'only allow-listed lines are sent');
 assert.ok(calls.every(c=>c.model==='gpt-4o-mini-tts'&&c.voice==='ash'));
 const manifestText=fs.readFileSync(path.join(outDir,'manifest.json'),'utf8');
 assert.ok(!manifestText.includes('sk-secret-value'),'the key is never written');
 assert.equal(clipUrlsFromManifest(JSON.parse(manifestText),OG1_PRACTICE_LINES).size,116);
 const again=await runClipGenerator(['--confirm-paid'],{env:{OPENAI_API_KEY:'k'},fetcher:okSpeech(calls),outDir,log:quiet});
 assert.equal(again.made,0);assert.equal(calls.length,116,'verified clips are skipped');
 // Tampering is caught, and only the damaged clip is regenerated.
 const victim=clipKey(FIXED_LINES.exact)+'.mp3';
 fs.writeFileSync(path.join(outDir,victim),fakeMp3('tampered'));
 assert.equal((await verifyClips({outDir})).ok,false);
 const fix=await runClipGenerator(['--confirm-paid'],{env:{OPENAI_API_KEY:'k'},fetcher:okSpeech(calls),outDir,log:quiet});
 assert.equal(fix.made,1);assert.equal(fix.ok,true);
});
await test('clip generator: stops on the first error without retrying and keeps verified progress',async()=>{
 const outDir=fs.mkdtempSync(path.join(os.tmpdir(),'pwj-'));
 let n=0;const calls=[];
 const flaky=async(url,init)=>{n++;if(n===4)return {ok:false,status:429,arrayBuffer:async()=>new ArrayBuffer(0)};return okSpeech(calls)(url,init);};
 await assert.rejects(runClipGenerator(['--confirm-paid'],{env:{OPENAI_API_KEY:'k'},fetcher:flaky,outDir,log:quiet}),/HTTP 429/);
 assert.equal(n,4,'no retry after a failed (possibly billed) request');
 const m=JSON.parse(fs.readFileSync(path.join(outDir,'manifest.json'),'utf8'));
 assert.equal(m.count,3);
 const bad=async()=>({ok:true,status:200,arrayBuffer:async()=>new TextEncoder().encode('{"error":"x"}').buffer});
 await assert.rejects(runClipGenerator(['--confirm-paid'],{env:{OPENAI_API_KEY:'k'},fetcher:bad,outDir,log:quiet}),/not a valid MP3/);
 const resume=await runClipGenerator(['--confirm-paid'],{env:{OPENAI_API_KEY:'k'},fetcher:okSpeech([]),outDir,log:quiet});
 assert.equal(resume.made,113);assert.equal(resume.ok,true);
});

// ---- Gating and separation ----
await test('route is off by default and separate from the pilot and assessment',()=>{
 assert.equal(isPracticeRoute('#practice',{}),false);
 assert.equal(isPracticeRoute('#practice',{VITE_PRACTICE_WITH_JEREMIAH:'true'}),true);
 assert.equal(isPracticeRoute('#lesson',{VITE_PRACTICE_WITH_JEREMIAH:'true'}),false);
 const app=fs.readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.ok(app.indexOf('if(pilot)return <OG1EvaluationApp/>')<app.indexOf('if(practice)'),'pilot host is checked first');
 assert.ok(/!pilot&&isPracticeRoute()/.test(app));
 const src=['../src/core/practice/recallSession.js','../src/core/practice/practiceController.js','../src/core/practice/spacedRepetition.js','../src/features/practice/PracticeWithJeremiah.jsx','../src/features/practice/practiceVoice.js']
  .map(f=>fs.readFileSync(new URL(f,import.meta.url),'utf8')).join('\n');
 for(const banned of ['/api/jeremiah/teach','/api/jeremiah/ask','/api/pilot','speechSynthesis','MediaRecorder','getUserMedia','fetch(','learnerState','teacherCore'])
  assert.ok(!src.includes(banned),'practice must not use '+banned);
});

// ---- Diagnostic build (iPhone trace on dbb7bad: turn #2 'audiostart' at +2 ms, then nothing for 18 s) ----
await test('readiness: after a turn with sound events, a bare audiostart no longer counts as capture (iPhone trace)',async()=>{
 assert.equal(READY_TIMEOUT_MS,4000);assert.equal(RESULT_READY_MS,8000);
 const diag=[];
 const {FakeRec,made}=fakeRecognition((r,n)=>{
  r.onstart();r.onaudiostart();
  if(n===1){r.onsoundstart();r.onspeechstart();r.onresult({results:results(['Hear O Israel',true,0.9])});r.onend();return;}
  r.abort=()=>{r.calls.push('abort');setTimeout(()=>{r.onerror?.({error:'aborted'});r.onend?.();},2);};
 });
 const listen=createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast,timeoutMs:500,onDiag:x=>diag.push(x),sessionType:()=>'play-and-record'});
 assert.deepEqual(await listen(),{transcript:'Hear O Israel',confidence:0.9});
 assert.deepEqual(await listen(),{error:'not-capturing'},'turn #2 goes to tap within the readiness window, not after the 18 s time limit');
 assert.ok(made[1].calls.includes('abort'));
 assert.ok(diag.some(d=>/^#1 start as=play-and-record \+/.test(d)),'audio session type logged at each start');
 assert.ok(diag.some(d=>/^#1 done words sound=yes ready=audio \+\d+ms$/.test(d)),diag.join('|'));
 assert.ok(diag.some(d=>/^#2 not-ready /.test(d)));
 assert.ok(diag.some(d=>/^#2 done not-capturing sound=no ready=sound \+\d+ms$/.test(d)),diag.join('|'));
});
await test('readiness: a learner who makes sound while thinking is not cut off',async()=>{
 const {FakeRec}=fakeRecognition((r,n)=>{
  r.onstart();r.onaudiostart();
  if(n===1){r.onsoundstart();r.onresult({results:results(['first',true,0.9])});r.onend();return;}
  setTimeout(()=>r.onsoundstart(),10);
  setTimeout(()=>r.onresult({results:results(['Hear O Israel',true,0.8])}),60);
  r.stop=()=>{r.calls.push('stop');setTimeout(()=>r.onend?.(),2);};
 });
 const listen=createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast,timeoutMs:1000});
 await listen();
 assert.deepEqual(await listen(),{transcript:'Hear O Israel',confidence:0.8},'words after the readiness window still count once sound was heard');
});
await test('readiness: browsers that never send sound events get the longer words-only window',async()=>{
 const diag=[];
 const {FakeRec}=fakeRecognition((r,n)=>{
  r.onstart();r.onaudiostart();
  if(n===1){r.onresult({results:results(['first',true,0.9])});r.onend();return;}
  if(n===2){setTimeout(()=>r.onresult({results:results(['Hear O Israel',true,0.8])}),60);r.stop=()=>{setTimeout(()=>r.onend?.(),2);};return;}
  r.abort=()=>{setTimeout(()=>{r.onerror?.({error:'aborted'});r.onend?.();},2);};
 });
 const listen=createUtteranceListener({mode:'browser-service',Recognition:FakeRec,...fast,resultReadyMs:120,timeoutMs:1000,onDiag:x=>diag.push(x)});
 await listen();
 assert.deepEqual(await listen(),{transcript:'Hear O Israel',confidence:0.8},'a thinking pause longer than readyMs is allowed');
 assert.deepEqual(await listen(),{error:'not-capturing'});
 assert.ok(diag.some(d=>/^#3 done not-capturing sound=no ready=result \+/.test(d)),diag.join('|'));
});
await test('readiness: the first turn is unchanged (audiostart counts; silence is plain no-speech)',async()=>{
 const q=fakeRecognition(r=>{r.onstart();r.onaudiostart();setTimeout(()=>{r.onerror({error:'no-speech'});r.onend();},60);});
 assert.deepEqual(await createUtteranceListener({mode:'on-device',Recognition:q.FakeRec,...fast})(),{noSpeech:true});
});
await test('speaker: clip play/playing/ended reach the trace (no words); skipClip shows text without audio',async()=>{
 const diag=[];let plays=0;
 class A{play(){plays++;queueMicrotask(()=>{this.onplaying?.();this.onended?.();});return Promise.resolve();}pause(){}removeAttribute(){}load(){}}
 let skip=false;
 const speak=createAshSpeaker({player:new A(),onDiag:x=>diag.push(x),skipClip:()=>skip});
 assert.equal(await speak(FIXED_LINES.exact),'ended');
 assert.deepEqual(diag,['clip play','clip playing','clip ended']);
 skip=true;const ac=new AbortController();const p=speak(FIXED_LINES.exact,{signal:ac.signal});await tick();ac.abort();
 assert.equal(await p,'ended');assert.equal(plays,1,'no audio when the clip is skipped');assert.equal(diag.at(-1),'clip skipped');
 assert.ok(!diag.join(' ').includes('Israel'));
});
await test('diagnostic URL flags: ?pv=noclip|as-off|both, anything else is default',()=>{
 assert.deepEqual(practiceFlags('?pv=noclip'),{noClip:true,sessionOff:false,label:'noclip'});
 assert.deepEqual(practiceFlags('?pv=as-off'),{noClip:false,sessionOff:true,label:'as-off'});
 assert.deepEqual(practiceFlags('?pv=both'),{noClip:true,sessionOff:true,label:'both'});
 assert.deepEqual(practiceFlags(''),{noClip:false,sessionOff:false,label:'default'});
 assert.deepEqual(practiceFlags('?pv=<script>'),{noClip:false,sessionOff:false,label:'default'});
});

await test('presence mood: display-only mapping from view + latest diag event',()=>{
 assert.equal(practiceMood({phase:'speaking'}),'speaking');
 assert.equal(practiceMood({phase:'finishing'}),'speaking');
 assert.equal(practiceMood({phase:'listening',inputMode:'voice',lastDiag:'#2 listen @900'}),'listening');
 assert.equal(practiceMood({phase:'listening',inputMode:'voice',lastDiag:'#2 transcribe ms=3100 bytes=9000 @4200'}),'thinking');
 assert.equal(practiceMood({phase:'listening',inputMode:'voice',lastDiag:'#12 transcribe ms=1 bytes=1 @1'}),'thinking');
 assert.equal(practiceMood({phase:'listening',inputMode:'voice',lastDiag:'clip transcribe'}),'listening');
 assert.equal(practiceMood({phase:'listening',inputMode:'tap',lastDiag:'#2 transcribe'}),'tap');
 assert.equal(practiceMood({phase:'listening',inputMode:'typing'}),'typing');
 assert.equal(practiceMood({phase:'paused'}),'paused');
 assert.equal(practiceMood({phase:'done'}),'done');
 assert.equal(practiceMood({}),'rest');
 for(const k of ['speaking','listening','thinking','tap','typing','paused','done','rest'])assert.ok(MOOD_LABEL[k]&&!/practis/i.test(MOOD_LABEL[k]));
 const ui=fs.readFileSync(new URL('../src/features/practice/PracticeWithJeremiah.jsx',import.meta.url),'utf8');
 assert.ok(/<details className="pwj-owner">/.test(ui),'diagnostics stay available, collapsed');
 assert.ok(ui.includes('captureRef.current?.finishTurn()')&&ui.includes('c?.listenNow()')&&ui.includes('c?.submitTyped(typed)'),'manual stop, tap and typed fallback kept');
});

// ---- Learner-chosen and standards-linked Scripture (KJV source only) ----
// Fixture chapters stand in for the /api/bible/chapter KJV feed (no network).
const PS23={translation:'kjv',verses:[
 {verse:1,text:'The LORD is my shepherd; I shall not want.'},
 {verse:2,text:'He maketh me to lie down in green pastures: he leadeth me beside the still waters.'},
 {verse:3,text:'He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.'},
]};
const psalms=findBook('Psalms');
await test('passage: a single verse is practiced with its exact KJV text',()=>{
 const item=passageItem({book:psalms,chapter:23,from:1,verses:PS23.verses});
 assert.equal(item.reference,'Psalm 23:1');
 assert.equal(item.id,'kjv:Psalm 23:1');
 assert.equal(item.kjvText,'The LORD is my shepherd; I shall not want.');
 assert.equal(item.spokenReference,'Psalm chapter twenty three, verse one');
 assert.deepEqual([...item.phrases],['The LORD is my shepherd;','I shall not want.']);
 assert.equal(item.excerpt,false);
 assert.equal(checkRecall(item,'the lord is my shepherd i shall not want').status,'exact');
});
await test('passage: a contiguous range joins the source verses verbatim, in order',()=>{
 const item=passageItem({book:psalms,chapter:23,from:1,to:3,verses:PS23.verses});
 assert.equal(item.reference,'Psalm 23:1-3');
 assert.equal(item.kjvText,PS23.verses.map(v=>v.text).join(' '));
 assert.equal(item.spokenReference,'Psalm chapter twenty three, verses one to three');
 assert.equal(checkRecall(item,item.kjvText,{source:'typed'}).status,'exact');
});
await test('passage: intentional mistakes are caught word for word, never corrected',()=>{
 const item=passageItem({book:psalms,chapter:23,from:1,to:2,verses:PS23.verses});
 const changed=checkRecall(item,'The LORD is my shepherd; I shall not want. He maketh me to lie down in green fields: he leadeth me beside the still waters.',{source:'typed'});
 assert.notEqual(changed.status,'exact');
 assert.ok(changed.differences.some(d=>d.type==='changed'&&d.expected==='pastures'&&d.given==='fields'));
 assert.equal(changed.missedPhrase,2,'hint points at the phrase with the mistake');
 const missing=checkRecall(item,'The LORD is my shepherd; I shall not want.',{source:'typed'});
 assert.notEqual(missing.status,'exact');
 assert.ok(missing.differences.some(d=>d.type==='missing'));
 assert.notEqual(checkRecall(item,'The Lord is my shepherd I shall not want',{source:'typed'}).status,'exact','verse 2 is required too');
});
await test('passage: missing or empty verses are refused, never filled in',()=>{
 assert.throws(()=>passageItem({book:psalms,chapter:23,from:2,to:4,verses:PS23.verses}),e=>e instanceof PassageError&&e.code==='missing'&&/Psalm 23:4/.test(e.message));
 assert.throws(()=>passageItem({book:psalms,chapter:23,from:1,verses:[{verse:1,text:'  '}]}),e=>e.code==='missing');
 assert.throws(()=>passageItem({book:psalms,chapter:23,from:1,to:PASSAGE_LIMITS.maxVerses+1,verses:PS23.verses}),e=>e.code==='too-long');
 const long=Array.from({length:3},(_,i)=>({verse:i+1,text:Array(30).fill('word').join(' ')+'.'}));
 assert.throws(()=>passageItem({book:psalms,chapter:1,from:1,to:3,verses:long}),e=>e.code==='too-long');
});
await test('passage: loads only KJV; source failure and other translations are unavailable',async()=>{
 const calls=[];
 const item=await loadPassage({book:psalms,chapter:23,from:1,to:2},{loadChapter:async(...a)=>{calls.push(a);return PS23;}});
 assert.deepEqual(calls,[['kjv',psalms,23]]);
 assert.equal(item.kjvText,PS23.verses.slice(0,2).map(v=>v.text).join(' '));
 await assert.rejects(loadPassage({book:psalms,chapter:23,from:1},{loadChapter:async()=>{throw new Error('offline');}}),e=>e.code==='source-unavailable');
 await assert.rejects(loadPassage({book:psalms,chapter:23,from:1},{loadChapter:async()=>({...PS23,translation:'web'})}),e=>e.code==='source-unavailable');
 await assert.rejects(loadPassage({book:psalms,chapter:151,from:1},{loadChapter:async()=>PS23}),e=>e.code==='invalid');
 await assert.rejects(loadPassage({book:psalms,chapter:23,from:3,to:2},{loadChapter:async()=>PS23}),e=>e.code==='invalid');
});
await test('passage: a chosen passage runs the same recall loop; listen never gets the verse words',async()=>{
 const item=passageItem({book:psalms,chapter:23,from:1,verses:PS23.verses});
 const said=[],listened=[],outcomes={};
 const c=createPracticeController({items:[item],welcome:false,speak:async l=>{said.push(l);return 'ended';},
  listen:async o=>{listened.push(Object.keys(o).sort().join(','));assert.equal(typeof o.expectedWords,'number');return {transcript:'The Lord is my shepherd I shall not want',confidence:.9};},
  onOutcome:(id,o)=>{outcomes[id]=o;}});
 c.start();
 await new Promise(r=>setTimeout(r,20));
 assert.equal(said[0],'Say Psalm chapter twenty three, verse one.');
 assert.deepEqual(outcomes,{'kjv:Psalm 23:1':{result:'exact',hints:0}});
 assert.deepEqual(listened,['expectedWords,signal'],'only a word count and an abort signal');
 assert.ok(!said.some(l=>l.includes('shepherd')&&l.startsWith('Say')));
});
await test('passage references from the standards parse (abbreviations, roman numerals, en dashes)',()=>{
 assert.equal(parsePassageReference('Gen. 2:15–17').reference,'Genesis 2:15-17');
 assert.equal(parsePassageReference('I John 1:8–10').reference,'1 John 1:8-10');
 assert.equal(parsePassageReference('II Cor. 3:17').reference,'2 Corinthians 3:17');
 assert.equal(parsePassageReference('Ps. 51:1–5').reference,'Psalm 51:1-5');
 assert.equal(parsePassageReference('Matthew 28:19 — singular "name"').reference,'Matthew 28:19');
 assert.equal(parsePassageReference('Psalms 151:1'),null);
 assert.equal(parsePassageReference('Hezekiah 1:1'),null);
 for(const study of [ogStandards,nbStandards])for(const d of study.domains)for(const s of d.scripture)assert.ok(parsePassageReference(s.reference),s.reference);
});
await test('standards topics: titles and passages come only from the OG/NB source data',()=>{
 assert.deepEqual(PRACTICE_STUDIES.map(s=>s.id),['OG','NB'],'no PS topics: PS is not in the app data');
 for(const [study,src] of [[PRACTICE_STUDIES[0],ogStandards],[PRACTICE_STUDIES[1],nbStandards]]){
  assert.equal(study.title,src.title);
  for(const t of study.topics){
   const d=src.domains.find(x=>x.id===t.id);
   assert.ok(d,t.id);assert.equal(t.title,d.title);
   for(const p of t.passages){
    assert.ok(d.scripture.some(s=>s.reference===p.sourceReference),p.sourceReference);
    assert.ok(p.to-p.from+1<=PASSAGE_LIMITS.maxVerses);
    assert.ok(!('kjvText' in p)&&!('text' in p),'references only; words come from the KJV source');
   }
  }
 }
 assert.deepEqual(PRACTICE_STUDIES.flatMap(s=>s.topics).filter(t=>t.lesson).map(t=>t.id),['OG.1'],'only an authored lesson is called a lesson');
 assert.equal(topicsFromStudy({title:'X',domains:[{id:'X.1',title:'T',scripture:[{reference:'Gen. 3:1–24'}]}]}).length,0,'long ranges are not suggested');
});
await test("today's verse: verified OG.1 KJV, stable for the day, varies across days",()=>{
 assert.ok(TODAYS_VERSE_POOL.length>=3);
 for(const i of TODAYS_VERSE_POOL){assert.ok(OG1_PRACTICE_ITEMS.includes(i));assert.equal(i.excerpt,false);}
 const morning=todaysVerse(TODAYS_VERSE_POOL,new Date(2026,11,1,0,5)),night=todaysVerse(TODAYS_VERSE_POOL,new Date(2026,11,1,23,55));
 assert.equal(morning,night);
 const week=new Set(Array.from({length:TODAYS_VERSE_POOL.length},(_,d)=>todaysVerse(TODAYS_VERSE_POOL,new Date(2026,11,1+d,12)).id));
 assert.equal(week.size,TODAYS_VERSE_POOL.length,'each pool verse in turn');
 assert.equal(todaysVerse([]),null);
 assert.equal(lessonItemFor('Deuteronomy 6:4')?.id,'OG.1.LESSON.18:Deuteronomy 6:4','standard passages reuse the lesson text and clips');
 assert.equal(lessonItemFor('Isaiah 43:10'),null,'an excerpt never stands in for the whole verse');
});
await test('lesson practice unchanged; chosen-passage lines never request narration',()=>{
 assert.equal(OG1_PRACTICE_LINES.length,EXPECTED_LINE_COUNT);
 assert.deepEqual(selectRound(OG1_PRACTICE_ITEMS,emptyProgress(),{limit:5}).map(i=>i.reference),OG1_PRACTICE_ITEMS.slice(0,5).map(i=>i.reference));
 const item=passageItem({book:psalms,chapter:23,from:1,verses:PS23.verses});
 assert.equal(isAllowedNarrationText(promptLine(item),{JEREMIAH_PRACTICE_NARRATION:'true'}),false);
 const ui=fs.readFileSync(new URL('../src/features/practice/PracticeWithJeremiah.jsx',import.meta.url),'utf8');
 assert.ok(ui.includes('skipClip:line=>!CLIP_LINES.has(line)'),'non-lesson lines are shown, not fetched');
 assert.ok(/start\(false\)/.test(ui)&&ui.includes('selectRound(OG1_PRACTICE_ITEMS,latest,{limit:5})'),'lesson round kept');
});

console.log(`\n${passed} practice tests passed (offline, mocked voice, no paid calls).`);
