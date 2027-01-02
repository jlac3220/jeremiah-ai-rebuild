// The phone drops its connection whenever he leaves the app, but the work here goes on.
// What it finishes is held for an hour, so when the phone asks again it gets that answer
// and nothing is paid for twice. Public sermons and pages only; the key is a fingerprint.
import {createHash} from 'node:crypto';
const PREFIX='{jeremiah-extract-v1}:done:';
export const fingerprint=(...parts)=>createHash('sha256').update(parts.join('\0')).digest('hex').slice(0,40);
const CLAIM=`local d=redis.call('GET',KEYS[1]);if d then return d end
if redis.call('SET',KEYS[2],'1','NX','EX',290) then return 'GO' end
return 'WAIT'`;
const FINISH="redis.call('DEL',KEYS[2]);if ARGV[1]~='' then redis.call('SET',KEYS[1],ARGV[1],'EX',3600) end return 1";
export async function onceOnly(id,work,{evalFn,keep=()=>true,pause=ms=>new Promise(r=>setTimeout(r,ms)),waits=80}={}){
 const keys=[PREFIX+id,PREFIX+id+':busy'];
 for(let i=0;;i++){
  let said;try{said=await evalFn(CLAIM,keys,[]);}catch{return work();} // no memory, no holding
  if(said==='GO')break;
  if(said!=='WAIT')return JSON.parse(said);
  if(i>=waits)throw Object.assign(new Error('busy'),{reason:'slow',status:504});
  await pause(3000);
 }
 let out;
 try{out=await work();return out;}
 finally{await evalFn(FINISH,keys,[out!==undefined&&keep(out)?JSON.stringify(out):'']).catch(()=>{});}
}
