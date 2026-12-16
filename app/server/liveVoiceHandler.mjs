// Composition for /api/jeremiah/live-voice (assignment #81 7383683310).
// Real dependencies are wired here and only here; the gate, owner check,
// safety lock, ledger and pilot budget are enforced in voiceRouteHandler.mjs.
import {withPilotService,reserveProviderCall,redisEval,session} from './pilotSecurity.mjs';
import {ownerOnly} from './practiceTranscribeHandler.mjs';
import {openAIRequest} from './openaiService.mjs';
import {sendJson} from './httpUtils.mjs';
import {CURRICULUM_STUDIES} from '../src/core/classroom/content/curriculumContent.js';
import {createApprovedCorpus} from '../prototypes/jeremiah-live/safety/approvedCorpus.mjs';
import {LIVE_CORPUS_MANIFEST} from '../prototypes/jeremiah-live/safety/liveCorpusManifest.mjs';
import {voicePreviewGate} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {createVoiceRouteHandler} from '../prototypes/jeremiah-live/voice/voiceRouteHandler.mjs';

import {redisPasskeyStore,verifyOwnerPasskeySession} from './ownerPasskey.mjs';

let handler=null,handlerSecret=null;
// Owners verified by passkey on THIS request (server-side check only; a
// request header can never add an entry).
const passkeyVerified=new WeakSet();
// Owner credentials, the owner `verify` session, or a server-verified owner
// passkey session (ownerPasskey.mjs, #81 7391842487). No anonymous path.
const isOwner=req=>ownerOnly(req)||passkeyVerified.has(req);
export async function handleLiveVoice(req,res,{store=redisPasskeyStore(redisEval)}={}){
 // Gate first: with it off the route is indistinguishable from absent.
 if(!voicePreviewGate(process.env,req).enabled){sendJson(res,404,{error:'Not found.'});return;}
 const pk=await verifyOwnerPasskeySession(req,{env:process.env,store});
 if(pk.owner)passkeyVerified.add(req);
 // The preview has no PILOT_SESSION_SECRET: a passkey owner's voice session
 // tokens are signed with the server-generated, branch-scoped secret.
 const secret=process.env.PILOT_SESSION_SECRET||(pk.owner?pk.secret:null);
 // One handler per warm instance (keeps the fixed-script audio cache).
 if(!handler||handlerSecret!==secret){
  handlerSecret=secret;
  handler=createVoiceRouteHandler({env:secret&&!process.env.PILOT_SESSION_SECRET?{...process.env,PILOT_SESSION_SECRET:secret}:process.env,gate:voicePreviewGate,isOwner,
   principalOf:req=>session(req)?.id||'owner',corpus:createApprovedCorpus({studies:CURRICULUM_STUDIES,manifest:LIVE_CORPUS_MANIFEST}),
   request:openAIRequest,evalFn:redisEval,pilotReserve:reserveProviderCall,quietSpeech:true,openingGreeting:true});
 }
 await withPilotService(req,res,'live-voice',()=>handler(req,res),{exposeReason:true,...(pk.owner?{verifiedOwner:{secret:pk.secret}}:{})});
}
