import {withPilotService,redisEval} from './pilotSecurity.mjs';
import {redisPasskeyStore,verifyOwnerPasskeySession} from './ownerPasskey.mjs';
import {createLiveBudget} from './liveTalkHandler.mjs';
import { readJsonBody, sendJson } from "./httpUtils.mjs";
import {answerTyped,mindModel,typedHold} from './typedJeremiah.mjs';
import {handleMainVerses,mainVersesStore} from './mainVerses.mjs';
import {answersStore,handleBasicAnswers} from './basicAnswers.mjs';
import {isOutOfCredit} from '../src/services/credit.js';
import {verifyMember} from './members.mjs';
import {coachingStore,draftGuide,handleCoaching} from './coaching.mjs';

async function handleAskJeremiahUnchecked(req,res,{answer=answerTyped,owner=false,coaching}={}) {
 if(req.method!=="POST"){sendJson(res,405,{error:"Method not allowed"});return;}
 try {
  const body=await readJsonBody(req,60_000);
  const result=await answer(body,{owner,coaching});
  sendJson(res,200,result);
 } catch(error){
  const status=error?.status||503;
  if(status===503||status===429)res.setHeader('Retry-After',status===429?'600':'60');
  sendJson(res,status,{error:status===400?"Please enter a question of up to 1,600 characters.":status===429?"The pilot usage allowance has been reached. Please try again later.":"Ask Jeremiah is temporarily unavailable. Please retry shortly.",...(isOutOfCredit(error?.provider?.code)?{reason:'no-credit'}:{})});
 }
}

// Owner, Dec 23 2026: one passkey sign-in covers talking and typing. Where the
// owner's Live preview is on, their passkey also opens typed questions, charged
// to the Live budget. Everyone else, and the pilot, goes through the pilot gate
// exactly as before (verifyOwnerPasskeySession is false wherever Live is off).
// One question is usually two calls (read the standards, then answer); each is held.
export async function handleAskJeremiah(req,res,{env=process.env,store=redisPasskeyStore(redisEval),budget=createLiveBudget({env}),service=withPilotService,coaching=coachingStore(redisEval),main=mainVersesStore(redisEval),answers=answersStore(redisEval),member=verifyMember,answer,draft=draftGuide}={}){
 const big=new URL(req.url||'/','http://x').searchParams.get('main');
 if(big!==null){await handleMainVerses(req,res,big,{isOwner:async()=>(await verifyOwnerPasskeySession(req,{env,store})).owner===true,store:main});return;}
 const said=new URL(req.url||'/','http://x').searchParams.get('answers');
 if(said!==null){await handleBasicAnswers(req,res,said,{isOwner:async()=>(await verifyOwnerPasskeySession(req,{env,store})).owner===true,store:answers});return;}
 const pk=await verifyOwnerPasskeySession(req,{env,store});
 const coach=new URL(req.url||'/','http://x').searchParams.get('coaching');
 if(coach!==null&&!(coach==='draft'&&pk.owner===true)){await handleCoaching(req,res,coach,{owner:pk.owner===true,store:coaching});return;}
 const reserve=async()=>{
  try{await budget({costMicros:typedHold(mindModel(env))});}
  catch(e){throw Object.assign(new Error('Usage limit'),{status:e?.which?429:503});}
 };
 if(coach==='draft'){await service(req,res,'ask',()=>handleAskJeremiahUnchecked(req,res,{answer:async body=>({guide:await draft(body,{env})})}),{verifiedOwner:{secret:pk.secret,reserve}});return;}
 // Someone he invited types too, on the same Live budget. Coaching stays the owner's.
 const guest=pk.owner?null:await member(req,{env}),who=pk.owner?{secret:pk.secret}:guest&&{secret:guest.secret,id:guest.id};
 return service(req,res,'ask',()=>handleAskJeremiahUnchecked(req,res,{owner:pk.owner===true,coaching,...(answer?{answer}:{})}),who?{verifiedOwner:{...who,reserve}}:{});
}
