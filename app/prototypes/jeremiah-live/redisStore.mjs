// Jeremiah Live durable atomic budget/session store (assignment #81 7382533372).
// SERVER ONLY, DORMANT. Implements brokerCore STORE_METHODS with one Redis
// EVAL (Lua) per state change, so every check-and-update is atomic across
// serverless instances.
//
// Isolation from the live pilot:
//  - every key lives under an explicit namespace that MUST match
//    {jeremiah-live-trial}:<label>: and so can never equal or overlap the
//    pilot's {jeremiah-pilot-v1}: keys;
//  - each Lua script refuses (returns an error) if any KEY is outside the
//    namespace passed in ARGV;
//  - there is NO default Redis connection: the EVAL function is injected.
//    Nothing here imports server/pilotSecurity.mjs or reads process.env.
//
// Budget: a fixed total trial budget in cents, set by the caller (owner
// approval). There is no default: a missing or zero budget refuses every
// session. Reservations are committed up front; settlement replaces a
// reservation with provider-confirmed cost; closed-but-unconfirmed and
// uncertain sessions keep their whole reservation.

export const LIVE_NAMESPACE_PATTERN=/^\{jeremiah-live-trial\}:[a-z0-9-]{1,32}:$/;

const GUARD=`local ns=ARGV[1]
for i=1,#KEYS do if string.sub(KEYS[i],1,#ns)~=ns then return redis.error_reply('live-store: key outside namespace') end end
`;
// Keys: 1 budget, 2 open, 3 ownerOpen, 4 session, 5 due
// Argv: 1 ns, 2 ref, 3 principal, 4 cents, 5 now, 6 expiresAt, 7 maxOwner, 8 maxGlobal, 9 budgetCents
export const LUA_RESERVE=GUARD+`if redis.call('EXISTS',KEYS[4])==1 then return {0,'duplicate-ref'} end
if redis.call('SCARD',KEYS[2])>=tonumber(ARGV[8]) or redis.call('SCARD',KEYS[3])>=tonumber(ARGV[7]) then return {0,'concurrency-limit'} end
local used=tonumber(redis.call('GET',KEYS[1]) or '0')
if used+tonumber(ARGV[4])>tonumber(ARGV[9]) then return {0,'budget-exhausted'} end
redis.call('INCRBY',KEYS[1],ARGV[4])
redis.call('HSET',KEYS[4],'ref',ARGV[2],'principalId',ARGV[3],'state','starting','reservedCents',ARGV[4],'expiresAt',ARGV[6],'createdAt',ARGV[5],'delegations','0')
redis.call('SADD',KEYS[2],ARGV[2])
redis.call('SADD',KEYS[3],ARGV[2])
redis.call('ZADD',KEYS[5],ARGV[6],ARGV[2])
return {1,'ok'}`;
// Keys: 1 session. Argv: 1 ns, 2 providerSessionId, 3 at
export const LUA_ACTIVATE=GUARD+`if redis.call('HGET',KEYS[1],'state')~='starting' then return 0 end
redis.call('HSET',KEYS[1],'state','active','providerSessionId',ARGV[2],'activatedAt',ARGV[3])
return 1`;
// Keys: 1 session, 2 open, 3 ownerOpen, 4 due. Argv: 1 ns, 2 ref, 3 reason, 4 at, 5 usageConfirmed
export const LUA_CLOSE=GUARD+`local s=redis.call('HGET',KEYS[1],'state')
if s~='starting' and s~='active' and s~='uncertain' then return 0 end
redis.call('HSET',KEYS[1],'state','closed','closeReason',ARGV[3],'closedAt',ARGV[4],'usageConfirmed',ARGV[5])
redis.call('SREM',KEYS[2],ARGV[2])
redis.call('SREM',KEYS[3],ARGV[2])
redis.call('ZREM',KEYS[4],ARGV[2])
return 1`;
// Keys: 1 session, 2 due. Argv: 1 ns, 2 ref, 3 reason, 4 at
// Stays open (blocks concurrency) and is due immediately for a watchdog retry.
export const LUA_UNCERTAIN=GUARD+`local s=redis.call('HGET',KEYS[1],'state')
if s~='starting' and s~='active' and s~='uncertain' then return 0 end
redis.call('HSET',KEYS[1],'state','uncertain','uncertainReason',ARGV[3],'uncertainAt',ARGV[4])
redis.call('ZADD',KEYS[2],ARGV[4],ARGV[2])
return 1`;
// Keys: 1 session, 2 budget, 3 open, 4 ownerOpen, 5 due
// Argv: 1 ns, 2 ref, 3 cents, 4 seconds, 5 active, 6 paused, 7 overrun, 8 at
export const LUA_SETTLE=GUARD+`local s=redis.call('HGET',KEYS[1],'state')
if s=='settled' then return 2 end
if s~='closed' and s~='uncertain' then return 0 end
local reserved=tonumber(redis.call('HGET',KEYS[1],'reservedCents') or '0')
redis.call('INCRBY',KEYS[2],tonumber(ARGV[3])-reserved)
redis.call('HSET',KEYS[1],'state','settled','settledCents',ARGV[3],'usageSeconds',ARGV[4],'activeSeconds',ARGV[5],'pausedSeconds',ARGV[6],'overrun',ARGV[7],'settledAt',ARGV[8])
redis.call('SREM',KEYS[3],ARGV[2])
redis.call('SREM',KEYS[4],ARGV[2])
redis.call('ZREM',KEYS[5],ARGV[2])
return 1`;
// Keys: 1 due. Argv: 1 ns, 2 now, 3 limit
export const LUA_DUE=GUARD+`return redis.call('ZRANGEBYSCORE',KEYS[1],'-inf',ARGV[2],'LIMIT',0,tonumber(ARGV[3]))`;
// Keys: 1 session. Argv: 1 ns, 2 max
export const LUA_DELEGATION=GUARD+`if redis.call('HGET',KEYS[1],'state')~='active' then return 0 end
if tonumber(redis.call('HGET',KEYS[1],'delegations') or '0')>=tonumber(ARGV[2]) then return 0 end
redis.call('HINCRBY',KEYS[1],'delegations',1)
return 1`;
// Keys: 1 session. Argv: 1 ns
export const LUA_GET=GUARD+`return redis.call('HGETALL',KEYS[1])`;
export const LUA_SCRIPTS=Object.freeze({reserve:LUA_RESERVE,activate:LUA_ACTIVATE,close:LUA_CLOSE,uncertain:LUA_UNCERTAIN,settle:LUA_SETTLE,due:LUA_DUE,delegation:LUA_DELEGATION,get:LUA_GET});

const NUMERIC=new Set(['reservedCents','expiresAt','createdAt','delegations','activatedAt','closedAt','uncertainAt','settledCents','usageSeconds','activeSeconds','pausedSeconds','settledAt']);
const REF=/^[A-Za-z0-9_-]{16,128}$/;
const safeRef=ref=>{if(typeof ref!=='string'||!REF.test(ref))throw new Error('Invalid session reference');return ref;};
const safeText=(v,max=64)=>String(v??'').replace(/[^\w.:-]/g,'').slice(0,max);

export function createRedisLiveStore({evalScript,namespace,budgetCents,dueBatch=25}={}){
 if(typeof evalScript!=='function')throw new Error('Redis EVAL must be injected');
 if(typeof namespace!=='string'||!LIVE_NAMESPACE_PATTERN.test(namespace))throw new Error('Live store namespace must match {jeremiah-live-trial}:<label>:');
 if(!Number.isSafeInteger(budgetCents)||budgetCents<0)throw new Error('Trial budget (cents) must be set explicitly');
 const ns=namespace;
 const K={budget:ns+'budget:committed',open:ns+'open',due:ns+'due',owner:p=>ns+'open:owner:'+safeText(p),session:r=>ns+'session:'+safeRef(r)};
 const run=(script,keys,args)=>evalScript(script,keys,[ns,...args.map(String)]);
 async function get(ref){
  const flat=await run(LUA_GET,[K.session(ref)],[]);
  if(!Array.isArray(flat)||!flat.length)return null;
  const rec={};
  for(let i=0;i+1<flat.length;i+=2)rec[flat[i]]=NUMERIC.has(flat[i])?Number(flat[i+1]):flat[i+1];
  if(rec.overrun!==undefined)rec.overrun=rec.overrun==='true';
  if(rec.usageConfirmed!==undefined)rec.usageConfirmed=rec.usageConfirmed==='true';
  return rec;
 }
 return Object.freeze({
  durable:true,atomic:true,namespace:ns,budgetCents,
  async reserve({ref,principalId,cents,now,expiresAt,maxConcurrentPerOwner,maxConcurrentGlobal}){
   if(![cents,now,expiresAt,maxConcurrentPerOwner,maxConcurrentGlobal].every(Number.isSafeInteger)||cents<=0)throw new Error('Invalid reservation');
   const [ok,reason]=await run(LUA_RESERVE,[K.budget,K.open,K.owner(principalId),K.session(ref),K.due],[ref,safeText(principalId),cents,now,expiresAt,maxConcurrentPerOwner,maxConcurrentGlobal,budgetCents]);
   return Number(ok)===1?{ok:true}:{ok:false,reason:String(reason)};
  },
  get,
  async activate(ref,{providerSessionId,at}){
   if(Number(await run(LUA_ACTIVATE,[K.session(ref)],[safeText(providerSessionId,128),at]))!==1)throw new Error('Session not starting');
  },
  async close(ref,{reason,at,usageConfirmed=false}){
   const rec=await get(ref);if(!rec)throw new Error('Unknown session');
   await run(LUA_CLOSE,[K.session(ref),K.open,K.owner(rec.principalId),K.due],[ref,safeText(reason,48),at,usageConfirmed===true]);
  },
  async markUncertain(ref,{reason,at}){
   await run(LUA_UNCERTAIN,[K.session(ref),K.due],[ref,safeText(reason,64),at]);
  },
  async settle(ref,{cents,usage,overrun,at}){
   if(!Number.isSafeInteger(cents)||cents<0)throw new Error('Invalid settlement');
   const rec=await get(ref);if(!rec)throw new Error('Unknown session');
   const r=Number(await run(LUA_SETTLE,[K.session(ref),K.budget,K.open,K.owner(rec.principalId),K.due],[ref,cents,usage.seconds,usage.activeSeconds,usage.pausedSeconds,overrun===true,at]));
   if(r===0)throw new Error('Session still open');
  },
  async listExpired(now){
   const refs=await run(LUA_DUE,[K.due],[now,dueBatch]);
   const out=[];for(const ref of Array.isArray(refs)?refs:[]){const rec=await get(ref);if(rec)out.push(rec);}
   return out;
  },
  async recordDelegation(ref,{max}){
   return Number(await run(LUA_DELEGATION,[K.session(ref)],[max]))===1;
  },
  async committedCents(){
   // Read-only view for the owner checklist/tests.
   const v=await evalScript(GUARD+`return redis.call('GET',KEYS[1]) or '0'`,[K.budget],[ns]);
   return Number(v);
  },
 });
}

// Optional REST EVAL transport (Upstash-compatible). DORMANT: URL, token and
// fetch must be passed explicitly; it never falls back to the pilot's
// KV_REST_API_* / UPSTASH_* environment variables.
export function createRestEval({url,token,fetcher,timeoutMs=4000}={}){
 if(typeof url!=='string'||!url.startsWith('https://'))throw new Error('Redis REST URL must be https and passed explicitly');
 if(typeof token!=='string'||!token)throw new Error('Redis REST token must be passed explicitly');
 if(typeof fetcher!=='function')throw new Error('fetch must be injected');
 return async(script,keys,args)=>{
  let response;
  try{response=await fetcher(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(['EVAL',script,String(keys.length),...keys,...args.map(String)]),signal:AbortSignal.timeout(timeoutMs)});}
  catch{throw Object.assign(new Error('Live store unavailable'),{code:'live_store_network'});}
  if(!response.ok)throw Object.assign(new Error('Live store unavailable'),{code:'live_store_http'});
  const data=await response.json();
  if(data?.error)throw Object.assign(new Error('Live store error'),{code:'live_store_error'});
  return data.result;
 };
}
