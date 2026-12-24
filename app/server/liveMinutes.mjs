// How many minutes of Live each person has used (owner, Dec 24 2026: "limit usage of
// live based on $paid"). The server keeps the count and the server ends the call: the
// page only shows it.
//
// Minutes are held a few at a time while a call is open, like the Live budget, and the
// unused part of the last hold is given back when the call ends. Each hold has a watch
// (closeWhenOver): if the page did not ask for more time, the server hangs up itself.
// Counts only; never a word that was said.
import {waitUntil} from '@vercel/functions';

export const HOLD_SECONDS=180;
// Past the end of what was held: time for a slow request, and for him to finish a sentence.
export const GRACE_SECONDS=25;
export const LEAST_SECONDS=30; // less than this is not worth starting a call for
const PREFIX='{jeremiah-minutes-v1}:',NO_LIMIT=10_000_000;
// A person's month starts at midnight where the owner is.
export const monthOf=(ms,zone='America/Chicago')=>new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit'}).format(ms).slice(0,7);

// KEYS: the person's month. ARGV: limit, this call's cap, hold, least.
const START=`local used=tonumber(redis.call('HGET',KEYS[1],'seconds') or '0')
local left=math.min(tonumber(ARGV[1])-used,tonumber(ARGV[2]))
if left<tonumber(ARGV[4]) then return {0,math.max(left,0)} end
local hold=math.min(left,tonumber(ARGV[3]))
redis.call('HINCRBY',KEYS[1],'seconds',hold)
redis.call('HINCRBY',KEYS[1],'calls',1)
redis.call('EXPIRE',KEYS[1],34560000)
return {hold,left}`;
const GIVE_BACK=`redis.call('HINCRBY',KEYS[1],'seconds',-tonumber(ARGV[1]))
redis.call('HINCRBY',KEYS[1],'calls',-1)
return 1`;
// KEYS: the call.
const OPEN=`redis.call('HSET',KEYS[1],'person',ARGV[1],'month',ARGV[2],'began',ARGV[3],'ends',ARGV[4],'held',ARGV[5],'cap',ARGV[6],'limit',ARGV[7])
redis.call('EXPIRE',KEYS[1],14400)
return 1`;
// KEYS: the call, its month. ARGV: person, now, hold, grace. More time, only near the end
// of the last hold, only for the person whose call it is. Returns {ok, seconds left}.
const MORE=`local c=redis.call('HMGET',KEYS[1],'person','ends','held','cap','limit','over')
if not c[1] or c[1]~=ARGV[1] or c[6] then return {0,0} end
local now,ends,held=tonumber(ARGV[2]),tonumber(c[2]),tonumber(c[3])
if now>ends+tonumber(ARGV[4])*1000 then return {0,0} end
local left=math.max(0,math.min(tonumber(c[5])-tonumber(redis.call('HGET',KEYS[2],'seconds') or '0'),tonumber(c[4])-held))
local more=0
if ends-now<60000 then more=math.min(left,tonumber(ARGV[3])) end
if more>0 then
 redis.call('HINCRBY',KEYS[2],'seconds',more)
 redis.call('HSET',KEYS[1],'ends',ends+more*1000,'held',held+more)
end
return {1,math.max(0,math.floor((ends-now)/1000))+left,ends+more*1000}`;
// KEYS: the call, its month. ARGV: person, now. Gives back what was held and not used.
const END=`local c=redis.call('HMGET',KEYS[1],'person','ends','held','over')
if not c[1] or c[1]~=ARGV[1] then return {0,0} end
if c[4] then return {1,0} end
local back=math.min(tonumber(c[3]),math.max(0,math.floor((tonumber(c[2])-tonumber(ARGV[2]))/1000)))
redis.call('HSET',KEYS[1],'over','1')
if back>0 then redis.call('HINCRBY',KEYS[2],'seconds',-back) end
return {1,tonumber(c[3])-back}`;
// KEYS: the call. ARGV: now, grace. True once, when a call has outstayed its time.
const OVER=`local c=redis.call('HMGET',KEYS[1],'ends','over')
if not c[1] or c[2] or tonumber(ARGV[1])<tonumber(c[1])+tonumber(ARGV[2])*1000 then return 0 end
redis.call('HSET',KEYS[1],'over','1')
return 1`;

const callId=id=>typeof id==='string'&&/^[\w-]{4,200}$/.test(id)?id:'';
export function createLiveMinutes({evalFn,now=()=>Date.now()}){
 const month=(person,m)=>`${PREFIX}used:${person}:${m}`,call=id=>PREFIX+'call:'+id;
 // The call remembers its month, so one that runs past midnight stays in one place.
 const monthOfCall=async(id,person)=>month(person,String(await evalFn("return redis.call('HGET',KEYS[1],'month') or ''",[call(id)],[])));
 return {
  // limit: seconds in their month (null = no limit). cap: the longest this one call may run.
  async start({person,limit=null,cap}){
   const m=monthOf(now()),[hold,left]=(await evalFn(START,[month(person,m)],[limit??NO_LIMIT,cap,HOLD_SECONDS,LEAST_SECONDS])).map(Number);
   if(!hold)throw Object.assign(new Error('No Live time left'),{code:'minutes',left});
   return {person,limit,cap,month:m,hold,left};
  },
  giveBack:held=>evalFn(GIVE_BACK,[month(held.person,held.month)],[held.hold]),
  async open(held,id){
   if(!callId(id))throw new Error('No call id');
   const began=now(),ends=began+held.hold*1000;
   await evalFn(OPEN,[call(id)],[held.person,held.month,began,ends,held.hold,held.cap,held.limit??NO_LIMIT]);return ends;
  },
  async more({person,id}){
   if(!callId(id))return {ok:false,left:0};
   const [ok,left,ends]=(await evalFn(MORE,[call(id),await monthOfCall(id,person)],[person,now(),HOLD_SECONDS,GRACE_SECONDS])).map(Number);
   return {ok:ok===1,left,ends};
  },
  async end({person,id}){
   if(!callId(id))return {ok:false,seconds:0};
   const [ok,seconds]=(await evalFn(END,[call(id),await monthOfCall(id,person)],[person,now()])).map(Number);return {ok:ok===1,seconds};
  },
  outstayed:async id=>Number(await evalFn(OVER,[call(id)],[now(),GRACE_SECONDS]))===1,
  async used(person){
   const m=monthOf(now()),r=await evalFn("return {redis.call('HGET',KEYS[1],'seconds') or '0',redis.call('HGET',KEYS[1],'calls') or '0'}",[month(person,m)],[]);
   return {month:m,seconds:Number(r[0]),calls:Number(r[1])};
  },
 };
}

// Hang up from the server, over its own line to the same call
// (developers.openai.com/api/docs/guides/voice-server-controls).
export function hangUp(id,{key,Socket=globalThis.WebSocket,timeoutMs=8000}){
 return new Promise(resolve=>{
  let ws,done=false;const end=how=>{if(done)return;done=true;clearTimeout(t);try{ws?.close();}catch{/* closed */}resolve(how);};
  const t=setTimeout(()=>end('timeout'),timeoutMs);
  try{ws=new Socket(`wss://api.openai.com/v1/live/sessions/${encodeURIComponent(id)}/attach`,{headers:{Authorization:'Bearer '+key}});}catch{end('unreachable');return;}
  ws.onopen=()=>ws.send(JSON.stringify({type:'session.close'}));
  ws.onmessage=m=>{let e;try{e=JSON.parse(m.data);}catch{return;}if(e.type==='session.closed')end('closed');};
  ws.onerror=()=>end('gone');ws.onclose=()=>end('gone'); // nothing left to hang up
 });
}
// Stays with one hold of a call after the page has its answer, then checks on it.
export async function closeWhenOver({minutes,id,ends,key,Socket,now=()=>Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms)),log=()=>{}}){
 await sleep(Math.max(0,ends-now())+GRACE_SECONDS*1000+500);
 try{if(await minutes.outstayed(id))log({action:'talk-over',how:await hangUp(id,{key,Socket})});}
 catch(e){log({action:'talk-over',how:'unchecked',code:String(e?.code||'error').slice(0,40)});}
}
export const keepGoing=p=>{try{waitUntil(p);}catch{/* not on Vercel */}p.catch(()=>{});};
