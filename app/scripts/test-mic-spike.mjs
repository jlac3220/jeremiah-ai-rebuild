// Persistent-mic spike: offline tests of the pure logic. No network, no mic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FRAME_MS,DEFAULTS,rmsOf,toDb,parseSpikeFlags,createEndpointer,turnVerdict,overallVerdict,formatReport} from '../public/mic-spike/spikeCore.js';

let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('ok -',name);};
const feed=(ep,db,ms)=>{let r=null;for(let t=0;t<ms;t+=FRAME_MS){r=ep.push(db);if(r)break;}return r;};
const QUIET=-70,SPEECH=-30;

test('rms and dB',()=>{
 assert.equal(rmsOf(new Float32Array(0)),0);
 assert.equal(toDb(0),-120);
 assert.equal(Math.round(toDb(rmsOf(Float32Array.from([1,-1,1,-1])))),0);
 assert.equal(Math.round(toDb(0.01)),-40);
});
test('flags: defaults, clamping and play mode',()=>{
 assert.deepEqual(parseSpikeFlags(''),{turns:3,play:'element'});
 assert.deepEqual(parseSpikeFlags('?turns=9&play=webaudio'),{turns:6,play:'webaudio'});
 assert.deepEqual(parseSpikeFlags('?turns=0&play=x'),{turns:1,play:'element'});
});
test('silent thinking up to the wait window is allowed, then no-speech',()=>{
 const ep=createEndpointer();
 assert.equal(feed(ep,QUIET,DEFAULTS.waitMs-FRAME_MS),null,'7.95 s of thinking does not end the turn');
 assert.equal(feed(ep,QUIET,FRAME_MS),'no-speech');
});
test('late start after thinking still counts and is not cut off',()=>{
 const ep=createEndpointer();
 feed(ep,QUIET,6000);
 assert.equal(feed(ep,SPEECH,4000),null);
 assert.equal(ep.stats().firstSpeechMs,6050);
});
test('pauses shorter than the hang never end an answer in progress',()=>{
 const ep=createEndpointer();
 feed(ep,QUIET,500);
 for(let k=0;k<5;k++){assert.equal(feed(ep,SPEECH,1500),null);assert.equal(feed(ep,QUIET,DEFAULTS.hangMs-FRAME_MS),null,'pause '+k);}
 assert.equal(feed(ep,QUIET,FRAME_MS),'hang','a full hang of silence ends it');
 assert.equal(ep.stats().speechMs,7500);
});
test('continuous speech runs to the hard cap, never earlier',()=>{
 const ep=createEndpointer();
 assert.equal(feed(ep,SPEECH,DEFAULTS.maxMs-FRAME_MS),null);
 assert.equal(feed(ep,SPEECH,FRAME_MS),'cap');
});
test('a brief click does not count as an answer',()=>{
 const ep=createEndpointer();
 feed(ep,QUIET,1000);feed(ep,SPEECH,100);
 assert.equal(feed(ep,QUIET,3000),null,'under minSpeech, hang does not apply');
 assert.equal(turnVerdict(ep.stats()),'silent');
});
test('speaking immediately cannot raise the threshold above -38 dB',()=>{
 const ep=createEndpointer();
 feed(ep,-20,2000);
 assert.ok(ep.stats().thresholdDb<=-38);
 assert.equal(turnVerdict(ep.stats()),'live');
});
test('noise floor raises the threshold in a noisy room',()=>{
 const ep=createEndpointer();
 feed(ep,-45,300);
 assert.equal(ep.stats().thresholdDb,-38);
 feed(ep,-45,1000);
 assert.equal(ep.stats().speechMs,0,'steady room noise is not speech');
});
test('Done tap ends the turn and keeps the stats',()=>{
 const ep=createEndpointer();feed(ep,SPEECH,1000);
 assert.equal(ep.finish('done-tap'),'done-tap');
 assert.equal(ep.push(SPEECH),'done-tap');
 assert.equal(ep.stats().end,'done-tap');
});
test('overall verdicts',()=>{
 const T=v=>({verdict:v,stats:{}});
 assert.equal(overallVerdict([]),'NO-RUN');
 assert.equal(overallVerdict([T('live'),T('live'),T('live')]),'PASS-MIC-STAYS-LIVE');
 assert.equal(overallVerdict([T('live'),T('silent'),T('silent')]),'FAIL-MIC-DIES-AFTER-PLAYBACK');
 assert.equal(overallVerdict([T('live'),T('silent'),T('live')]),'MIXED');
 assert.equal(overallVerdict([T('silent'),T('live')]),'INCONCLUSIVE-TURN1-SILENT');
});
test('report carries levels and timings only',()=>{
 const ep=createEndpointer();feed(ep,QUIET,300);feed(ep,SPEECH,1000);ep.finish();
 const r=formatReport({flags:{turns:1,play:'element'},ua:'UA',events:['mic open @5'],turns:[{stats:ep.stats(),verdict:'live',clipPeakDb:-60,recBytes:1234,recMs:1300,recPeakDb:-29}]});
 assert.match(r,/^mic-spike v1 turns=1 play=element/);
 assert.match(r,/#1 live end=done-tap .*rec=1234B\/1300ms recPeak=-29dB/);
 assert.match(r,/verdict: INCONCLUSIVE-ONE-TURN/);
});
test('page: consent gate, no upload, release controls, pilot host redirected',()=>{
 const html=fs.readFileSync(new URL('../public/mic-spike.html',import.meta.url),'utf8');
 assert.match(html,/id="consent" type="checkbox"/);
 assert.match(html,/I am an adult \(18\+\)/);
 assert.match(html,/Stop and release/);
 assert.match(html,/getTracks\(\)\.forEach\(t=>t\.stop\(\)\)/);
 assert.match(html,/pagehide/);
 const fetches=[...html.matchAll(/fetch\(([^)]*)\)/g)].map(m=>m[1]);
 assert.deepEqual(fetches,["'/practice-audio/manifest.json',{cache:'no-cache'}",'url'],'only the manifest and static clips are fetched');
 assert.doesNotMatch(html,/method:\s*['"]POST|XMLHttpRequest|sendBeacon|WebSocket|\/api\//);
 const vercel=JSON.parse(fs.readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.ok(vercel.redirects.some(r=>r.source==='/mic-spike.html'&&r.has?.[0]?.value==='pilot.jeremiah.app'));
});
console.log(passed+' passed');
