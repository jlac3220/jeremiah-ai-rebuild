// His churches, kept on the server so they're on every device he signs in to as himself
// (owner, Jan 2 2027: "I'd like to permanently add church links"). Public addresses only.
import {publicUrl} from './safeFetch.mjs';
export const FIRST_CHURCHES=Object.freeze([
 ['https://promise.church/','The Promise'],['https://www.firstapostolic.org/','First Apostolic Church, Maryville'],['https://facknoxville.org/','FAC Knoxville'],
 ['https://www.lifeattupelo.com/','Life at Tupelo'],['https://bethchurch.org/','Bethlehem Church'],
].map(([link,title])=>Object.freeze({link,title})));
const KEY='{jeremiah-extract-v1}:churches',MOST=100;
// One step on the server, so two devices can't undo each other. The five he named start the list once.
export const CHURCH_SCRIPT=`if redis.call('EXISTS',KEYS[2])==0 then for i=3,#ARGV,2 do redis.call('HSETNX',KEYS[1],ARGV[i],ARGV[i+1]) end redis.call('SET',KEYS[2],'1') end
if ARGV[1]=='add' and (redis.call('HEXISTS',KEYS[1],cjson.decode(ARGV[2]).link)==1 or redis.call('HLEN',KEYS[1])<${MOST}) then local c=cjson.decode(ARGV[2]);redis.call('HSET',KEYS[1],c.link,c.title) end
if ARGV[1]=='remove' then redis.call('HDEL',KEYS[1],cjson.decode(ARGV[2]).link) end
return redis.call('HGETALL',KEYS[1])`;
export async function churches(op,church,{evalFn}){
 const clean=op==='list'?{}:{link:publicUrl(church?.link).href,title:String(church?.title||'').replace(/\s+/g,' ').trim().slice(0,120)};
 if(op==='add'&&!clean.title)clean.title=new URL(clean.link).hostname.replace(/^www\./,'');
 const flat=await evalFn(CHURCH_SCRIPT,[KEY,KEY+':begun'],[op,JSON.stringify(clean),...FIRST_CHURCHES.flatMap(c=>[c.link,c.title])]);
 const out=[];for(let i=0;i+1<(flat?.length||0);i+=2)out.push({link:flat[i],title:flat[i+1]});
 return out.sort((a,b)=>a.title.localeCompare(b.title));
}
