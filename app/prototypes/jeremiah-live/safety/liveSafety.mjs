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
import {ownerPrivateTestBlockers} from '../voice/acceptance.mjs';

export function createLiveSafety({corpus,generate,moderate,review=SCRIPT_REVIEW,acceptance=null,context=null,clock,setTimer,clearTimer,config}={}){
 const blockers=[];
 // The owner approval is provisional and scoped (owner-only, adult, US):
 // without a trusted preview context it does not count (previewContext.mjs).
 if(!isTrustedPreviewContext(context))blockers.push('no-trusted-preview-context');
 if(!scriptsReviewed(review,{audience:'adult',context}))blockers.push('safety-scripts-unreviewed');
 // Independent acceptance, OR (voice preview route only) the owner's own
 // private-test authorization (acceptance.mjs OWNER_PRIVATE_TEST), which is
 // reported as such and never as independent acceptance.
 const independent=acceptance?.independentSafetyAcceptance===true&&typeof acceptance?.reviewer==='string'&&Boolean(acceptance.reviewer);
 const ownerTest=!independent&&acceptance?.ownerPrivateTest!==undefined&&ownerPrivateTestBlockers(acceptance.ownerPrivateTest,acceptance.ownerPrivateTestCheckedAt??Date.now()).length===0;
 if(!independent&&!ownerTest)blockers.push('no-independent-safety-acceptance');
 const acceptanceMode=independent?'independent':ownerTest?'owner-private-test':null;
 if(!corpus||typeof corpus.retrieve!=='function')blockers.push('no-pinned-corpus');
 if(typeof generate!=='function')blockers.push('no-teacher');
 if(typeof moderate!=='function')blockers.push('no-moderation');
 // Every path built here can reach PAID providers (Live relay, voice
 // preview): the speculative teacher call is never allowed, whatever the
 // caller passes (Codex #97 7385937288 finding 5). Only the offline latency
 // study (latency/controlledTurn.mjs) builds an authorizer with it on.
 config={...(config||{}),parallelInputModeration:false};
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
 // Delivery of a delegated decision (Codex #96 finding 1). Redeems the
 // decision's single-use authorization at delivery: it must be this
 // session's, for its CURRENT turn, unexpired, unused, for exactly the
 // decision's text and minted under the current assessment state. Returns
 // {turnId,text} or null; the caller delivers nothing on null.
 function redeemDelegation({sessionRef,decision}={}){
  const s=sessions.get(sessionRef);
  if(!s||!decision?.authorization||typeof decision.speech?.text!=='string')return null;
  if(decision.turnId!==s.turn||decision.authorization.turnId!==s.turn)return null;
  return s.authorizer.redeem(decision.authorization,decision.speech.text);
 }
 // Server-only assessment state for a live session (assessed recall on/off,
 // protected passages). A change supersedes pending decisions and revokes
 // unredeemed authorizations (turnAuthorizer.setAssessment).
 function setAssessment(sessionRef,assessment){forSession(sessionRef).authorizer.setAssessment(assessment);}
 // Stateless requests (voice preview): a fresh authorizer per request,
 // restored from server-signed continuity state. Same pinned corpus,
 // adult audience, teacher and moderation as forSession.
 // `assessment` is server-only (surfaceContext.mjs surfaceAssessment): the
 // lesson-assessment / practice-recall hold and its protected passage text.
 function restoreSession(sessionRef,initialState=null,{assessment}={}){
  return createTurnAuthorizer({sessionId:sessionRef,corpus,audience:'adult',generate,moderate,config,initialState,...(assessment?{assessment}:{}),...timing});
 }
 return Object.freeze({
  accepted:blockers.length===0,acceptanceMode,restoreSession,blockers:Object.freeze(blockers),
  corpusVersion:corpus?.version??null,
  forSession,authorizeDelegation,redeemDelegation,setAssessment,
  endSession:sessionRef=>sessions.delete(sessionRef),
 });
}
