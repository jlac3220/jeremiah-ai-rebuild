import {isOutOfCredit,setCreditOut} from './credit.js';
export const askJeremiah=(question,history=[],signal)=>post('',{question,history},signal);
// The owner's coaching (server/coaching.mjs): try that reply again, keep it,
// list what was kept, remove one. Refused without the owner's passkey.
export const coachJeremiah=(question,history,rounds)=>post('',{question,history,coach:{rounds}});
export const keepCoaching=lesson=>post('?coaching=keep',lesson);
export const draftGuideline=lesson=>post('?coaching=draft',lesson);
export const editGuideline=(id,guide)=>post('?coaching=edit',{id,guide});
export const listCoaching=()=>post('?coaching=list',{});
// The owner's common answers for Basic (server/basicAnswers.mjs).
export const listBasicAnswers=()=>post('?answers=all',{});
export const saveBasicAnswer=a=>post('?answers=save',a);
export const removeCoaching=id=>post('?coaching=remove',{id});
async function post(query,body,signal){
 const response=await fetch("/api/jeremiah/ask"+query,{
  method:"POST",headers:{"Content-Type":"application/json"},
  body:JSON.stringify(body),signal
 });
 const data=await response.json().catch(()=>({}));
 if(isOutOfCredit(data.reason))setCreditOut(true);
 if(!response.ok)throw Object.assign(new Error(data.error||"Ask Jeremiah is unavailable right now."),{status:response.status});
 return data;
}
