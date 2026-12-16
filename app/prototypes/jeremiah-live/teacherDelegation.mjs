// Bounded adapters between the Live broker and EXISTING vetted services.
// SERVER ONLY; nothing here is routed or called at import time.
//
// Teacher: delegation reuses the standards-backed Ask Jeremiah service
// (server/askJeremiahCore.mjs) unchanged: approved curriculum standards as the
// only doctrinal authority, KJV evidence, fixed out-of-scope refusal. It is a
// question-answering service only; teachWithJeremiah (which returns verdicts)
// is deliberately NOT used, so delegation can never grade.
// Owner: the existing pilot owner check (server/pilotSecurity.mjs). The owner
// account is the single adult owner; nobody else can open a Live session.
import {answerAskJeremiah} from '../../server/askJeremiahCore.mjs';
import {ownerAuthorized} from '../../server/pilotSecurity.mjs';

export function createAskJeremiahTeacher({apiKey,fetcher,answer=answerAskJeremiah}={}){
 // Fail closed: answerAskJeremiah DEFAULTS a missing key to
 // process.env.OPENAI_API_KEY and a missing fetcher to global fetch, so an
 // undefined argument would silently make a paid call. Both must be passed
 // explicitly; otherwise every question is "teaching service unavailable".
 const ready=typeof apiKey==='string'&&apiKey.length>0&&typeof fetcher==='function';
 return Object.freeze({
  ready,
  ask:async({question,history})=>{
   if(!ready)throw Object.assign(new Error('Teaching service not configured'),{status:503});
   return answer({question,history},{apiKey,fetcher});
  },
 });
}

export function createOwnerAuthorizer({isOwner=ownerAuthorized}={}){
 return request=>isOwner(request)?{principalId:'owner',owner:true,adult:true}:null;
}
