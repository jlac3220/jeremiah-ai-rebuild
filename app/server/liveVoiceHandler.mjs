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
import {voicePreviewGate,voicePreviewOwner} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {createVoiceRouteHandler} from '../prototypes/jeremiah-live/voice/voiceRouteHandler.mjs';

let handler=null;
const isOwner=req=>ownerOnly(req)||voicePreviewOwner(req,process.env);
export async function handleLiveVoice(req,res){
 // Gate first: with it off the route is indistinguishable from absent.
 if(!voicePreviewGate(process.env,req).enabled){sendJson(res,404,{error:'Not found.'});return;}
 // One handler per warm instance (keeps the fixed-script audio cache).
 handler||=createVoiceRouteHandler({env:process.env,gate:voicePreviewGate,isOwner,
  principalOf:req=>session(req)?.id||'owner',corpus:createApprovedCorpus({studies:CURRICULUM_STUDIES,manifest:LIVE_CORPUS_MANIFEST}),
  request:openAIRequest,evalFn:redisEval,pilotReserve:reserveProviderCall});
 await withPilotService(req,res,'live-voice',()=>handler(req,res),{exposeReason:true,trustedOwner:r=>voicePreviewOwner(r,process.env)});
}
