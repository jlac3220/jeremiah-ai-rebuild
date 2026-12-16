// TEST DOUBLE ONLY: an in-memory mocked Redis EVAL for redisStore.mjs.
// Each Lua script is mirrored by a JS twin over a tiny Redis command emulator.
// test-redis-store.mjs proves the twins match the real Lua scripts against a
// throwaway local redis-server whenever one is installed (it never touches
// any shared or pilot KV). Never import this from runtime code.
import {LUA_SCRIPTS} from './redisStore.mjs';

export function createMockRedis(){
 const data=new Map(),calls=[];
 const str=k=>data.get(k)?.v,set=(k,v)=>data.set(k,{t:'string',v:String(v)});
 const hash=k=>{let e=data.get(k);if(!e){e={t:'hash',v:new Map()};data.set(k,e);}return e.v;};
 const sset=k=>{let e=data.get(k);if(!e){e={t:'set',v:new Set()};data.set(k,e);}return e.v;};
 const zset=k=>{let e=data.get(k);if(!e){e={t:'zset',v:new Map()};data.set(k,e);}return e.v;};
 const clean=k=>{const e=data.get(k);if(e&&e.t!=='string'&&e.v.size===0)data.delete(k);};
 const r={
  EXISTS:k=>data.has(k)?1:0,
  GET:k=>str(k)??null,
  INCRBY:(k,n)=>{const v=Number(str(k)||0)+Number(n);set(k,v);return v;},
  HGET:(k,f)=>data.get(k)?.v.get(f)??null,
  HSET:(k,...fv)=>{const h=hash(k);for(let i=0;i<fv.length;i+=2)h.set(fv[i],String(fv[i+1]));},
  HINCRBY:(k,f,n)=>{const h=hash(k);const v=Number(h.get(f)||0)+Number(n);h.set(f,String(v));return v;},
  HGETALL:k=>{const h=data.get(k)?.v;return h?[...h].flat():[];},
  SADD:(k,m)=>{sset(k).add(m);},
  SREM:(k,m)=>{data.get(k)?.v.delete(m);clean(k);},
  SCARD:k=>data.get(k)?.v.size||0,
  ZADD:(k,s,m)=>{zset(k).set(m,Number(s));},
  ZREM:(k,m)=>{data.get(k)?.v.delete(m);clean(k);},
  ZRANGEBYSCORE:(k,max,limit)=>[...(data.get(k)?.v||new Map())].filter(([,s])=>s<=Number(max)).sort((a,b)=>a[1]-b[1]||(a[0]<b[0]?-1:1)).slice(0,limit).map(([m])=>m),
 };
 const open=s=>s==='starting'||s==='active'||s==='uncertain';
 const twins=new Map([
  [LUA_SCRIPTS.reserve,(K,A)=>{
   if(r.EXISTS(K[3]))return [0,'duplicate-ref'];
   if(r.SCARD(K[1])>=Number(A[7])||r.SCARD(K[2])>=Number(A[6]))return [0,'concurrency-limit'];
   if(Number(r.GET(K[0])||0)+Number(A[3])>Number(A[8]))return [0,'budget-exhausted'];
   r.INCRBY(K[0],A[3]);
   r.HSET(K[3],'ref',A[1],'principalId',A[2],'state','starting','reservedCents',A[3],'expiresAt',A[5],'createdAt',A[4],'delegations','0');
   r.SADD(K[1],A[1]);r.SADD(K[2],A[1]);r.ZADD(K[4],A[5],A[1]);return [1,'ok'];
  }],
  [LUA_SCRIPTS.activate,(K,A)=>{if(r.HGET(K[0],'state')!=='starting')return 0;r.HSET(K[0],'state','active','providerSessionId',A[1],'activatedAt',A[2]);return 1;}],
  [LUA_SCRIPTS.close,(K,A)=>{if(!open(r.HGET(K[0],'state')))return 0;r.HSET(K[0],'state','closed','closeReason',A[2],'closedAt',A[3],'usageConfirmed',A[4]);r.SREM(K[1],A[1]);r.SREM(K[2],A[1]);r.ZREM(K[3],A[1]);return 1;}],
  [LUA_SCRIPTS.uncertain,(K,A)=>{if(!open(r.HGET(K[0],'state')))return 0;r.HSET(K[0],'state','uncertain','uncertainReason',A[2],'uncertainAt',A[3]);r.ZADD(K[1],A[3],A[1]);return 1;}],
  [LUA_SCRIPTS.settle,(K,A)=>{
   const s=r.HGET(K[0],'state');if(s==='settled')return 2;if(s!=='closed'&&s!=='uncertain')return 0;
   r.INCRBY(K[1],Number(A[2])-Number(r.HGET(K[0],'reservedCents')||0));
   r.HSET(K[0],'state','settled','settledCents',A[2],'usageSeconds',A[3],'activeSeconds',A[4],'pausedSeconds',A[5],'overrun',A[6],'settledAt',A[7]);
   r.SREM(K[2],A[1]);r.SREM(K[3],A[1]);r.ZREM(K[4],A[1]);return 1;
  }],
  [LUA_SCRIPTS.due,(K,A)=>r.ZRANGEBYSCORE(K[0],A[1],Number(A[2]))],
  [LUA_SCRIPTS.delegation,(K,A)=>{if(r.HGET(K[0],'state')!=='active')return 0;if(Number(r.HGET(K[0],'delegations')||0)>=Number(A[1]))return 0;r.HINCRBY(K[0],'delegations',1);return 1;}],
  [LUA_SCRIPTS.get,K=>r.HGETALL(K[0])],
 ]);
 async function evalScript(script,keys,args){
  calls.push({keys:[...keys],args:[...args]});
  const ns=args[0];
  // Same guard the Lua scripts enforce.
  if(keys.some(k=>!k.startsWith(ns)))throw new Error('live-store: key outside namespace');
  const twin=twins.get(script);
  if(twin)return twin(keys,args.map(String));
  if(/return redis\.call\('GET',KEYS\[1\]\) or '0'$/.test(script))return r.GET(keys[0])??'0';
  throw new Error('mock redis: unknown script');
 }
 return {evalScript,data,calls,keys:()=>[...data.keys()]};
}
