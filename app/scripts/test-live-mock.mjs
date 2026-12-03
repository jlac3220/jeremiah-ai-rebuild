// Jeremiah Live mock owner screen (issue #91, assignment #81 7381987874).
// Offline checks: truthful state machine, deterministic mock transport
// (interruption, cancellation, mute, standby, failure), preview-only gate,
// and scope (no microphone/WebRTC/network/grading in the screen).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildFlags} from '../buildFlags.mjs';
import {initialLiveSession,reduceLiveSession,livePresenceMood,liveStatusText,LIVE_PHASES} from '../src/features/live/liveSession.js';
import {createMockLiveTransport,MOCK_LINES} from '../src/features/live/mockLiveTransport.js';
import {isLiveMockRoute} from '../src/features/live/liveRoute.js';
import {PRESENCE_MOODS} from '../src/shared/voice/presenceMood.js';

let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('ok -',name);};
const src=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const code=p=>src(p).replace(/\/\*[\s\S]*?\*\//g,'').replace(/^\s*\/\/.*$/gm,'');

// Deterministic harness: a virtual clock drives the mock transport.
function harness(){
 let now=0,seq=0;const queue=[];let state=initialLiveSession();const log=[];
 const emit=e=>{log.push(e.type);state=reduceLiveSession(state,e);};
 const t=createMockLiveTransport({emit,now:()=>now,setTimer:(fn,ms)=>{const id={fn,at:now+ms,seq:seq++};queue.push(id);return id;},clearTimer:id=>{const i=queue.indexOf(id);if(i>=0)queue.splice(i,1);}});
 const run=(ms=Infinity)=>{const until=now+ms;for(;;){queue.sort((a,b)=>a.at-b.at||a.seq-b.seq);const next=queue[0];if(!next||next.at>until)break;queue.shift();now=next.at;next.fn();}if(ms!==Infinity)now=until;};
 const runUntil=pred=>{for(let i=0;i<500&&!pred(state);i++){queue.sort((a,b)=>a.at-b.at||a.seq-b.seq);const n=queue.shift();if(!n)break;now=n.at;n.fn();}};
 return {t,run,runUntil,get state(){return state;},log,queue,start(){emit({type:'start'});t.connect();}};
}

test('gate: preview builds or explicit opt-in only; never production or the pilot build',()=>{
 assert.equal(buildFlags({VERCEL_ENV:'preview'}).liveMockPreview,true);
 assert.equal(buildFlags({VITE_LIVE_MOCK_PREVIEW:'true'}).liveMockPreview,true);
 assert.equal(buildFlags({}).liveMockPreview,false);
 assert.equal(buildFlags({VERCEL_ENV:'production'}).liveMockPreview,false);
 assert.equal(buildFlags({VERCEL_ENV:'production',VITE_LIVE_MOCK_PREVIEW:'true'}).liveMockPreview,false);
 assert.equal(buildFlags({VERCEL_ENV:'preview',VITE_OG1_EVALUATION:'true'}).liveMockPreview,false);
 assert.equal(buildFlags({VITE_LESSON_SIGNATURE_PREVIEW:'true'}).liveMockPreview,false,'other preview flags do not enable it');
 assert.match(src('vite.config.js'),/__LIVE_MOCK_PREVIEW__: JSON.stringify\(liveMockPreview\)/);
 assert.equal(isLiveMockRoute('#live-mock',true),true);
 assert.equal(isLiveMockRoute('#live-mock',false),false);
 assert.equal(isLiveMockRoute('#lesson',true),false);
 assert.equal(isLiveMockRoute('#live-mock'),false,'no build define (Node/production): off');
 const app=src('src/App.jsx');
 assert.ok(app.indexOf('if(pilot)return <OG1EvaluationApp/>')<app.indexOf('if(liveMock)'),'pilot host is checked first');
 assert.match(app,/!pilot&&isLiveMockRoute\(\)/);
 assert.match(app,/lazy\(\(\)=>import\('\.\/features\/live\/JeremiahLiveMock\.jsx'\)\)/,'separate chunk');
});

test('every phase maps to an existing shared VoicePresence mood; listening only when open and unmuted',()=>{
 for(const phase of LIVE_PHASES)for(const muted of [false,true]){
  const mood=livePresenceMood({phase,muted});
  assert.ok(PRESENCE_MOODS.includes(mood),phase);
  assert.equal(typeof liveStatusText({phase,muted,reason:null}),'string');
  if(mood==='listening')assert.ok(!muted&&['listening','user-speaking','overlap'].includes(phase));
 }
 assert.equal(livePresenceMood({phase:'connecting'}),'preparing','connecting is never "listening"');
 assert.equal(livePresenceMood({phase:'jeremiah-speaking'}),'speaking');
 assert.equal(livePresenceMood({phase:'standby'}),'paused');
 assert.equal(livePresenceMood({phase:'error'}),'error');
});

test('normal flow: connecting -> listening -> Jeremiah speaks greeting -> listening; state is marked mock',()=>{
 const h=harness();h.start();
 assert.equal(h.state.phase,'connecting');assert.equal(h.state.mock,true);
 h.runUntil(s=>s.phase==='listening');assert.equal(h.state.phase,'listening');
 h.runUntil(s=>s.phase==='jeremiah-speaking');
 h.runUntil(s=>s.phase==='listening'&&s.captions.at(-1)?.done);
 assert.equal(h.state.captions[0].text,MOCK_LINES.greeting);
 assert.equal(h.t.pendingCount(),0);
});

test('interruption: speaking over Jeremiah cancels his remaining speech at once, overlap -> yield -> answer',()=>{
 const h=harness();h.start();
 h.runUntil(s=>s.phase==='jeremiah-speaking'&&s.captions.at(-1).text.length>0);
 const partial=h.state.captions.at(-1).text;
 assert.ok(partial.length<MOCK_LINES.greeting.length);
 assert.equal(h.t.speakOver(),true);
 assert.equal(h.state.phase,'overlap');assert.equal(h.state.interruptions,1);
 assert.equal(h.state.captions.at(-1).interrupted,true);
 h.run(10);assert.equal(h.state.captions[0].text,partial,'no further words after the interruption');
 h.runUntil(s=>s.phase==='user-speaking');
 h.runUntil(s=>s.phase==='thinking');
 assert.equal(h.state.captions.at(-1).text,MOCK_LINES.interruptedQuestion);
 h.run();
 assert.equal(h.state.phase,'listening');assert.equal(h.state.captions.at(-1).text,MOCK_LINES.interruptedAnswer);
 assert.equal(h.state.captions[0].text,partial,'interrupted line stays truncated');
});

test('delegated Scripture answer is exact KJV and carries its reference',()=>{
 assert.match(MOCK_LINES.answer,/“Hear, O Israel: The LORD our God is one LORD\.”/);
 const h=harness();h.start();h.run();
 assert.equal(h.t.askQuestion(),true);
 h.runUntil(s=>s.phase==='thinking');h.run();
 const last=h.state.captions.at(-1);
 assert.equal(last.text,MOCK_LINES.answer);assert.equal(last.source,'Deuteronomy 6:4 (KJV)');
});

test('cancellation before connecting: nothing ever connects or speaks; no timers left',()=>{
 const h=harness();h.start();h.run(300);
 h.t.end();
 assert.equal(h.state.phase,'ended');assert.equal(h.state.reason,'cancelled-before-connect');
 assert.equal(h.t.pendingCount(),0);h.run();
 assert.ok(!h.log.includes('connected')&&!h.log.includes('jeremiah-speech-start'));
});

test('end mid-speech stops everything immediately; later calls are inert',()=>{
 const h=harness();h.start();h.runUntil(s=>s.phase==='jeremiah-speaking');
 h.t.end();assert.equal(h.state.phase,'ended');assert.equal(h.state.reason,'user-ended');
 assert.equal(h.t.pendingCount(),0);const n=h.log.length;
 h.t.askQuestion();h.t.mute();h.t.dropConnection();h.run();assert.equal(h.log.length,n);
});

test('mute: no simulated speech while muted; status says Jeremiah cannot hear you',()=>{
 const h=harness();h.start();h.run();
 h.t.mute();assert.equal(h.state.muted,true);
 assert.equal(h.t.askQuestion(),false);assert.equal(h.state.phase,'listening');
 assert.equal(livePresenceMood(h.state),'paused');
 assert.match(liveStatusText(h.state),/muted/i);
 assert.equal(reduceLiveSession(h.state,{type:'user-speech-start'}),h.state,'reducer also refuses');
 h.t.unmute();assert.equal(h.t.askQuestion(),true);
});

test('standby: quiet session shows standby; speaking resumes it',()=>{
 const h=harness();h.start();h.run();
 h.t.goQuiet();assert.equal(h.state.phase,'standby');assert.match(liveStatusText(h.state),/Standby/);
 h.t.askQuestion();assert.equal(h.state.phase,'user-speaking');
});

test('connection failure: error is shown, session ends, nothing pending',()=>{
 const h=harness();h.start();h.runUntil(s=>s.phase==='jeremiah-speaking');
 h.t.dropConnection();
 assert.equal(h.state.phase,'ended');assert.equal(h.state.reason,'connection-lost');
 assert.match(liveStatusText(h.state),/Nothing is still listening/);assert.equal(h.t.pendingCount(),0);
 assert.deepEqual(h.log.slice(-2),['error','ended']);
});

test('reducer ignores events out of order (no false readiness or speech)',()=>{
 let s=initialLiveSession();
 for(const type of ['connected','jeremiah-speech-start','user-speech-start','standby','error'])assert.equal(reduceLiveSession(s,{type}),s,type);
 s=reduceLiveSession(s,{type:'start'});
 assert.equal(reduceLiveSession(s,{type:'jeremiah-speech-start'}),s,'no speech before connected');
});

test('scope: the screen and mock make no microphone, WebRTC, network, storage, grading or progress calls',()=>{
 for(const f of ['src/features/live/JeremiahLiveMock.jsx','src/features/live/liveSession.js','src/features/live/mockLiveTransport.js','src/features/live/liveRoute.js']){
  const c=code(f);
  assert.doesNotMatch(c,/getUserMedia|RTCPeerConnection|fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|\/api\/|OPENAI|apiKey/,f);
  assert.doesNotMatch(c,/evaluateTeachingChoice|scriptureRecall|teacherCore|saveProgress|mastery|grade\(|score\(/i,f);
 }
 const ui=src('src/features/live/JeremiahLiveMock.jsx');
 assert.match(ui,/<VoicePresence mood=\{mood\}\/>/,'shared presence');
 assert.match(ui,/No microphone, no network and no real voice are connected/,'truthful mock notice');
 assert.match(ui,/role="status" aria-live="polite"/);
 assert.match(ui,/disabled=\{state\.phase==='idle'&&!consented\}/,'explicit consent before start');
 assert.match(ui,/not proof of audio/);
 assert.match(ui,/Local display only, not a spending limit/);
});

test('real transport: only after an explicit owner check says available; no automatic request',()=>{
 const ui=code('src/features/live/JeremiahLiveMock.jsx');
 assert.equal((ui.match(/checkLiveAvailability\(/g)||[]).length,1,'one call site');
 assert.match(ui,/const checkReal=async\(\)=>\{[\s\S]*?checkLiveAvailability\(\)/);
 assert.match(ui,/onClick=\{checkReal\}/,'only from a button press');
 assert.match(ui,/realCheck\.status==='available'&&<button[^>]*disabled=\{!consented\}[^>]*onClick=\{\(\)=>start\(true\)\}/,'real start needs a yes from the server and consent');
 assert.doesNotMatch(ui,/useEffect\([^)]*checkLiveAvailability/,'never on mount');
 assert.doesNotMatch(ui,/onClick=\{start\}/,'a click event must never be read as start(real)');
 assert.match(ui,/onClick=\{\(\)=>start\(false\)\}/,'mock start is explicit');
 assert.match(ui,/real=real===true;/,'only a literal true selects the real transport');
 assert.match(ui,/createRealLiveTransport\(\{emit:dispatch,adapters:browserLiveAdapters\(\)\}\)/);
 const rt=code('src/features/live/realLiveTransport.js');
 assert.doesNotMatch(rt,/jeremiah-speech|user-speech|caption|OPENAI|apiKey|localStorage/,'no invented speech/caption events, no keys');
});

test('isolation: #90 lesson visuals, shared presence and Practice are untouched by this screen',()=>{
 const css=code('src/features/live/JeremiahLiveMock.css');
 for(const sel of css.match(/(^|\})\s*[^@{}][^{}]*\{/g)||[]){
  const s=sel.replace(/^\}?\s*/,'').replace(/\{$/,'').trim();
  if(!s||s.startsWith('@')||/^(from|to|\d+%)/.test(s))continue;
  for(const part of s.split(','))assert.match(part.trim(),/^\.jl[\s.:\-[]|^\.jl$/,'scoped selector: '+part);
 }
 assert.doesNotMatch(css,/ogp-|ogs-|pwj-presence|jv-ring|jv-orb/);
});

console.log(`Jeremiah Live mock screen tests passed (${passed})`);
