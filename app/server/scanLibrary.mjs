// What he has already scanned, kept on the server for good (owner, Jan 2 2027: "so that
// future standards can use these scans instead of having to redo them"). His alone, behind
// his passkey. Each one arrives already packed by his device; this only holds it.
const KEY='{jeremiah-extract-v1}:library',ID=/^[a-z0-9-]{4,60}$/,MOST=3000,BYTES=900_000;
const bad=reason=>Object.assign(new Error(reason),{reason,status:422});
const SCRIPT=`local op=ARGV[1]
if op=='list' then return {redis.call('HKEYS',KEYS[1]),redis.call('SMEMBERS',KEYS[2])} end
if op=='get' then return redis.call('HGET',KEYS[1],ARGV[2]) end
if op=='remove' then redis.call('HDEL',KEYS[1],ARGV[2]);redis.call('SADD',KEYS[2],ARGV[2]);return 1 end
if redis.call('HEXISTS',KEYS[1],ARGV[2])==0 and redis.call('HLEN',KEYS[1])>=${MOST} then return 0 end
redis.call('SREM',KEYS[2],ARGV[2]);redis.call('HSET',KEYS[1],ARGV[2],ARGV[3]);return 1`;
export async function library(op,{id='',data=''}={},{evalFn}){
 if(!['list','get','put','remove'].includes(op)||op!=='list'&&!ID.test(String(id)))throw bad('body');
 if(op==='put'&&(typeof data!=='string'||!data||data.length>BYTES))throw bad('library-big');
 const r=await evalFn(SCRIPT,[KEY,KEY+':gone'],op==='list'?[op]:op==='put'?[op,id,data]:[op,id]);
 if(op==='list')return {ids:r?.[0]||[],gone:r?.[1]||[]};
 if(op==='get')return {data:r||''};
 if(op==='put'&&Number(r)===0)throw bad('library-full');
 return {};
}
