// Hands-free turn detector checks (assignment #81 7390915920). Offline, pure.
import assert from 'node:assert/strict';
import {createTurnDetector,endSilenceForSurface,rms,HANDS_FREE_DEFAULTS as D} from '../src/features/live/handsFree.js';
const tests=[];const test=(n,f)=>tests.push([n,f]);
// Feed a level script: [[level,ms],...] at 20 ms frames. Returns events with times.
function run(det,script,{speaking=()=>false,t0=0}={}){
 const ev=[];let t=t0;
 for(const [level,ms] of script)for(let i=0;i<ms;i+=20){t+=20;const e=det.frame(level,t,{jeremiahSpeaking:speaking(t)});if(e)ev.push({...e,t});}
 return ev;
}
const T=ev=>ev.map(e=>e.type).filter(x=>x!=='pending'&&x!=='cancel');
const QUIET=0.004,VOICE=0.08,ECHO=0.03;
test('a spoken sentence starts once and ends after the silence window',()=>{
 const ev=run(createTurnDetector(),[[QUIET,1000],[VOICE,1500],[QUIET,1200]]);
 assert.deepEqual(T(ev),['start','end']);
 const end=ev.find(e=>e.type==='end');assert.ok(end.voicedMs>=1400&&end.voicedMs<=1520,String(end.voicedMs));
 assert.ok(end.t-2500>=D.endSilenceMs&&end.t-2500<D.endSilenceMs+60,'ends ~endSilenceMs after voice stops');
});
test('short pauses inside a sentence do not end the turn',()=>{
 const ev=run(createTurnDetector(),[[QUIET,600],[VOICE,700],[QUIET,500],[VOICE,700],[QUIET,1200]]);
 assert.deepEqual(T(ev),['start','end']);
});
test('Ask gives a short question room for an 800 ms hesitation',()=>{
 const speech=[[QUIET,600],[VOICE,700],[QUIET,800],[VOICE,700],[QUIET,1200]];
 const ask=run(createTurnDetector(endSilenceForSurface('ask')),speech);
 assert.deepEqual(T(ask),['start','end']);
 assert.equal(ask.at(-1).t-ask.at(-1).lastVoiceAt,960);
 assert.equal(endSilenceForSurface('lesson').endSilenceMs,D.endSilenceMs);
 assert.equal(endSilenceForSurface('practice').endSilenceMs,D.endSilenceMs);
});
test('Ask gives a longer question room for a 1.1 second thinking pause',()=>{
 const speech=[[QUIET,600],[VOICE,2600],[QUIET,1100],[VOICE,700],[QUIET,1500]];
 const ask=run(createTurnDetector(endSilenceForSurface('ask')),speech);
 assert.deepEqual(T(ask),['start','end']);
 assert.equal(ask.at(-1).t-ask.at(-1).lastVoiceAt,1260);
});
test('a click or cough (too little voice) is discarded locally, never sent',()=>{
 const ev=run(createTurnDetector(),[[QUIET,600],[VOICE,200],[QUIET,1200]]);
 assert.deepEqual(ev.map(e=>e.type),['pending','cancel']);
 assert.deepEqual(run(createTurnDetector(),[[QUIET,600],[VOICE,80],[QUIET,600]]).map(e=>e.type),['pending','cancel'],'below startHold: pre-roll cancelled, nothing sent');
});
test('a short noise burst during playback does not interrupt Jeremiah',()=>{
 const events=run(createTurnDetector(),[[QUIET,500],[VOICE,320],[QUIET,1000]],{speaking:()=>true});
 assert.deepEqual(events.map(e=>e.type),['pending','cancel']);
});
test('quiet sustained speech still opens and sends a turn',()=>{
 assert.deepEqual(T(run(createTurnDetector(),[[QUIET,600],[0.017,700],[QUIET,1200]])),['start','end']);
});
test('steady background noise adapts the floor and does not trigger turns',()=>{
 const det=createTurnDetector();
 assert.deepEqual(run(det,[[0.01,4000]]),[]);
 assert.deepEqual(run(det,[[0.011,3000]],{t0:4000}),[]);
 assert.ok(det.floor>0.008);
});
test('while Jeremiah speaks, echo-level sound does not interrupt; a real voice does (barge-in)',()=>{
 const echo=run(createTurnDetector(),[[QUIET,500],[ECHO,2000]],{speaking:()=>true});
 assert.deepEqual(echo,[],'echo ignored (not even a pre-roll)');
 const ev=run(createTurnDetector(),[[QUIET,500],[VOICE,800],[QUIET,1000]],{speaking:t=>t<1300}).filter(e=>e.type!=='pending');
 assert.equal(ev[0].type,'start');assert.equal(ev[0].bargeIn,true);
 assert.ok(ev[0].t-500>=D.bargeInHoldMs,'barge-in needs sustained voice');
 assert.equal(ev[1].type,'end');
});
test('a turn is capped below the server limit',()=>{
 const ev=run(createTurnDetector(),[[QUIET,400],[VOICE,20000]]).filter(e=>e.type!=='pending');
 assert.equal(ev[1].type,'end');assert.equal(ev[1].capped,true);assert.ok(ev[1].durationMs<=15000);
});
test('pre-roll: pending comes before start, at the first voiced frame',()=>{
 const ev=run(createTurnDetector(),[[QUIET,400],[VOICE,600],[QUIET,1200]]);
 assert.deepEqual(ev.map(e=>e.type),['pending','start','end']);
 assert.equal(ev[0].t,420);assert.ok(ev[1].t-ev[0].t>=D.startHoldMs);
});
test('end of speech: the end event carries the LAST voiced frame, before the silence wait (#81 7414709458)',()=>{
 const ev=run(createTurnDetector(),[[QUIET,400],[VOICE,600],[QUIET,1200]]).filter(e=>e.type==='end');
 assert.equal(ev.length,1);
 assert.ok(Number.isFinite(ev[0].lastVoiceAt));
 assert.ok(ev[0].t-ev[0].lastVoiceAt>=D.endSilenceMs,'the measured latency includes the silence wait');
 assert.ok(ev[0].lastVoiceAt>=400&&ev[0].lastVoiceAt<=1000);
});
test('rms',()=>{assert.equal(rms([]),0);assert.ok(Math.abs(rms(new Float32Array([0.5,-0.5]))-0.5)<1e-9);});
let failed=0;for(const [n,f] of tests){try{await f();console.log('ok - '+n);}catch(e){failed++;console.log('not ok - '+n);console.log(e);}}
console.log(failed?failed+' failed':'Hands-free turn detector checks passed ('+tests.length+')');
process.exit(failed?1:0);
