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
import {createUtteranceListener,createAshSpeaker,primeAudio} from '../src/features/practice/practiceVoice.js';
import {isPracticeRoute} from '../src/features/practice/practiceRoute.js';
import {isAllowedNarrationText} from '../server/narrationHandler.mjs';
import {clipUrlsFromManifest,loadPracticeClipUrls,PRACTICE_MANIFEST_SCHEMA} from '../src/core/practice/practiceClips.js';
import {run as runClipGenerator,clipKey,verify as verifyClips,EXPECTED_LINE_COUNT} from './generate-practice-clips.mjs';
import os from 'node:os';
import path from 'node:path';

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
await test('listener: one utterance, on-device flag, errors and silence mapped',async()=>{
 const made=[];
 class FakeRec{constructor(){made.push(this);}start(){queueMicrotask(()=>this.script(this));}abort(){}}
 FakeRec.prototype.script=r=>{r.onresult({results:[Object.assign([{transcript:'hear o israel',confidence:0.8}],{isFinal:true})]});r.onend();};
 assert.deepEqual(await createUtteranceListener({mode:'on-device',Recognition:FakeRec})(),{transcript:'hear o israel',confidence:0.8});
 assert.equal(made[0].processLocally,true);assert.equal(made[0].continuous,false);
 FakeRec.prototype.script=r=>r.onerror({error:'not-allowed'});
 assert.deepEqual(await createUtteranceListener({mode:'browser-service',Recognition:FakeRec})(),{error:'not-allowed'});
 assert.equal(made[1].processLocally,undefined,'browser-service does not claim on-device');
 FakeRec.prototype.script=r=>r.onerror({error:'no-speech'});
 assert.deepEqual(await createUtteranceListener({mode:'on-device',Recognition:FakeRec})(),{noSpeech:true});
 FakeRec.prototype.script=()=>{};
 assert.deepEqual(await createUtteranceListener({mode:'on-device',Recognition:FakeRec,timeoutMs:5})(),{noSpeech:true});
 assert.deepEqual(await createUtteranceListener({mode:'typing',Recognition:FakeRec})(),{error:'unsupported'});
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

console.log(`\n${passed} practice tests passed (offline, mocked voice, no paid calls).`);
