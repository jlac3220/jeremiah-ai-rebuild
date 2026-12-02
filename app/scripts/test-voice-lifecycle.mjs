// Microphone lifecycle regression tests for the Classroom speech hook
// (Codex review #81 7358541243, findings 1-7). Drives the REAL
// useSpeechDictation hook under an in-memory hooks runtime
// (scripts/lib/hookRuntime.mjs) with a scripted SpeechRecognition,
// getUserMedia and fake timers. Offline: no browser, network or paid call.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {mock} from 'node:test';
import fs from 'node:fs';

register('./lib/reactStubLoader.mjs',import.meta.url);
// Preview-like browser speech, as on the Vercel preview the owner tests.
globalThis.__OG1_BROWSER_SPEECH_DEFAULT__=true;

// ---- Scripted browser -------------------------------------------------------
const instances=[];
class FakeRecognition{
 constructor(){this.started=0;this.stopped=0;this.aborted=0;instances.push(this);}
 start(){if(FakeRecognition.throwOnStart)throw new Error('InvalidStateError');this.started++;}
 stop(){this.stopped++;}
 abort(){this.aborted++;}
 // Browser-side event delivery: whatever handler is attached at that moment.
 fire(name,event={}){this['on'+name]?.(event);}
 say(finalText,pending=''){
  const results=[];
  if(finalText)results.push(Object.assign([{transcript:finalText}],{isFinal:true}));
  if(pending)results.push(Object.assign([{transcript:pending}],{isFinal:false}));
  this.fire('result',{results});
 }
}
let gum=null,permissionState='prompt';const tracks=[];
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const docListeners=new Map();
globalThis.window={SpeechRecognition:FakeRecognition,isSecureContext:true,matchMedia:()=>({matches:false})};
globalThis.document={visibilityState:'visible',addEventListener:(t,f)=>docListeners.set(t,f),removeEventListener:t=>docListeners.delete(t),getElementById:()=>null};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{
 permissions:{query:async()=>({state:permissionState})},
 mediaDevices:{getUserMedia:()=>{gum=deferred();return gum.promise;}},
}});
const grantStream=()=>{const track={stopped:false,stop(){this.stopped=true;}};tracks.push(track);gum.resolve({getTracks:()=>[track]});};

mock.timers.enable({apis:['setTimeout','setInterval','Date'],now:Date.UTC(2026,11,2)});
const flush=async()=>{for(let i=0;i<6;i++)await new Promise(r=>setImmediate(r));};
const tick=async ms=>{mock.timers.tick(ms);await flush();};

const {renderHook}=await import('./lib/hookRuntime.mjs');
const speechModule=await import('../src/features/classroom/useSpeechDictation.js');
const {default:useSpeechDictation,RESUME_READY_TIMEOUT_MS,START_TIMEOUT_MS,READY_TIMEOUT_MS,resetPageMicGrant}=speechModule;
const {DISCUSSION_TURN}=await import('../src/shared/voice/turnTaking.js');
const {buildFlags}=await import('../buildFlags.mjs');
const policy=await import('../src/features/classroom/classroomVoicePolicy.js');

function mount({value='',turn=DISCUSSION_TURN,disabled=false}={}){
 const takes=[],issues=[];
 const state={value};
 const view=renderHook(props=>useSpeechDictation({value:state.value,onChange:text=>{state.value=text;},disabled:props.disabled,turn:props.turn,
  onTake:take=>takes.push(take),onIssue:kind=>issues.push(kind)}),{turn,disabled});
 return {view,state,takes,issues,get s(){return view.result;}};
}
async function ready(t){await flush();assert.equal(t.s.mode,'browser-service');}
// Starts with permission already granted (no preflight prompt).
async function startGranted(t,options){
 permissionState='granted';
 const started=t.s.start(options);await flush();
 assert.equal(await started,true);
 return instances.at(-1);
}

let passed=0;
const tests=[];
const test=(name,fn)=>tests.push([name,fn]);
const reset=()=>{instances.length=0;tracks.length=0;gum=null;permissionState='prompt';resetPageMicGrant();FakeRecognition.throwOnStart=false;docListeners.clear();globalThis.document.visibilityState='visible';};

// ---- Finding 1: leaving an active discussion cannot restart the microphone --
test('F1 unmount during an active discussion detaches handlers before abort; no resume, no timers, flush released',async()=>{
 const t=mount();await ready(t);
 const r=await startGranted(t);
 r.fire('audiostart');r.say('God is one');await flush();
 assert.equal(t.s.status,'listening');
 const lateEnd=r.onend;// the browser may still deliver the handler it captured
 let flushed=false;t.s.stopAndFlush().then(()=>{flushed=true;});await flush();
 t.view.unmount();await flush();
 assert.equal(r.aborted,1);
 assert.equal(r.onend,null,'handlers detached before abort');
 lateEnd?.();r.fire('end');await tick(10_000);
 assert.equal(instances.length,1,'no recognizer created for the unmounted workspace');
 assert.equal(flushed,true,'pending flush resolved during teardown');
});

// ---- Finding 2: a pending start is cancelled by typing/Check/leave/hide ------
for(const [label,cancel] of [
 ['typing/Check (stopAndFlush)',async t=>{await t.s.stopAndFlush();}],
 ['Done/stop',async t=>{t.s.stop();}],
 ['leaving (unmount)',async t=>{t.view.unmount();}],
 ['hiding the page',async ()=>{globalThis.document.visibilityState='hidden';docListeners.get('visibilitychange')();}],
 ['disabling',async t=>{t.view.rerender({disabled:true});}],
]){
 test(`F2 a start awaiting permission never opens a recognizer after ${label}`,async()=>{
  const t=mount();await ready(t);
  const started=t.s.start();await flush();
  assert.equal(t.s.status,'permission');
  assert.equal(t.s.isRecording(),true,'a pending start counts as recording for Check interception');
  assert.equal(await t.s.start(),false,'concurrent start rejected');
  await cancel(t);await flush();
  grantStream();await flush();await tick(1000);
  assert.equal(await started,false);
  assert.equal(instances.length,0,'no recognizer after cancellation');
  assert.equal(tracks.every(track=>track.stopped),true,'late preflight tracks are stopped');
  if(t.view.mounted)assert.equal(t.s.status,'idle');
 });
}
test('F2 a start that is not cancelled still opens the recognizer once (no regression)',async()=>{
 const t=mount();await ready(t);
 const started=t.s.start();await flush();grantStream();await flush();await tick(250);
 assert.equal(await started,true);assert.equal(instances.length,1);assert.equal(t.s.status,'starting');
});

// ---- Finding 3: the preview-only flag has its own build gate ----------------
test('F3 discussion voice gate is independent of browser speech; production never enables it',async()=>{
 assert.equal(buildFlags({VITE_OG1_BROWSER_SPEECH:'true',VERCEL_ENV:'production'}).discussionVoicePreview,false);
 assert.equal(buildFlags({VITE_OG1_BROWSER_SPEECH:'true'}).discussionVoicePreview,false,'production-style build with browser speech on');
 assert.equal(buildFlags({VITE_OG1_BROWSER_SPEECH:'true'}).browserSpeechByDefault,true,'browser speech setting unchanged');
 assert.equal(buildFlags({VERCEL_ENV:'preview'}).discussionVoicePreview,true);
 assert.equal(buildFlags({VERCEL_ENV:'preview',VITE_OG1_EVALUATION:'true'}).discussionVoicePreview,false,'never the pilot build');
 assert.equal(buildFlags({VERCEL_ENV:'production',VITE_DISCUSSION_VOICE_PREVIEW:'true'}).discussionVoicePreview,false);
 // This process has browser speech ON by default, yet the discussion flag stays off.
 assert.equal(speechModule.BROWSER_SPEECH_BY_DEFAULT,true);
 assert.equal(policy.DISCUSSION_VOICE_PREVIEW_BUILD,false);
 assert.equal(policy.discussionVoiceEnabled({search:'?discussionVoice=1',session:null}),false);
 const cfg=fs.readFileSync(new URL('../vite.config.js',import.meta.url),'utf8');
 assert.match(cfg,/__DISCUSSION_VOICE_PREVIEW__: JSON\.stringify\(discussionVoicePreview\)/);
 assert.doesNotMatch(fs.readFileSync(new URL('../src/features/classroom/classroomVoicePolicy.js',import.meta.url),'utf8'),/BROWSER_SPEECH_BY_DEFAULT/);
});

// ---- Finding 4: resume needs real audio evidence, and is bounded -----------
test('F4 a resumed recognizer that emits only onstart is not "Listening"; the watchdog ends the turn with words kept',async()=>{
 const t=mount();await ready(t);
 const r=await startGranted(t);
 r.fire('start');r.fire('audiostart');r.say('The Lord our God');await tick(3000);
 const elapsedBefore=t.s.elapsed;
 r.fire('end');await flush();
 const r2=instances.at(-1);assert.notEqual(r2,r,'resumed with a fresh recognizer');
 assert.equal(t.s.status,'resuming');assert.equal(t.s.ready,false);
 r2.fire('start');await flush();
 assert.equal(t.s.status,'resuming','onstart alone is not readiness');
 await tick(RESUME_READY_TIMEOUT_MS+10);
 assert.equal(r2.aborted,1);
 assert.equal(t.s.status,'reviewing');assert.equal(t.s.stalled,true);
 assert.equal(t.state.value,'The Lord our God','transcript retained');
 assert.equal(t.takes.length,1);
 assert.ok(elapsedBefore>=2);
});
test('F4 a replacement that emits nothing is bounded too; one with audio continues the same turn clock',async()=>{
 let t=mount();await ready(t);
 let r=await startGranted(t);r.fire('audiostart');r.say('one');r.fire('end');await flush();
 assert.equal(t.s.status,'resuming');
 await tick(RESUME_READY_TIMEOUT_MS+10);
 assert.equal(t.s.status,'reviewing');assert.equal(instances.length,2);
 t.view.unmount();reset();
 t=mount();await ready(t);
 r=await startGranted(t);r.fire('audiostart');r.say('Hear O Israel');await tick(4000);
 r.fire('end');await flush();
 const r2=instances.at(-1);r2.fire('audiostart');await tick(1000);
 assert.equal(t.s.status,'listening');assert.ok(t.s.elapsed>=5,'turn clock kept across recognizers');
});
test('F4 a first recognizer that never fires onstart cannot hang in "starting"',async()=>{
 const t=mount({turn:null});await ready(t);
 await startGranted(t);
 assert.equal(t.s.status,'starting');
 await tick(START_TIMEOUT_MS+10);// silent retry
 assert.equal(instances.length,2);
 await tick(START_TIMEOUT_MS+10);
 assert.equal(t.s.status,'idle');assert.equal(t.s.notReady,true);
});
test('F4 the original first-tap watchdog after onstart is unchanged',async()=>{
 const t=mount({turn:null});await ready(t);
 const r=await startGranted(t);r.fire('start');await tick(READY_TIMEOUT_MS+10);
 assert.equal(r.aborted,1);assert.equal(instances.length,2,'one silent retry');
});

// ---- Finding 5: Done keeps words spoken before the tap (discussion) ---------
test('F5 discussion: a final result delivered after Done is kept and shown for review',async()=>{
 const t=mount();await ready(t);
 const r=await startGranted(t);r.fire('audiostart');await flush();
 t.s.stop();await flush();
 assert.equal(t.s.status,'processing');
 r.say('because the Lord is one');r.fire('end');await flush();
 assert.equal(t.state.value,'Because the Lord is one');
 assert.equal(t.s.status,'reviewing','reviewed before any Check');
});
test('F5 recall/default path still drops words added after Stop (unchanged)',async()=>{
 const t=mount({turn:null});await ready(t);
 const r=await startGranted(t);r.fire('audiostart');r.say('Hear O Israel');await flush();
 t.s.stop();r.say('Hear O Israel the Lord');r.fire('end');await flush();
 assert.equal(t.state.value,'Hear O Israel');
});

// ---- Finding 6: a failed resumed Re-record keeps the previous answer --------
test('F6 Re-record: denial of the replacement recognizer restores the previous answer and records no take',async()=>{
 const t=mount({value:'My earlier answer.'});await ready(t);
 const r=await startGranted(t,{fresh:true});
 r.fire('audiostart');r.say('a partial new');await flush();
 assert.equal(t.state.value,'A partial new');
 r.fire('end');await flush();
 const r2=instances.at(-1);
 r2.fire('error',{error:'not-allowed'});r2.fire('end');await flush();
 assert.equal(t.state.value,'My earlier answer.');
 assert.equal(t.takes.length,0,'take history published only after success');
 assert.equal(t.s.recovered,true);
});
test('F6 Re-record: a replacement that cannot start also restores',async()=>{
 const t=mount({value:'Kept.'});await ready(t);
 const r=await startGranted(t,{fresh:true});
 r.fire('audiostart');r.say('new words');FakeRecognition.throwOnStart=true;r.fire('end');await flush();
 assert.equal(t.state.value,'Kept.');assert.equal(t.takes.length,0);
});
test('F6 Re-record that succeeds across segments publishes every take at the end',async()=>{
 const t=mount({value:'Old.'});await ready(t);
 const r=await startGranted(t,{fresh:true});
 r.fire('audiostart');r.say('first part');r.fire('end');await flush();
 assert.equal(t.takes.length,0,'not yet');
 const r2=instances.at(-1);r2.fire('audiostart');r2.say('second part');t.s.stop();r2.fire('end');await flush();
 assert.equal(t.state.value,'First part second part');
 assert.equal(t.takes.length,2);assert.equal(t.s.status,'reviewing');
});

// ---- Finding 7: setup card only where native recognition exists -------------
test('F7 the first-use setup card is offered only on a native recognition path',async()=>{
 const base={discussion:true,listening:false,setup:null,permission:'prompt'};
 assert.equal(policy.shouldOfferMicSetup({...base,mode:'browser-service'}),true);
 assert.equal(policy.shouldOfferMicSetup({...base,mode:'on-device'}),true);
 assert.equal(policy.shouldOfferMicSetup({...base,mode:'keyboard'}),false,'keyboard dictation keeps its first-tap hint');
 assert.equal(policy.shouldOfferMicSetup({...base,mode:'on-device-unknown'}),false);
 assert.equal(policy.shouldOfferMicSetup({...base,mode:'browser-service',discussion:false}),false);
 assert.equal(policy.shouldOfferMicSetup({...base,mode:'browser-service',listening:true}),false);
 assert.equal(policy.shouldOfferMicSetup({...base,mode:'browser-service',setup:{done:true}}),false);
 const ws=fs.readFileSync(new URL('../src/features/classroom/OG1ResponseWorkspace.jsx',import.meta.url),'utf8');
 assert.match(ws,/shouldOfferMicSetup\(\{discussion,mode:speech\.mode/);
});

for(const [name,fn] of tests){reset();await fn();passed++;console.log('ok -',name);}
mock.timers.reset();
console.log(`Voice lifecycle tests passed (${passed})`);
