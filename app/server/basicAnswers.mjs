// The owner's approved answers, on the ask door. GET ?answers=list is for everyone and
// holds only what he approved. POST ?answers=all (every draft and where it stands) and
// ?answers=save need his passkey. The page checks his quotations against the whole King
// James before it sends an edit.
import {redisEval} from './pilotSecurity.mjs';
import {readJsonBody,sendJson} from './httpUtils.mjs';
import DRAFTS from './data/basicAnswers.mjs';

export const KEY='{jeremiah-pilot-v1}:basic-answers:v1';
export const STATUSES=Object.freeze(['approved','draft']);
export function answersStore(evalFn=redisEval){
 return {
  read:async()=>{const r=await evalFn("return redis.call('GET',KEYS[1])",[KEY],[]);if(!r)return {};try{return typeof r==='string'?JSON.parse(r):r;}catch{return {};}},
  // One answer at a time, inside Redis, so two quick taps can't lose one.
  save:async(id,v)=>{await evalFn("local a=cjson.decode(redis.call('GET',KEYS[1]) or '{}') a[ARGV[1]]=cjson.decode(ARGV[2]) redis.call('SET',KEYS[1],cjson.encode(a)) return 1",[KEY],[id,JSON.stringify(v)]);},
 };
}
const row=(d,s)=>({id:d.id,question:d.question,ways:d.ways,verses:d.verses,answer:s?.answer||d.answer});
export const approved=saved=>DRAFTS.filter(d=>saved[d.id]?.status==='approved').map(d=>row(d,saved[d.id]));

export async function handleBasicAnswers(req,res,action,{isOwner,store=answersStore()}={}){
 try{
  if(action==='list'){
   if(req.method!=='GET'){sendJson(res,405,{error:'Method not allowed'});return;}
   sendJson(res,200,{answers:approved(await store.read())});return;
  }
  if(!['all','save'].includes(action)){sendJson(res,404,{error:'Not found.'});return;}
  if(req.method!=='POST'){sendJson(res,405,{error:'Method not allowed'});return;}
  if(!await isOwner()){sendJson(res,403,{error:'Confirm it’s you first.'});return;}
  if(action==='all'){const saved=await store.read();sendJson(res,200,{answers:DRAFTS.map(d=>({...row(d,saved[d.id]),draft:d.answer,status:saved[d.id]?.status||'draft',standards:d.standards}))});return;}
  const b=await readJsonBody(req,8000),d=DRAFTS.find(x=>x.id===b?.id),answer=String(b?.answer||'').replace(/\s+/g,' ').trim();
  if(!d||!STATUSES.includes(b.status)||answer.length<20||answer.length>1200){sendJson(res,400,{error:'That answer is too short or too long to save.'});return;}
  await store.save(d.id,{status:b.status,answer,at:Date.now()});sendJson(res,200,{id:d.id,status:b.status,answer});
 }catch(e){sendJson(res,e?.status===413||e?.status===400?e.status:503,{error:'That didn’t save. Please try again.'});}
}
