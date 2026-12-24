// The owner's list of main memory verses, on the ask door: GET ?main=list is for
// everyone (references only, nothing about anybody); POST ?main=add|remove needs the
// owner's passkey. Until he changes it, the app shows its own starting list.
import {redisEval} from './pilotSecurity.mjs';
import {readJsonBody,sendJson} from './httpUtils.mjs';
import {MOST,STARTING_LIST,cleanList,mainReference} from '../src/core/practice/mainVerses.js';

const KEY='{jeremiah-pilot-v1}:main-verses:v1';
export function mainVersesStore(evalFn=redisEval){
 return {
  read:async()=>{const v=await evalFn("return redis.call('GET',KEYS[1])",[KEY],[]);if(!v)return null;try{return cleanList(JSON.parse(v));}catch{return null;}},
  write:async list=>{await evalFn("return redis.call('SET',KEYS[1],ARGV[1])",[KEY],[JSON.stringify(list)]);},
 };
}
export async function handleMainVerses(req,res,action,{isOwner,store=mainVersesStore()}={}){
 try{
  if(action==='list'){
   if(req.method!=='GET'){sendJson(res,405,{error:'Method not allowed'});return;}
   sendJson(res,200,{verses:await store.read()});return;
  }
  if(!['add','remove'].includes(action)){sendJson(res,404,{error:'Not found.'});return;}
  if(req.method!=='POST'){sendJson(res,405,{error:'Method not allowed'});return;}
  if(!await isOwner()){sendJson(res,403,{error:'Confirm it’s you first.'});return;}
  const reference=mainReference((await readJsonBody(req,1000))?.reference);
  if(!reference){sendJson(res,400,{error:'Type a verse like Acts 2:38, up to six verses in one chapter.'});return;}
  const now=await store.read()||[...STARTING_LIST],without=now.filter(r=>r!==reference);
  if(action==='add'&&without.length>=MOST){sendJson(res,409,{error:`That’s ${MOST}. Take one off first.`});return;}
  const verses=action==='remove'?without:now.includes(reference)?now:[...now,reference];
  await store.write(verses);sendJson(res,200,{verses});
 }catch(e){sendJson(res,e?.status===413||e?.status===400?e.status:503,{error:'That didn’t save. Please try again.'});}
}
