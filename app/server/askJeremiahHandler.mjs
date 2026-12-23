import {withPilotService,redisEval} from './pilotSecurity.mjs';
import {redisPasskeyStore,verifyOwnerPasskeySession} from './ownerPasskey.mjs';
import {createLiveBudget} from './liveTalkHandler.mjs';
import { readJsonBody, sendJson } from "./httpUtils.mjs";
import {answerTyped,mindModel,typedHold} from './typedJeremiah.mjs';

async function handleAskJeremiahUnchecked(req,res,answer=answerTyped) {
 if(req.method!=="POST"){sendJson(res,405,{error:"Method not allowed"});return;}
 try {
  const body=await readJsonBody(req,25_000);
  const result=await answer(body);
  sendJson(res,200,result);
 } catch(error){
  const status=error?.status||503;
  if(status===503||status===429)res.setHeader('Retry-After',status===429?'600':'60');
  sendJson(res,status,{error:status===400?"Please enter a question of up to 1,600 characters.":status===429?"The pilot usage allowance has been reached. Please try again later.":"Ask Jeremiah is temporarily unavailable. Please retry shortly."});
 }
}

// Owner, Dec 23 2026: one passkey sign-in covers talking and typing. Where the
// owner's Live preview is on, their passkey also opens typed questions, charged
// to the Live budget. Everyone else, and the pilot, goes through the pilot gate
// exactly as before (verifyOwnerPasskeySession is false wherever Live is off).
// One question is usually two calls (read the standards, then answer); each is held.
export async function handleAskJeremiah(req,res,{env=process.env,store=redisPasskeyStore(redisEval),budget=createLiveBudget({env}),service=withPilotService}={}){
 const pk=await verifyOwnerPasskeySession(req,{env,store});
 const reserve=async()=>{
  try{await budget({costMicros:typedHold(mindModel(env))});}
  catch(e){throw Object.assign(new Error('Usage limit'),{status:e?.which?429:503});}
 };
 return service(req,res,'ask',()=>handleAskJeremiahUnchecked(req,res),pk.owner?{verifiedOwner:{secret:pk.secret,reserve}}:{});
}
