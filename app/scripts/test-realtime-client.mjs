// The Live call's browser side, with a stand-in phone: no network, no paid
// calls. What a real phone does to a call: slow permission, leaving early,
// Wi-Fi to cell, a refused opening, a call that is never answered.
import assert from 'node:assert/strict';
import {createRealtimeTalk} from '../src/features/live/realtimeTalkClient.js';
import {passkeyProblem} from '../src/features/live/ownerPasskeyClient.js';

const tick=(ms=0)=>new Promise(r=>realSetTimeout(r,ms));
const realSetTimeout=globalThis.setTimeout;
function phone({session={status:200,json:{sdp:'x'}},mic=async()=>{},answers=true}={}){
 const p={tracks:[],pcs:[],sent:[],locks:0,bodies:[]};
 // Long waits run 100 times faster.
 globalThis.setTimeout=(f,ms=0,...a)=>realSetTimeout(f,ms/100,...a);
 globalThis.Audio=class{play(){return Promise.resolve();}};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{
  mediaDevices:{getUserMedia:async()=>{await mic();const t={stopped:false,enabled:true,stop(){this.stopped=true;}};p.tracks.push(t);return {getTracks:()=>[t]};}},
  wakeLock:{request:async()=>{p.locks++;return {release:async()=>{p.locks--;}};}}}});
 globalThis.RTCPeerConnection=class{
  constructor(){this.iceGatheringState='complete';this.connectionState='new';p.pcs.push(this);}
  addTrack(){}addEventListener(){}async createOffer(){return {sdp:'o'};}async setLocalDescription(){this.localDescription={sdp:'o'};}
  createDataChannel(){return this.dc={readyState:'open',send:s=>p.sent.push(JSON.parse(s)),close(){this.readyState='closed';}};}
  async setRemoteDescription(){if(answers)p.event({type:'session.started'});}
  close(){this.closed=true;}
 };
 globalThis.fetch=async(_u,o)=>{p.bodies.push(JSON.parse(o.body));return {ok:session.status<400,status:session.status,json:async()=>session.json};};
 p.event=e=>p.pcs.at(-1).dc.onmessage({data:JSON.stringify(e)});
 p.state=s=>{const c=p.pcs.at(-1);c.connectionState=s;c.onconnectionstatechange();};
 return p;
}
const seen=()=>{const s={phases:[],status:[],ended:[]};return {...s,on:{onPhase:x=>s.phases.push(x),onStatus:x=>s.status.push(x),onEnded:x=>s.ended.push(x)}};};
const tests=[];const test=(n,f)=>tests.push([n,f]);

test('leaving while the permission box is up: the microphone is let go and no call is opened',async()=>{
 let allow;const p=phone({mic:()=>new Promise(r=>{allow=r;})});
 const t=createRealtimeTalk();const going=t.start();await tick();t.close();allow();await going;
 assert.equal(p.tracks[0].stopped,true);assert.equal(p.pcs.length,0);assert.equal(p.bodies.length,0);assert.equal(t.isLive(),false);
});
test('a normal call: he opens it, the screen stays awake, and everything is released after',async()=>{
 const p=phone();const t=createRealtimeTalk({speakFirst:true});await t.start();await tick(5);
 assert.deepEqual(p.sent.map(m=>m.type).filter(x=>x==='response.create'),['response.create']);assert.equal(p.locks,1);
 t.close();await tick();assert.equal(p.locks,0);assert.equal(p.tracks[0].stopped,true);assert.equal(p.pcs[0].closed,true);
});
test('on Practice he is given his exact opening line; if it is refused or not spoken, he still opens',async()=>{
 const opening='Want to practice John 1:1, or do you have a question about it?';
 let p=phone();let t=createRealtimeTalk({speakFirst:true,verse:'John 1:1',opening});await t.start();
 assert.equal(p.bodies[0].verse,'John 1:1');
 const line=p.sent.find(m=>m.type==='session.instructions.append');
 assert.ok(line.content.includes(`<say>${opening}</say>`));assert.equal(line.delegation_id,null);
 p.event({type:'session.output_transcript.delta',delta:opening});await tick(80);
 assert.equal(p.sent.some(m=>m.type==='response.create'),false,'spoken: not asked twice');t.close();
 p=phone();t=createRealtimeTalk({speakFirst:true,opening});await t.start();p.event({type:'error',error:{code:'x',client_event_id:'opening'}});
 assert.equal(p.sent.at(-1).type,'response.create');t.close();
 p=phone();t=createRealtimeTalk({speakFirst:true,opening});await t.start();await tick(80);assert.equal(p.sent.at(-1).type,'response.create');t.close();
});
test('near the end he is told to wrap up, the call ends, and the unused time is handed back',async()=>{
 const p=phone({session:{status:200,json:{sdp:'x',sessionId:'live_1',secondsLeft:62}}});const s=seen();const t=createRealtimeTalk(s.on);await t.start();p.event({type:'session.started'});await tick(60);
 assert.ok(p.sent.some(m=>m.type==='session.thinking.append'&&/minute is left/.test(m.content)));assert.equal(t.isLive(),true);
 await tick(720);assert.equal(t.isLive(),false);assert.match(s.ended[0],/all the time for this call/);
 assert.deepEqual(p.bodies.filter(b=>b.sessionId),[{sessionId:'live_1'}],'once');
});
test('out of minutes: said plainly, and no call',async()=>{
 phone({session:{status:429,json:{reason:'minutes'}}});const s=seen();const t=createRealtimeTalk(s.on);await t.start();assert.equal(t.isLive(),false);assert.deepEqual(s.ended,['Your Live time for this month is used up.']);
});
test('moving pages mid-call is a silent hint; if it is refused nothing is shown',async()=>{
 const p=phone();const s=seen();const t=createRealtimeTalk({...s.on,page:'bible',chapter:'John 3'});await t.start();
 assert.equal(p.bodies[0].page,'bible');assert.equal(p.bodies[0].chapter,'John 3');
 t.note('They are now on the home page.');assert.equal(p.sent.at(-1).type,'session.thinking.append');
 const n=s.status.length;p.event({type:'error',error:{code:'x',client_event_id:'where'}});assert.equal(s.status.length,n);assert.equal(t.isLive(),true);t.close();
});
test('Wi-Fi to cell: a short drop keeps the call; a long one ends it and says so',async()=>{
 const p=phone();const s=seen();const t=createRealtimeTalk(s.on);await t.start();
 p.state('disconnected');await tick(20);p.state('connected');await tick(100);assert.equal(t.isLive(),true);
 p.state('disconnected');await tick(100);assert.equal(t.isLive(),false);assert.match(s.ended.at(-1),/Connection lost/);assert.equal(p.tracks[0].stopped,true);
});
test('never answered, or the network fails: it stops, frees the microphone and says so',async()=>{
 let p=phone({answers:false});let s=seen();let t=createRealtimeTalk(s.on);await t.start();await tick(260);
 assert.equal(t.isLive(),false);assert.match(s.ended.at(-1),/didn’t answer/);assert.equal(p.tracks[0].stopped,true);
 p=phone();globalThis.fetch=async()=>{throw new Error('offline');};s=seen();t=createRealtimeTalk(s.on);await t.start();
 assert.equal(t.isLive(),false);assert.equal(s.phases.at(-1),'error');assert.equal(p.tracks[0].stopped,true);
});
test('a device tool that fails still answers him',async()=>{
 const p=phone();const t=createRealtimeTalk({localTools:{names:['get_step'],run:async()=>{throw new Error('x');}}});await t.start();
 p.event({type:'response.event',event:{type:'response.output_item.done',item:{type:'function_call',name:'get_step',call_id:'c1',arguments:'{}'}}});await tick(30);
 assert.deepEqual(p.sent.slice(-2).map(m=>m.type),['response.item.create','response.create']);assert.match(p.sent.at(-2).item.output,/unavailable/);t.close();
});
test('stopping twice stops at once',async()=>{
 phone();const t=createRealtimeTalk();await t.start();t.end();assert.equal(t.isLive(),true);t.end();assert.equal(t.isLive(),false);
});
test('the reason it did not start is said plainly',async()=>{
 for(const [status,json,want] of [[404,{reasons:['branch'],branch:'b'},/not switched on for this link/],[429,{reason:'budget',which:'day'},/Today’s Live budget/],[503,{reason:'budget-check'},/Could not check the Live budget/],[503,{reason:'missing_api_key'},/no OpenAI key/],[403,{},/owner-only/]]){
  phone({session:{status,json}});const s=seen();await createRealtimeTalk(s.on).start();assert.match(s.ended.at(-1),want);
 }
 assert.match(passkeyProblem({reason:'not-enrolled'}),/isn’t set up for this web address/);assert.match(passkeyProblem({name:'NotAllowedError'}),/canceled/);
});
let passed=0;
for(const [n,f] of tests){try{await f();passed++;console.log('ok - '+n);}catch(e){console.log('not ok - '+n);console.error(e);process.exitCode=1;}}
console.log(`Live call checks ${process.exitCode?'FAILED':'passed'} (${passed}/${tests.length})`);
process.exit(process.exitCode||0);
