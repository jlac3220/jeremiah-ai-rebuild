// Offline checks for the Jeremiah Live Redis store (assignment #81 7382533372).
// 1. Mocked Redis EVAL (always): atomic reserve/settle, budget, concurrency,
//    namespace isolation, no pilot keys, explicit configuration only.
// 2. Real Lua parity (only if `redis-server` is installed locally): starts a
//    THROWAWAY redis-server on a random localhost port with persistence off,
//    runs the same scenario through the real Lua scripts and the mocked twins,
//    and requires identical results. It never connects to any shared KV.
// Run from app/: node prototypes/jeremiah-live/test-redis-store.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import {spawn,spawnSync} from 'node:child_process';
import {createRedisLiveStore,createRestEval,LIVE_NAMESPACE_PATTERN,LUA_SCRIPTS} from './redisStore.mjs';
import {createMockRedis} from './testRedisDouble.mjs';
import {STORE_METHODS} from './brokerCore.mjs';

const NS='{jeremiah-live-trial}:test:';
let passed=0;const tests=[];const test=(n,f)=>tests.push([n,f]);
const ref=i=>'ref-'+String(i).padStart(16,'0');
const reserveArgs=(i,extra={})=>({ref:ref(i),principalId:'owner',cents:37,now:1000,expiresAt:301000,maxConcurrentPerOwner:1,maxConcurrentGlobal:1,...extra});

test('configuration: injected EVAL, explicit namespace and budget; no defaults',()=>{
 const {evalScript}=createMockRedis();
 assert.throws(()=>createRedisLiveStore({namespace:NS,budgetCents:100}),/EVAL must be injected/);
 assert.throws(()=>createRedisLiveStore({evalScript,budgetCents:100}),/namespace/);
 for(const bad of ['{jeremiah-pilot-v1}:','{jeremiah-pilot-v1}:live:','jeremiah-live-trial:x:','{jeremiah-live-trial}:','{jeremiah-live-trial}:A:'])
  assert.throws(()=>createRedisLiveStore({evalScript,namespace:bad,budgetCents:100}),/namespace/,bad);
 assert.throws(()=>createRedisLiveStore({evalScript,namespace:NS}),/budget/);
 assert.ok(!LIVE_NAMESPACE_PATTERN.test('{jeremiah-pilot-v1}:'));
 const s=createRedisLiveStore({evalScript,namespace:NS,budgetCents:100});
 assert.equal(s.durable,true);assert.equal(s.atomic,true);
 assert.ok(STORE_METHODS.every(m=>typeof s[m]==='function'));
 const src=fs.readFileSync(new URL('./redisStore.mjs',import.meta.url),'utf8');
 assert.ok(!/process\.env|pilotSecurity|globalThis\.fetch|\bfetch\(/.test(src.replace(/\/\/.*$/gm,'')),'no env, pilot KV or global fetch');
 assert.throws(()=>createRestEval({url:'https://x',token:'t'}),/fetch must be injected/);
 assert.throws(()=>createRestEval({url:'http://x',token:'t',fetcher:()=>{}}),/https/);
});
test('every key and every Lua script stays inside the live namespace',async()=>{
 const m=createMockRedis();const s=createRedisLiveStore({evalScript:m.evalScript,namespace:NS,budgetCents:100});
 await s.reserve(reserveArgs(1));await s.activate(ref(1),{providerSessionId:'prov_1',at:2000});
 await s.recordDelegation(ref(1),{max:2});await s.close(ref(1),{reason:'user-ended',at:3000,usageConfirmed:true});
 await s.settle(ref(1),{cents:4,usage:{seconds:30,activeSeconds:20,pausedSeconds:10},overrun:false,at:3001});
 await s.listExpired(5000);
 for(const c of m.calls){assert.equal(c.args[0],NS);for(const k of c.keys)assert.ok(k.startsWith(NS),k);}
 assert.ok(m.keys().every(k=>k.startsWith(NS)&&!k.includes('jeremiah-pilot')));
 for(const lua of Object.values(LUA_SCRIPTS))assert.match(lua,/key outside namespace/);
 await assert.rejects(m.evalScript(LUA_SCRIPTS.get,['{jeremiah-pilot-v1}:spend:month:2026-12'],[NS]),/outside namespace/);
 await assert.rejects(s.get('../../pilot'),/Invalid session reference/);
});
test('reserve is check-then-commit: budget, global and per-owner concurrency, duplicate refs',async()=>{
 const m=createMockRedis();const s=createRedisLiveStore({evalScript:m.evalScript,namespace:NS,budgetCents:80});
 assert.deepEqual(await s.reserve(reserveArgs(1)),{ok:true});
 assert.deepEqual(await s.reserve(reserveArgs(2)),{ok:false,reason:'concurrency-limit'});
 assert.deepEqual(await s.reserve(reserveArgs(1,{maxConcurrentGlobal:5,maxConcurrentPerOwner:5})),{ok:false,reason:'duplicate-ref'});
 assert.equal(await s.committedCents(),37);
 await s.close(ref(1),{reason:'x',at:1});
 assert.equal(await s.committedCents(),37,'closed without confirmed usage keeps the reservation');
 assert.deepEqual(await s.reserve(reserveArgs(2)),{ok:true});
 await s.close(ref(2),{reason:'x',at:1});
 assert.deepEqual(await s.reserve(reserveArgs(3)),{ok:false,reason:'budget-exhausted'},'37+37+37>80');
 await s.settle(ref(1),{cents:5,usage:{seconds:60,activeSeconds:60,pausedSeconds:0},overrun:false,at:2});
 assert.equal(await s.committedCents(),42);
 assert.deepEqual(await s.reserve(reserveArgs(3)),{ok:true});
 const rec=await s.get(ref(1));
 assert.equal(rec.state,'settled');assert.equal(rec.settledCents,5);assert.equal(rec.reservedCents,37);
});
test('uncertain keeps the reservation, blocks concurrency and is due for a retry immediately',async()=>{
 const m=createMockRedis();const s=createRedisLiveStore({evalScript:m.evalScript,namespace:NS,budgetCents:200});
 await s.reserve(reserveArgs(1));await s.activate(ref(1),{providerSessionId:'prov_1',at:1});
 await s.markUncertain(ref(1),{reason:'hangup-failed:user-ended',at:5000});
 assert.deepEqual((await s.reserve(reserveArgs(2))).reason,'concurrency-limit');
 assert.deepEqual((await s.listExpired(5000)).map(r=>r.ref),[ref(1)]);
 assert.equal(await s.recordDelegation(ref(1),{max:5}),false,'no delegation while uncertain');
 await s.close(ref(1),{reason:'expired',at:6000});
 assert.deepEqual(await s.listExpired(999999),[]);
 assert.equal(await s.committedCents(),37);
});
test('state machine: activate once, delegation cap, settle only after close, settle idempotent',async()=>{
 const m=createMockRedis();const s=createRedisLiveStore({evalScript:m.evalScript,namespace:NS,budgetCents:200});
 await s.reserve(reserveArgs(1));
 assert.equal(await s.recordDelegation(ref(1),{max:2}),false,'not active yet');
 await s.activate(ref(1),{providerSessionId:'prov_1',at:1});
 await assert.rejects(s.activate(ref(1),{providerSessionId:'prov_2',at:1}),/not starting/);
 assert.equal(await s.recordDelegation(ref(1),{max:2}),true);assert.equal(await s.recordDelegation(ref(1),{max:2}),true);
 assert.equal(await s.recordDelegation(ref(1),{max:2}),false);
 await assert.rejects(s.settle(ref(1),{cents:1,usage:{seconds:1,activeSeconds:1,pausedSeconds:0},at:1}),/still open/);
 assert.deepEqual((await s.listExpired(301000)).map(r=>r.ref),[ref(1)],'due at its server-side expiry');
 assert.deepEqual(await s.listExpired(300999),[]);
 await s.close(ref(1),{reason:'x',at:2});
 await s.settle(ref(1),{cents:3,usage:{seconds:40,activeSeconds:40,pausedSeconds:0},at:3});
 await s.settle(ref(1),{cents:99,usage:{seconds:40,activeSeconds:40,pausedSeconds:0},at:4});
 assert.equal((await s.get(ref(1))).settledCents,3);assert.equal(await s.committedCents(),3);
});

// ---- Real Lua parity against a throwaway local redis-server ----
function respClient(port){
 const sock=net.connect(port,'127.0.0.1');let buf=Buffer.alloc(0);const pending=[];
 const parse=(b,i)=>{
  const t=String.fromCharCode(b[i]);const end=b.indexOf('\r\n',i);if(end<0)return null;const line=b.toString('utf8',i+1,end);
  if(t==='+')return [line,end+2];if(t==='-')return [{error:line},end+2];if(t===':')return [Number(line),end+2];
  if(t==='$'){const n=Number(line);if(n<0)return [null,end+2];if(b.length<end+2+n+2)return null;return [b.toString('utf8',end+2,end+2+n),end+4+n];}
  if(t==='*'){const n=Number(line);if(n<0)return [null,end+2];let p=end+2;const out=[];for(let k=0;k<n;k++){const r=parse(b,p);if(!r)return null;out.push(r[0]);p=r[1];}return [out,p];}
  throw new Error('bad resp');
 };
 sock.on('data',d=>{buf=Buffer.concat([buf,d]);for(;;){if(!buf.length||!pending.length)break;const r=parse(buf,0);if(!r)break;buf=buf.subarray(r[1]);pending.shift()(r[0]);}});
 const cmd=args=>new Promise(res=>{pending.push(res);sock.write('*'+args.length+'\r\n'+args.map(a=>{const s=String(a);return '$'+Buffer.byteLength(s)+'\r\n'+s+'\r\n';}).join(''));});
 return {ready:new Promise((res,rej)=>{sock.once('connect',res);sock.once('error',rej);}),cmd,close:()=>sock.destroy()};
}
async function scenario(store){
 const out=[];const s=store;
 out.push(await s.reserve(reserveArgs(1)));out.push(await s.reserve(reserveArgs(2)));
 await s.activate(ref(1),{providerSessionId:'prov_1',at:2000});
 out.push(await s.recordDelegation(ref(1),{max:1}),await s.recordDelegation(ref(1),{max:1}));
 await s.markUncertain(ref(1),{reason:'hangup-failed:expired',at:4000});
 out.push((await s.listExpired(4000)).map(r=>r.ref));
 await s.close(ref(1),{reason:'expired',at:5000,usageConfirmed:true});
 await s.settle(ref(1),{cents:12,usage:{seconds:200,activeSeconds:150,pausedSeconds:50},overrun:false,at:5001});
 out.push(await s.reserve(reserveArgs(2)),await s.reserve(reserveArgs(3,{maxConcurrentGlobal:3,maxConcurrentPerOwner:3})),await s.reserve(reserveArgs(4,{maxConcurrentGlobal:3,maxConcurrentPerOwner:3})));
 out.push(await s.get(ref(1)),await s.committedCents());
 return out;
}
test('real Lua scripts behave exactly like the mocked twins (local throwaway redis-server)',async()=>{
 if(spawnSync('redis-server',['--version']).status!==0){console.log('skip - redis-server not installed; mocked twins only');return 'skip';}
 const port=20000+Math.floor(Math.random()*20000);
 const srv=spawn('redis-server',['--port',String(port),'--bind','127.0.0.1','--save','','--appendonly','no','--protected-mode','yes'],{stdio:'ignore'});
 try{
  let c;for(let i=0;i<50;i++){try{c=respClient(port);await c.ready;break;}catch{c=null;await new Promise(r=>setTimeout(r,100));}}
  assert.ok(c,'redis-server started');
  const realEval=async(script,keys,args)=>{const r=await c.cmd(['EVAL',script,keys.length,...keys,...args]);if(r&&r.error)throw new Error(r.error);return r;};
  const real=await scenario(createRedisLiveStore({evalScript:realEval,namespace:NS,budgetCents:100}));
  const mock=await scenario(createRedisLiveStore({evalScript:createMockRedis().evalScript,namespace:NS,budgetCents:100}));
  assert.deepEqual(real,mock);
  assert.deepEqual(real.slice(5,8),[{ok:true},{ok:true},{ok:false,reason:'budget-exhausted'}],'12 settled + 37 + 37 committed; one more 37 exceeds 100');
  await assert.rejects(realEval(LUA_SCRIPTS.get,['{jeremiah-pilot-v1}:x'],[NS]),/outside namespace/);
  const keys=await c.cmd(['KEYS','*']);assert.ok(keys.length&&keys.every(k=>k.startsWith(NS)),'only live-trial keys were written');
  c.close();
 }finally{srv.kill('SIGKILL');}
});

for(const [name,fn] of tests){const r=await fn();console.log(r==='skip'?'skip -':'ok -',name);if(r!=='skip')passed++;}
console.log(`\n${passed}/${tests.length} live store checks passed`);
