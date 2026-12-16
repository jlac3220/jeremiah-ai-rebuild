// Real-Lua checks for the durable shared state (voice/durableState.mjs)
// added by consolidated correction #81 7386177674 (Codex #97 7385937288,
// #99 7386152850). Runs ONLY against a THROWAWAY local redis-server on a
// random localhost port with persistence off; skipped (not failed) when
// redis-server is not installed. No network beyond 127.0.0.1, no paid call.
// Run from app/: node prototypes/jeremiah-live/test-durable.mjs
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {respClient} from './testRespClient.mjs';
import * as DS from './voice/durableState.mjs';
import {speechLockTwin} from './testSpeechLockTwin.mjs';
import {createSessionProgress,readVoiceRejected,writeVoiceRejected} from './voice/durableState.mjs';
import {LIMIT_SCRIPT} from '../../server/pilotSecurity.mjs';
import {VOICE_LEDGER} from './voice/voiceLedger.mjs';
import {authorizePaidBench} from './latency/realHarness.mjs';
import {VOICE_PAID_APPROVAL} from './voice/paidApproval.mjs';

let passed=0;const tests=[];const test=(n,f)=>tests.push([n,f]);

async function withRedis(fn){
 if(spawnSync('redis-server',['--version']).status!==0)return 'skip';
 const port=20000+Math.floor(Math.random()*20000);
 const srv=spawn('redis-server',['--port',String(port),'--bind','127.0.0.1','--save','','--appendonly','no','--protected-mode','yes'],{stdio:'ignore'});
 try{
  let c;for(let i=0;i<50;i++){try{c=respClient(port);await c.ready;break;}catch{c=null;await new Promise(r=>setTimeout(r,100));}}
  assert.ok(c,'redis-server started');
  // Two independent connections = two "instances" sharing one Redis.
  const c2=respClient(port);await c2.ready;
  const mk=conn=>async(script,keys,args)=>{const r=await conn.cmd(['EVAL',script,keys.length,...keys,...args]);if(r&&r.error)throw new Error(r.error);return r;};
  try{await fn(mk(c),mk(c2),c);}finally{c.close();c2.close();}
 }finally{srv.kill('SIGKILL');}
}

test('session progression CAS (real Lua): rollback and forks refused across instances; release only undoes its own claim',()=>withRedis(async(evalA,evalB,raw)=>{
 const A=createSessionProgress({evalFn:evalA}),B=createSessionProgress({evalFn:evalB});
 await A.open('lv_1');
 await assert.rejects(B.open('lv_1'),e=>e.code==='redis_session_collision','ids are never reused');
 assert.equal(await A.claim('lv_1',{lastDecided:0,turnId:1}),'claimed');
 assert.equal(await B.claim('lv_1',{lastDecided:1,turnId:2}),'claimed','the latest token continues on another instance');
 assert.equal(await A.claim('lv_1',{lastDecided:1,turnId:3}),'stale','an older token (lastDecided 1) is refused: no rollback');
 assert.equal(await A.claim('lv_unknown',{lastDecided:0,turnId:1}),'unknown');
 // 20 concurrent requests from the SAME token on two instances: exactly one wins.
 const res=await Promise.all([...Array(20)].map((_,i)=>(i%2?A:B).claim('lv_1',{lastDecided:2,turnId:3+i})));
 assert.equal(res.filter(x=>x==='claimed').length,1);
 const won=3+res.indexOf('claimed');
 // Release only applies to the claimed turn (compare-and-set).
 await B.release('lv_1',{turnId:999,lastDecided:2});
 assert.equal(await A.claim('lv_1',{lastDecided:2,turnId:50}),'stale','a foreign release changed nothing');
 await B.release('lv_1',{turnId:won,lastDecided:2});
 assert.equal(await A.claim('lv_1',{lastDecided:2,turnId:won}),'claimed','after its own release the same token may retry');
 const ttl=await raw.cmd(['TTL',DS.DURABLE_KEYS.session('lv_1')]);assert.ok(ttl>0&&ttl<=7200,'sessions expire');
}));
test('voice-rejection marker (real Lua): written by one instance, read by another; unreachable Redis reads as unknown',()=>withRedis(async(evalA,evalB)=>{
 assert.equal(await readVoiceRejected(evalB,'marin'),'clear');
 await writeVoiceRejected(evalA,'marin');
 assert.equal(await readVoiceRejected(evalB,'marin'),'rejected');
 assert.equal(await readVoiceRejected(async()=>{throw new Error('down');},'marin'),'unknown');
}));
test('benchmark turns and shared cap (real Lua): durable per approval identity, atomic under concurrency, excess recorded',()=>withRedis(async(evalA,evalB,raw)=>{
 const key=DS.DURABLE_KEYS.benchTurns('abc');
 const turns=await Promise.all([...Array(12)].map((_,i)=>(i%2?evalA:evalB)(DS.BENCH_TURN,[key],[5,VOICE_LEDGER.ttlSeconds])));
 assert.equal(turns.filter(n=>Number(n)>0).length,5,'exactly the cap, even concurrently');
 assert.equal(Number(await evalA(DS.BENCH_TURN,[key],[5,VOICE_LEDGER.ttlSeconds])),0,'a replayed approval continues the same count');
 // Shared $3 ledger: 30 concurrent $0.25 reservations -> exactly 12 fit.
 const res=await Promise.all([...Array(30)].map((_,i)=>(i%2?evalA:evalB)(LIMIT_SCRIPT,[DS.DURABLE_KEYS.attempts,DS.DURABLE_KEYS.micros],[1500,VOICE_LEDGER.ttlSeconds,1,300*10000,VOICE_LEDGER.ttlSeconds,250_000])));
 assert.equal(res.filter(x=>Number(x)===0).length,12);
 assert.equal(Number(await raw.cmd(['GET',DS.DURABLE_KEYS.micros])),3_000_000);
 // Reconciled excess is recorded even above the cap (money already spent).
 await evalA(DS.LEDGER_ADD,[DS.DURABLE_KEYS.micros],[7]);
 assert.equal(Number(await raw.cmd(['GET',DS.DURABLE_KEYS.micros])),3_000_007);
 // The paid harness on the real Lua: a run context built from a test approval
 // uses these same keys; once the cap is passed nothing more is reserved.
 const approval={...VOICE_PAID_APPROVAL,approved:true,approvalRef:'#81 7399999999',approvedBy:'owner',expiresAt:'2026-12-20T00:00:00Z',voice:'onyx',voiceVerified:true,voiceEvidence:'t',
  models:{...VOICE_PAID_APPROVAL.models,tts:'tts-1',teacher:'t-model'},pricing:{'whisper-1':{transcriptionUsdPerMinute:0.006},'tts-1':{usdPerMillionChars:15},'t-model':{inputUsdPerMillion:0.4,outputUsdPerMillion:1.6}},pricingEvidence:'t',benchmark:{approved:true,maxTurns:120}};
 const ctx=authorizePaidBench({approval,env:{JEREMIAH_LIVE_LATENCY_PAID:'true',OPENAI_API_KEY:'k'},now:()=>Date.parse('2026-12-03T18:00:00Z'),evalFn:evalA});
 await assert.rejects(ctx.ledger.reserve(1,'tts'),e=>e.blockers?.[0]==='shared-cap-reached');
 const keys=await raw.cmd(['KEYS','*']);assert.ok(keys.every(k=>k.startsWith(VOICE_LEDGER.prefix)),'only live-voice keys were written');
}));

// Codex #105 7388161206 findings 2-4: the speech-lock scripts on REAL Lua,
// and the JS twin used by the in-memory doubles gives the same answers.
test('speech lock (real Lua): marker/lock checked before any charge; atomic finish; owner compare-and-delete; twin parity',()=>withRedis(async(evalA,evalB,raw)=>{
 const kv=new Map();const twin=async(s,k,a)=>speechLockTwin(kv,s,k,a);
 const keys=v=>[DS.DURABLE_KEYS.attempts,DS.DURABLE_KEYS.micros,DS.DURABLE_KEYS.voiceRejected(v),DS.DURABLE_KEYS.speechLock(v),DS.DURABLE_KEYS.speechRecovery(v)];
 const args=(nonce,now,micros=50_000,cap=3_000_000)=>[1500,VOICE_LEDGER.ttlSeconds,1,cap,VOICE_LEDGER.ttlSeconds,micros,nonce,now,DS.SPEECH_LOCK_STALE_MS,DS.SPEECH_SEND_WINDOW_MS];
 const both=async(script,k,a)=>{const [x,y]=[await evalA(script,k,a),await twin(script,k,a)];assert.equal(String(x),String(y),'twin parity: '+a.join(','));return String(x);};
 const N1='11111111-1111-4111-8111-111111111111',N2='22222222-2222-4222-8222-222222222222';
 assert.equal(await both(DS.SPEECH_RESERVE,keys('marin'),args(N1,1000)),'ok');
 assert.equal(await both(DS.SPEECH_RESERVE,keys('marin'),args(N2,2000)),'busy','another request holds the lock');
 assert.equal(await both(DS.SPEECH_RESERVE,keys('marin'),args(N2,1000+DS.SPEECH_LOCK_STALE_MS)),'unconfirmed');
 assert.equal(await both(DS.SPEECH_RESERVE,keys('marin'),args(N1,3000)),'ok','the holder may retry');
 assert.equal(Number(await raw.cmd(['GET',DS.DURABLE_KEYS.attempts])),2,'busy/unconfirmed charged nothing');
 assert.equal(await both(DS.SPEECH_FINISH,[DS.DURABLE_KEYS.voiceRejected('marin'),DS.DURABLE_KEYS.speechLock('marin')],[N2,'released',VOICE_LEDGER.ttlSeconds]),'not-owner');
 assert.equal(await both(DS.SPEECH_FINISH,[DS.DURABLE_KEYS.voiceRejected('marin'),DS.DURABLE_KEYS.speechLock('marin')],[N1,'rejected',VOICE_LEDGER.ttlSeconds]),'rejected-recorded');
 assert.equal(await raw.cmd(['GET',DS.DURABLE_KEYS.speechLock('marin')]),null,'released with the marker, atomically');
 assert.equal(await both(DS.SPEECH_RESERVE,keys('marin'),args(N2,4000)),'rejected');
 assert.equal(Number(await raw.cmd(['GET',DS.DURABLE_KEYS.attempts])),2,'a rejected voice is never charged');
 // Ceiling: no charge and no lock.
 assert.equal(await both(DS.SPEECH_RESERVE,keys('cedar'),args(N1,1,4_000_000)),'ceiling');
 assert.equal(await raw.cmd(['GET',DS.DURABLE_KEYS.speechLock('cedar')]),null);
 // Concurrency: 10 requests on two connections, exactly one takes the lock.
 const out=await Promise.all([...Array(10)].map((_,i)=>(i%2?evalA:evalB)(DS.SPEECH_RESERVE,keys('sage'),args('0000000'+i+'-0000-4000-8000-000000000000',5000))));
 assert.equal(out.filter(x=>x==='ok').length,1);assert.equal(out.filter(x=>x==='busy').length,9);
 // Offline owner recovery (Codex #107 F3/F4): recovery mode, exact value,
 // and a lock past the stale age; bumps the epoch. Twin parity throughout.
 const v=await raw.cmd(['GET',DS.DURABLE_KEYS.speechLock('sage')]);
 kv.set(DS.DURABLE_KEYS.speechLock('sage'),v);
 const rk=['sage'].flatMap(x=>[DS.DURABLE_KEYS.speechLock(x),DS.DURABLE_KEYS.voiceRejected(x),DS.DURABLE_KEYS.speechRecovery(x),DS.DURABLE_KEYS.speechEpoch(x)]);
 const stale=5000+DS.SPEECH_LOCK_STALE_MS;
 assert.equal(await both(DS.SPEECH_RECOVER,rk,[v,stale,DS.SPEECH_LOCK_STALE_MS]),'not-in-recovery');
 await both(DS.SPEECH_RECOVERY_BEGIN,[DS.DURABLE_KEYS.speechRecovery('sage')],['#81 test']);
 assert.equal(await both(DS.SPEECH_RESERVE,keys('sage'),args(N1,stale+1)),'recovering','recovery mode refuses before any charge');
 assert.equal(await both(DS.SPEECH_RECOVER,rk,['x|1',stale,DS.SPEECH_LOCK_STALE_MS]),'mismatch');
 assert.equal(await both(DS.SPEECH_RECOVER,rk,[v,stale-1,DS.SPEECH_LOCK_STALE_MS]),'active','a lock younger than stale may still be in flight');
 assert.equal(await raw.cmd(['GET',DS.DURABLE_KEYS.speechLock('sage')]),v);
 assert.equal(await both(DS.SPEECH_RECOVER,rk,[v,stale,DS.SPEECH_LOCK_STALE_MS]),'recovered');
 assert.equal(await raw.cmd(['GET',DS.DURABLE_KEYS.speechLock('sage')]),null);
 assert.equal(Number(await raw.cmd(['GET',DS.DURABLE_KEYS.speechEpoch('sage')])),1);assert.equal(await DS.readSpeechEpoch(evalA,'sage'),1);
 assert.equal(String(await both(DS.SPEECH_RECOVERY_END,[DS.DURABLE_KEYS.speechRecovery('sage')],[])),'1');
 // The holder's send window: a retry after it is refused, no charge, lock kept.
 const before=Number(await raw.cmd(['GET',DS.DURABLE_KEYS.attempts]));
 assert.equal(await both(DS.SPEECH_RESERVE,keys('elm'),args(N1,100)),'ok');
 assert.equal(await both(DS.SPEECH_RESERVE,keys('elm'),args(N1,100+DS.SPEECH_SEND_WINDOW_MS)),'ok','retry inside the window');
 assert.equal(await both(DS.SPEECH_RESERVE,keys('elm'),args(N1,101+DS.SPEECH_SEND_WINDOW_MS)),'unconfirmed','retry after the window');
 assert.equal(Number(await raw.cmd(['GET',DS.DURABLE_KEYS.attempts])),before+2);
 // A late verified rejection without lock ownership still writes the marker.
 assert.equal(await both(DS.SPEECH_FINISH,[DS.DURABLE_KEYS.voiceRejected('elm'),DS.DURABLE_KEYS.speechLock('elm')],[N2,'rejected',VOICE_LEDGER.ttlSeconds]),'rejected-recorded');
 assert.equal(await raw.cmd(['GET',DS.DURABLE_KEYS.voiceRejected('elm')]),'1');
 assert.ok(await raw.cmd(['GET',DS.DURABLE_KEYS.speechLock('elm')]),'the holder\'s lock is untouched');
 // The lock key has NO expiry (an unconfirmed outcome never silently clears).
 await evalA(DS.SPEECH_RESERVE,keys('onyx'),args(N1,1));
 assert.equal(Number(await raw.cmd(['TTL',DS.DURABLE_KEYS.speechLock('onyx')])),-1);
 // Through the wrappers: a finish that cannot be written is reported, never swallowed.
 await assert.rejects(DS.finishSpeech(async()=>{throw new Error('down');},{voice:'onyx',nonce:N1,outcome:'rejected'}),e=>e.code==='voice_rejection_unpersisted');
 await assert.rejects(DS.finishSpeech(evalA,{voice:'onyx',nonce:N1,outcome:'uncertain'}),e=>e.code==='voice_outcome_unconfirmed');
 assert.ok(await raw.cmd(['GET',DS.DURABLE_KEYS.speechLock('onyx')]),'uncertain keeps the lock');
}));

for(const [name,fn] of tests){const r=await fn();console.log(r==='skip'?'skip -':'ok -',name);if(r!=='skip')passed++;}
console.log(`\n${passed}/${tests.length} durable state checks passed`);
