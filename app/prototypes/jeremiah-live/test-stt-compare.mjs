// Offline tests for the streaming-turn controller, the candidate detector
// options and the labeled streaming vs turn-based comparison
// (assignment #81 7418310357). No network: fetch throws if called.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createTurnDetector,HANDS_FREE_DEFAULTS} from '../../src/features/live/handsFree.js';
import {createStreamingTurnController} from '../../src/features/live/streamingTurns.js';
import {runComparison,DETECTORS,scoreRun} from './bench-stt-compare.mjs';
import {simulateScene,transcriptFor} from './stt-compare/simulate.mjs';
import {TEXT} from './stt-compare/scenes.mjs';

globalThis.fetch=async u=>{throw new Error('unexpected network call '+u);};
const here=path.dirname(fileURLToPath(import.meta.url));
const app=path.resolve(here,'../..');
const tests=[];const test=(n,f)=>tests.push([n,f]);

// ---- controller harness ----
function rig(options={}){
 const sent=[],turns=[],events=[],barge=[];const timers=[];
 const ctl=createStreamingTurnController({
  send:c=>sent.push(c.type),onTurn:x=>turns.push(x),onEvent:e=>events.push(e),onBargeIn:()=>barge.push(1),
  setTimer:(fn,ms)=>{const x={fn,ms,cleared:false};timers.push(x);return x;},clearTimer:x=>{x.cleared=true;},options,
 });
 let t=0;
 const feed=(level,ms,o={})=>{const out=[];for(let i=0;i<ms;i+=20){t+=20;const e=ctl.frame(level,t,{ms:20,...o});if(e)out.push(e.type);}return out;};
 const fire=()=>{for(const x of timers)if(!x.cleared){x.cleared=true;x.fn();}};
 return {ctl,sent,turns,events,barge,feed,fire,get t(){return t;}};
}
const Q=0.004,V=0.08;
const n=(arr,x)=>arr.filter(y=>y===x).length;

test('controller: no audio is sent in silence or between turns',()=>{
 const r=rig();r.feed(Q,3000);
 assert.deepEqual(r.sent,[]);assert.equal(r.ctl.stats().appendedMs,0);
});
test('controller: a spoken turn streams while open, then commits once; nothing after',()=>{
 const r=rig();r.feed(Q,500);r.feed(V,1200);r.feed(Q,1200);
 assert.equal(n(r.sent,'input_audio_buffer.commit'),1);
 assert.equal(r.sent.at(-1),'input_audio_buffer.commit','no audio after the commit');
 const ms=r.ctl.stats().appendedMs;assert.ok(ms>=1200+800&&ms<=1200+900,String(ms));
});
test('controller: a click is cleared, never committed, and never becomes a turn',()=>{
 const r=rig();r.feed(Q,500);r.feed(V,100);r.feed(Q,1500);
 assert.equal(n(r.sent,'input_audio_buffer.clear'),1);assert.equal(n(r.sent,'input_audio_buffer.commit'),0);assert.equal(r.turns.length,0);
});
test('controller: only the COMPLETED transcript becomes a turn; partials never do',()=>{
 const r=rig();r.feed(Q,500);r.feed(V,1200);r.feed(Q,1200);
 r.ctl.handle({type:'input_audio_buffer.committed',item_id:'a'});
 r.ctl.handle({type:'conversation.item.input_audio_transcription.delta',item_id:'a',delta:'What does'});
 assert.equal(r.turns.length,0,'partial is display only');
 r.ctl.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'a',transcript:'  What does the\nShema say? '});
 assert.equal(r.turns.length,1);assert.equal(r.turns[0].transcript,'What does the Shema say?');
 assert.ok(Number.isFinite(r.turns[0].speechEnd));
});
test('controller: turns are delivered in commit order even if finals arrive out of order',()=>{
 const r=rig();
 r.feed(Q,300);r.feed(V,900);r.feed(Q,1000);r.ctl.handle({type:'input_audio_buffer.committed',item_id:'a'});
 r.feed(V,900);r.feed(Q,1000);r.ctl.handle({type:'input_audio_buffer.committed',item_id:'b'});
 r.ctl.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'b',transcript:'second'});
 assert.equal(r.turns.length,0,'second waits for first');
 r.ctl.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'a',transcript:'first'});
 assert.deepEqual(r.turns.map(x=>x.transcript),['first','second']);
});
test('controller: an empty final (music, a cough) is dropped locally, no server turn',()=>{
 const r=rig();r.feed(Q,300);r.feed(V,900);r.feed(Q,1000);
 r.ctl.handle({type:'input_audio_buffer.committed',item_id:'a'});
 r.ctl.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'a',transcript:'  \u0007 '});
 assert.equal(r.turns.length,0);assert.equal(r.ctl.stats().empties,1);assert.equal(r.ctl.waiting,0);
});
test('controller: failed final, final timeout and session error each fail closed with a fixed reason',()=>{
 const a=rig();a.feed(Q,300);a.feed(V,900);a.feed(Q,1000);a.ctl.handle({type:'input_audio_buffer.committed',item_id:'x'});
 a.ctl.handle({type:'conversation.item.input_audio_transcription.failed',item_id:'x'});
 assert.equal(a.turns.length,0);assert.ok(a.events.some(e=>e.reason==='stt-final-failed'));
 const b=rig();b.feed(Q,300);b.feed(V,900);b.feed(Q,1000);b.fire();
 assert.equal(b.turns.length,0);assert.ok(b.events.some(e=>e.reason==='stt-final-timeout'));
 b.ctl.handle({type:'input_audio_buffer.committed',item_id:'late'});
 b.ctl.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'late',transcript:'too late'});
 assert.equal(b.turns.length,0,'a timed-out turn never comes back');
 const c=rig();c.feed(Q,300);c.feed(V,900);c.feed(Q,1000);c.ctl.handle({type:'error'});
 assert.equal(c.turns.length,0);assert.ok(c.events.some(e=>e.reason==='stt-session-error'));assert.equal(c.ctl.waiting,0);
});
test('controller: model audio or response events from the provider are ignored',()=>{
 const r=rig();r.feed(Q,300);r.feed(V,900);r.feed(Q,1000);r.ctl.handle({type:'input_audio_buffer.committed',item_id:'a'});
 for(const type of ['response.audio.delta','response.output_text.delta','response.done','conversation.item.created'])r.ctl.handle({type,item_id:'a',delta:'x',transcript:'Hello'});
 r.ctl.handle(null);r.ctl.handle({});
 assert.equal(r.turns.length,0);assert.equal(r.ctl.waiting,1);
});
test('controller: barge-in is reported; reset closes an open turn without committing',()=>{
 const r=rig();r.feed(Q,300);r.feed(V,800,{jeremiahSpeaking:true});
 assert.equal(r.barge.length,1);
 r.ctl.reset();assert.equal(r.sent.at(-1),'input_audio_buffer.clear');assert.equal(n(r.sent,'input_audio_buffer.commit'),0);
});
test('controller: the transcript is capped at 2000 characters',()=>{
 const r=rig();r.feed(Q,300);r.feed(V,900);r.feed(Q,1000);r.ctl.handle({type:'input_audio_buffer.committed',item_id:'a'});
 r.ctl.handle({type:'conversation.item.input_audio_transcription.completed',item_id:'a',transcript:'a'.repeat(5000)});
 assert.equal(r.turns[0].transcript.length,2000);
});

// ---- detector candidate options ----
test('detector: the live client defaults are unchanged (candidate options off)',()=>{
 assert.equal(HANDS_FREE_DEFAULTS.bargeInGapMs,0);assert.equal(HANDS_FREE_DEFAULTS.adaptFloorDuringPlayback,true);
 const src=fs.readFileSync(path.join(app,'src/features/live/LiveConversation.jsx'),'utf8');
 assert.match(src,/createTurnDetector\(\)/,'the live page builds the detector with defaults');
});
// Syllabic speech over Jeremiah's echo: voiced 180 ms, dip 60 ms.
function syllabicBargeIn(options){
 const det=createTurnDetector(options);let t=0;const ev=[];
 const f=(lvl,sp)=>{t+=20;const e=det.frame(lvl,t,{jeremiahSpeaking:sp});if(e)ev.push(e.type);};
 for(let i=0;i<150;i++)f(0.022,true);                       // 3 s of echo only
 for(let i=0;i<60;i++)f(((i*20)%240)<180?0.075:0.03,true);  // learner talks over him
 return ev;
}
test('detector: with the trial defaults, syllabic speech over echo never barges in (finding)',()=>{
 assert.ok(!syllabicBargeIn({}).includes('start'));
});
test('detector: the candidate (barge-in gap + floor frozen during playback) barges in; echo alone does not',()=>{
 const c=DETECTORS.candidate;
 assert.ok(syllabicBargeIn(c).includes('start'));
 const det=createTurnDetector(c);let t=0;const ev=[];
 for(let i=0;i<400;i++){t+=20;const e=det.frame(((i*20)%240)<180?0.03:0.008,t,{jeremiahSpeaking:true});if(e)ev.push(e.type);}
 assert.ok(!ev.includes('start'),'echo below the speaking threshold never interrupts');
});
test('detector: the barge-in gap does not change turn starts outside playback',()=>{
 const run=o=>{const det=createTurnDetector(o);let t=0;const ev=[];for(let i=0;i<40;i++){t+=20;const e=det.frame(((i*20)%240)<180?0.03:0.004,t);if(e)ev.push(e.type);}return ev.join(',');};
 assert.equal(run({bargeInGapMs:100}),run({}));
});

// ---- labeled transcript model ----
test('transcript model: labels clean, contaminated, false speech and noise',()=>{
 const q={id:'q1',kind:'intended',text:TEXT.question,at:1000,lengthMs:1650,level:0.075};
 assert.equal(transcriptFor(980,3500,[q]).label,'clean');
 assert.equal(transcriptFor(980,3500,[q,{id:'bg0',kind:'background',text:'Did you see the game last night?',at:900,lengthMs:2000,level:0.05}]).label,'contaminated');
 assert.equal(transcriptFor(980,3500,[q,{id:'bg0',kind:'background',text:'Far away.',at:900,lengthMs:2000,level:0.018}]).label,'clean','quiet background under the learner is not transcribed');
 assert.equal(transcriptFor(0,3000,[{id:'bg0',kind:'background',text:'Hi there.',at:500,lengthMs:1000,level:0.05}]).label,'false-speech');
 assert.equal(transcriptFor(0,3000,[{id:'music',kind:'music',at:0,lengthMs:3000,level:0.04}]).label,'false-noise');
});

// ---- the comparison ----
const report=await runComparison({seeds:8});
const row=(det,scene,p)=>report.rows.find(r=>r.detector===det&&r.scene===scene&&r.path===p);
test('comparison: deterministic for the same seeds',async()=>{
 assert.deepEqual(await runComparison({seeds:8}),report);
});
test('comparison: quiet question is recognized and taught on both paths; streaming is faster to first playback',()=>{
 for(const p of ['turn-based','streaming']){const r=row('current','quiet-question',p);assert.equal(r.clean,r.intended);assert.equal(r.taught,r.intended);assert.equal(r.falseTurns,0);}
 assert.ok(row('current','quiet-question','streaming').endToPlaybackMs.p50<row('current','quiet-question','turn-based').endToPlaybackMs.p50);
});
test('comparison: streaming does NOT reduce false turns (same detector); it drops empty music turns before the server',()=>{
 const tb=row('current','music-loud','turn-based'),st=row('current','music-loud','streaming');
 assert.equal(st.falseTurns,tb.falseTurns);assert.ok(tb.falseAtServer>0);assert.equal(st.falseAtServer,0);
 assert.ok(row('current','background-near','streaming').falseTurns>=row('current','background-near','turn-based').falseTurns);
});
test('comparison: a question under nearby talk is contaminated and redirected on both paths',()=>{
 for(const p of ['turn-based','streaming']){const r=row('current','question-over-background',p);assert.equal(r.clean,0);assert.ok(r.contaminated>0);assert.equal(r.taught,0);}
});
test('comparison: follow-up continuity holds on both paths; interruption needs the candidate detector',()=>{
 for(const p of ['turn-based','streaming']){
  assert.equal(row('current','follow-up',p).followUp.taughtRate,1);
  assert.equal(row('current','interruption',p).bargeIn.rate,0);
  assert.equal(row('candidate','interruption',p).bargeIn.rate,1);
  assert.equal(row('candidate','interruption',p).followUp.taughtRate,1);
 }
});
test('comparison: every answer that played passed the authorizer (no unapproved speech)',async()=>{
 for(const p of ['turn-based','streaming']){
  const r=await simulateScene({scene:'interruption',seed:2,path:p,detectorOptions:DETECTORS.candidate});
  for(const t of r.turns)if(t.onsetAt!==null)assert.ok(['teach','redirect','social','repeat'].includes(t.decision),t.decision);
  assert.ok(scoreRun(r).bargeIn);
 }
});

// ---- dormant ----
test('dormant: no page, route or handler imports the streaming-turn controller',()=>{
 const hits=[];
 const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory()){if(e.name!=='node_modules')walk(p);}else if(/\.(m?js|jsx|cjs)$/.test(e.name)&&fs.readFileSync(p,'utf8').includes('streamingTurns'))hits.push(path.relative(app,p));}};
 for(const d of ['src','api','server'])if(fs.existsSync(path.join(app,d)))walk(path.join(app,d));
 assert.deepEqual(hits.filter(h=>h!=='src/features/live/streamingTurns.js'),[]);
});

let failed=0;
for(const [name,fn] of tests){try{await fn();console.log('ok -',name);}catch(e){failed++;console.log('FAIL -',name,'\n ',e?.message||e);}}
if(failed){console.log(`${failed} failed`);process.exit(1);}
console.log(`Streaming vs turn-based comparison checks passed (${tests.length})`);
