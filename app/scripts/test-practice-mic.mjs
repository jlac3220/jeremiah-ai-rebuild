// Microphone permission lifecycle for Practice with Jeremiah (#69 7322670638).
// Offline: getUserMedia, tracks, AudioContext and MediaRecorder are mocked.
import assert from 'node:assert/strict';
import {createWebVoiceCapture} from '../src/features/practice/persistentVoice.js';
import {createMicSession,micHelp,watchMicPermission} from '../src/features/practice/micSession.js';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};
const settle=()=>new Promise(r=>setTimeout(r,0));

function fakeBrowser({deny=false}={}){
 const calls=[],tracks=[];let pending=[];
 const mediaDevices={getUserMedia(){
  calls.push(Date.now());
  if(deny)return Promise.reject(Object.assign(new Error('no'),{name:'NotAllowedError'}));
  const track={enabled:true,readyState:'live',muted:false,stop(){this.readyState='ended';}};tracks.push(track);
  const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
  return new Promise(r=>pending.push(()=>r(stream)));
 }};
 class AC{constructor(){this.state='running';}resume(){return Promise.resolve();}close(){this.state='closed';}createMediaStreamSource(){return {connect(){}};}createAnalyser(){return {fftSize:0,getFloatTimeDomainData(){}};}}
 class MR{}
 const grant=async()=>{const p=pending;pending=[];p.forEach(f=>f());await settle();await settle();};
 const createCapture=()=>createWebVoiceCapture({mediaDevices,AudioContextClass:AC,MediaRecorderClass:MR});
 return {calls,tracks,grant,createCapture};
}
function fakeTimers(){
 const timers=new Map();let id=0;
 return {setTimeoutFn:(f)=>{timers.set(++id,f);return id;},clearTimeoutFn:i=>timers.delete(i),fire(){const fs=[...timers.values()];timers.clear();fs.forEach(f=>f());},get count(){return timers.size;}};
}

await test('nothing asks for the microphone until acquire() (home screen never prompts)',async()=>{
 const b=fakeBrowser();createMicSession({createCapture:b.createCapture});await settle();
 assert.equal(b.calls.length,0);
});

await test('repeated taps while the browser is still asking make one request, not two',async()=>{
 const b=fakeBrowser();const m=createMicSession({createCapture:b.createCapture});
 m.acquire({retry:true});m.acquire();m.acquire({retry:true});
 assert.equal(b.calls.length,1);
 await b.grant();assert.equal(m.capture.isLive,true);
});

await test('pause, reading and typing reuse the same stream: disabled, then enabled again, no new request',async()=>{
 const b=fakeBrowser(),t=fakeTimers();const m=createMicSession({createCapture:b.createCapture,...t});
 m.acquire({retry:true});await b.grant();
 for(let i=0;i<3;i++){
  m.suspend();assert.equal(b.tracks[0].enabled,false,'no audio while not listening');
  m.acquire();assert.equal(b.tracks[0].enabled,true);
 }
 assert.equal(b.calls.length,1);assert.equal(t.count,0,'idle release cancelled by resuming');
});

await test('a long pause releases the stream (tracks stopped), and the next voice tap asks again',async()=>{
 const b=fakeBrowser(),t=fakeTimers();const m=createMicSession({createCapture:b.createCapture,...t});
 m.acquire({retry:true});await b.grant();
 m.suspend();t.fire();
 assert.equal(b.tracks[0].readyState,'ended');assert.equal(m.capture,null);
 m.acquire();assert.equal(b.calls.length,2);
});

await test('leaving the session releases at once',async()=>{
 const b=fakeBrowser();const m=createMicSession({createCapture:b.createCapture});
 m.acquire({retry:true});await b.grant();m.release();
 assert.equal(b.tracks[0].readyState,'ended');
});

await test('a stream that ended underneath (call, other app) is replaced on the next tap',async()=>{
 const b=fakeBrowser();const m=createMicSession({createCapture:b.createCapture});
 m.acquire({retry:true});await b.grant();b.tracks[0].readyState='ended';
 m.acquire();assert.equal(b.calls.length,2);
});

await test('after a denial: Resume/next turn never re-ask; only Try voice again does (no retry loop)',async()=>{
 const b=fakeBrowser({deny:true});const m=createMicSession({createCapture:b.createCapture});
 const cap=m.acquire({retry:true});assert.deepEqual(await cap.open(),{error:'not-allowed'});
 m.acquire();m.acquire();await m.capture.open();
 assert.equal(b.calls.length,1);
 m.acquire({retry:true});await settle();assert.equal(b.calls.length,2);
});

await test('Permissions API "denied" skips the request entirely, even on Try voice again',async()=>{
 const b=fakeBrowser();const m=createMicSession({createCapture:b.createCapture,permissionState:()=>'denied'});
 const cap=m.acquire({retry:true});
 assert.deepEqual(await cap.open(),{error:'not-allowed'});
 assert.deepEqual(await cap.recordTurn(),{error:'not-allowed'});
 assert.equal(b.calls.length,0);
});

await test('watchMicPermission reports state and changes without prompting; unsupported is a no-op',async()=>{
 const seen=[];let handler=null;
 const status={state:'prompt',addEventListener:(_,f)=>{handler=f;},removeEventListener(){}};
 const stop=watchMicPermission(s=>seen.push(s),{permissions:{query:()=>Promise.resolve(status)}});
 await settle();status.state='granted';handler();stop();status.state='denied';handler?.();
 assert.deepEqual(seen,['prompt','granted']);
 watchMicPermission(()=>assert.fail(),{permissions:undefined})();
});

await test('help text is platform specific and never promises permanent permission',async()=>{
 const ios=micHelp({ua:'iPhone',standalone:false}),pwa=micHelp({ua:'iPhone',standalone:true}),android=micHelp({ua:'Android',standalone:false}),desk=micHelp({ua:'Windows',standalone:false});
 assert.match(ios,/Website Settings/);assert.match(pwa,/may ask again/);assert.match(android,/Permissions/);assert.match(desk,/Allow/);
 for(const t of [ios,pwa,android,desk])assert.doesNotMatch(t,/never ask|permanent|always/i);
});

console.log(`\n${passed} mic lifecycle tests passed`);
