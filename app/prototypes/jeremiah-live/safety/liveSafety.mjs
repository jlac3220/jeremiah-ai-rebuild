// Jeremiah Live safety composition (assignment #81 7383105978).
// SERVER ONLY, DORMANT. Builds the per-session turn authorizer the broker
// must use for EVERY delegated question, instead of the global Ask Jeremiah
// retrieval that slice 3 forwarded to. It reads no environment, holds no
// key and makes no call: the teacher (`generate`) and the moderation check
// (`moderate`) are injected and are mocks in every test.
//
// `accepted` is the release lock. It is true only when ALL of these hold:
//  - the fixed scripts carry an owner review (scripts.mjs) that covers a
//    trusted owner-only, adult, US preview context (previewContext.mjs);
//  - an independent safety acceptance record is passed in (none exists);
//  - a pinned corpus, a teacher and a moderation check are all injected.
// The broker refuses to open a session while `accepted` is false, and also
// while the provider cannot hold audio for authorization (protocol.mjs).
import {SCRIPT_REVIEW,scriptsReviewed} from './scripts.mjs';
import {isTrustedPreviewContext} from './previewContext.mjs';
import {createTurnAuthorizer} from './turnAuthorizer.mjs';

export function createLiveSafety({corpus,generate,moderate,review=SCRIPT_REVIEW,acceptance=null,context=null,clock,setTimer,clearTimer,config}={}){
 const blockers=[];
 // The owner approval is provisional and scoped (owner-only, adult, US):
 // without a trusted preview context it does not count (previewContext.mjs).
 if(!isTrustedPreviewContext(context))blockers.push('no-trusted-preview-context');
 if(!scriptsReviewed(review,{audience:'adult',context}))blockers.push('safety-scripts-unreviewed');
 if(acceptance?.independentSafetyAcceptance!==true||typeof acceptance?.reviewer!=='string'||!acceptance.reviewer)blockers.push('no-independent-safety-acceptance');
 if(!corpus||typeof corpus.retrieve!=='function')blockers.push('no-pinned-corpus');
 if(typeof generate!=='function')blockers.push('no-teacher');
 if(typeof moderate!=='function')blockers.push('no-moderation');
 const sessions=new Map();
 const timing={...(clock?{clock}:{}),...(setTimer&&clearTimer?{setTimer,clearTimer}:{})};
 // Live is an adult owner trial (#70 7382680483): the audience is pinned to
 // adult here, by the server, for the owner principal only.
 function forSession(sessionRef){
  if(!sessions.has(sessionRef))sessions.set(sessionRef,{authorizer:createTurnAuthorizer({sessionId:sessionRef,corpus,audience:'adult',generate,moderate,config,...timing}),turn:0});
  return sessions.get(sessionRef);
 }
 // A delegated question from the trusted sideband. Returns only text the
 // authorizer approved; anything else becomes the fixed "unavailable" line.
 async function authorizeDelegation({sessionRef,question}){
  const s=forSession(sessionRef);
  const d=await s.authorizer.authorizeTurn({turnId:++s.turn,transcript:question,final:true});
  return d;
 }
 // Stateless requests (voice preview): a fresh authorizer per request,
 // restored from server-signed continuity state. Same pinned corpus,
 // adult audience, teacher and moderation as forSession.
 function restoreSession(sessionRef,initialState=null){
  return createTurnAuthorizer({sessionId:sessionRef,corpus,audience:'adult',generate,moderate,config,initialState,...timing});
 }
 return Object.freeze({
  accepted:blockers.length===0,restoreSession,blockers:Object.freeze(blockers),
  corpusVersion:corpus?.version??null,
  forSession,authorizeDelegation,
  endSession:sessionRef=>sessions.delete(sessionRef),
 });
}
