// Live minutes: counted per person, held a few at a time, given back, and ended by the server.
import assert from 'node:assert/strict';
import {createLiveMinutes,closeWhenOver,GRACE_SECONDS,HOLD_SECONDS,monthOf} from '../server/liveMinutes.mjs';
import {handleLiveTalk} from '../server/liveTalkHandler.mjs';
import {minutesLine} from '../src/features/live/minutesLine.js';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {fakeRedis} from './liveMinutesRedis.mjs';

let t=Date.parse('2026-12-24T18:00:00Z');const now=()=>t,wait=s=>{t+=s*1000;};
const meter=()=>createLiveMinutes({evalFn:fakeRedis(),now});
{// A ten-minute month.
 const m=meter(),limit=600,person='anna',cap=900;
 let h=await m.start({person,limit,cap});assert.deepEqual([h.hold,h.left],[180,600]);await m.open(h,'call_1');
 wait(70);assert.deepEqual(await m.end({person,id:'call_1'}),{ok:true,seconds:70});assert.equal((await m.used(person)).seconds,70,'only what was used');
 assert.deepEqual(await m.end({person,id:'call_1'}),{ok:true,seconds:0});assert.equal((await m.used(person)).seconds,70,'given back once');
 h=await m.start({person,limit,cap});assert.equal(h.left,530);await m.open(h,'call_2');
 assert.equal((await m.more({person:'bob',id:'call_2'})).ok,false,'not on someone else’s call');assert.equal((await m.end({person:'bob',id:'call_2'})).ok,false);
 let x=await m.more({person,id:'call_2'});assert.equal(x.left,530);assert.equal((await m.used(person)).seconds,250,'asking early holds nothing more');
 let left=530;for(let i=0;i<2;i++){wait(180);left-=180;x=await m.more({person,id:'call_2'});assert.deepEqual([x.ok,x.left],[true,left]);}
 assert.equal((await m.used(person)).seconds,600,'never past the limit');
 wait(170);assert.equal(await m.outstayed('call_2'),false);wait(GRACE_SECONDS+1);assert.equal((await m.more({person,id:'call_2'})).ok,false);
 assert.equal(await m.outstayed('call_2'),true);assert.equal(await m.outstayed('call_2'),false,'ended once');
 await assert.rejects(m.start({person,limit,cap}),e=>e.code==='minutes');
 assert.equal((await m.start({person:'bob',limit,cap})).left,600,'each person has their own');
 t=Date.parse('2027-01-01T05:59:00Z');assert.equal(monthOf(t),'2026-12');wait(120);assert.equal(monthOf(t),'2027-01');
 assert.equal((await m.start({person,limit,cap})).left,600,'a new month');
}
{// No limit, and a call made short.
 const m=meter();const h=await m.start({person:'owner',cap:120});assert.deepEqual([h.hold,h.left],[120,120]);await m.open(h,'c_12');wait(119);
 const x=await m.more({person:'owner',id:'c_12'});assert.deepEqual([x.ok,x.left],[true,1]);
 // The page never asks again: the server hangs up.
 const sent=[];class Socket{constructor(u,o){sent.push(u,o.headers.Authorization);setTimeout(()=>this.onopen());}send(s){sent.push(JSON.parse(s));setTimeout(()=>this.onmessage({data:'{"type":"session.closed"}'}));}close(){}}
 const logs=[];await closeWhenOver({minutes:m,id:'c_12',ends:x.ends,key:'k',Socket,now,sleep:async ms=>{t+=ms;},log:o=>logs.push(o)});
 assert.deepEqual(sent,['wss://api.openai.com/v1/live/sessions/c_12/attach','Bearer k',{type:'session.close'}]);assert.equal(logs[0].how,'closed');
 // One that was given more time is left alone.
 const h2=await m.start({person:'owner',cap:900}),e=await m.open(h2,'c_34');wait(HOLD_SECONDS);await m.more({person:'owner',id:'c_34'});
 sent.length=0;await closeWhenOver({minutes:m,id:'c_34',ends:e,key:'k',Socket,now,sleep:async()=>{t+=GRACE_SECONDS*1000+500;}});assert.deepEqual(sent,[]);
}
{// Through the call's own door.
 const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',OPENAI_API_KEY:'k',JEREMIAH_OPENAI_MODEL_FAST:'m'};
 const m=meter(),jobs=[];let up=true;
 const go=async(action,body={},o={})=>{const res={setHeader(){},writeHead(c){this.statusCode=c;},end(b){this.body=JSON.parse(b);}};
  await handleLiveTalk({method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app'},body},res,{env,store:{},isOwnerReq:()=>true,reserve:async()=>{},lessonReserve:async()=>{},service:async(_a,_b,_c,w)=>w(),coaching:{list:async()=>[]},minutes:m,background:p=>{jobs.push(p);p.catch?.(()=>{});},Socket:class{constructor(){setTimeout(()=>this.onerror());}close(){}},
   fetcher:async()=>up?Response.json({transport:{sdp:'a'},session:{id:'live_9'}}):Response.json({error:{code:'x'}},{status:500}),...o});return {s:res.statusCode,b:res.body};};
 const sdp='v=0\r\nm=audio 9\r\nm=application 9\r\n';
 up=false;assert.equal((await go('talk-session',{sdp})).s,502);assert.equal((await m.used('owner')).seconds,0,'a call that never opened costs nothing');up=true;
 let r=await go('talk-session',{sdp,short:true});assert.equal(r.s,200);assert.deepEqual([r.b.sessionId,r.b.secondsLeft],['live_9',120]);assert.equal(jobs.length,1,'watched');
 wait(100);r=await go('talk-extend',{sessionId:'live_9'});assert.deepEqual([r.s,r.b.secondsLeft],[200,20]);
 wait(5);r=await go('talk-end',{sessionId:'live_9'});assert.equal(r.b.seconds,105);assert.equal((await go('talk-extend',{sessionId:'live_9'})).b.reason,'call-over');
 r=await go('talk-minutes');assert.deepEqual([r.b.seconds,r.b.calls,r.b.limit],[105,1,null]);
 assert.equal((await go('talk-minutes',{},{isOwnerReq:()=>false})).s,403);
 assert.equal((await go('talk-session',{sdp},{minutes:{...m,start:async()=>{throw Object.assign(new Error('x'),{code:'minutes'});}}})).b.reason,'minutes');
 assert.equal((await go('talk-session',{sdp},{minutes:{...m,open:async()=>{throw new Error('x');}}})).s,503,'a call that cannot be counted is not left running');
}
assert.equal(minutesLine({seconds:61,calls:1}),'2 minutes of Live this month, in 1 call');assert.equal(minutesLine({seconds:541,calls:3,limit:600}),'0 minutes of Live left this month');
console.log('Live minutes: all checks passed.');
process.exit(0);
