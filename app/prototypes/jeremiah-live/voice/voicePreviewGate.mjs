// Owner-only Jeremiah Live voice preview gate (assignment #81 7383683310).
// Every input is a server-set environment value; no request header can open
// it. The route answers 404 (as if it did not exist) unless ALL hold:
//  - JEREMIAH_LIVE_VOICE_PREVIEW is exactly the owner opt-in value;
//  - this is a Vercel PREVIEW deployment of the configured branch (never
//    production; never pilot.jeremiah.app; never with the pilot released);
//  - a positive trial budget and attempt cap are set (code caps them).
// Passing the gate does NOT start anything paid: the route then still needs
// the owner, the safety acceptance lock, verified pricing, a key and Redis.
import {pilotHostname} from '../../../server/pilotCapabilities.mjs';
import {ledgerCaps} from './voiceLedger.mjs';

export const VOICE_PREVIEW_OPT_IN='owner-approved-voice-preview';
export function voicePreviewGate(env={},req=null){
 const reasons=[];
 if(env.JEREMIAH_LIVE_VOICE_PREVIEW!==VOICE_PREVIEW_OPT_IN)reasons.push('gate-off');
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview')reasons.push('not-preview');
 if(env.PILOT_RELEASE_APPROVED==='true')reasons.push('pilot-released');
 const branch=env.JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH;
 if(!branch||env.VERCEL_GIT_COMMIT_REF!==branch)reasons.push('branch');
 if(req&&pilotHostname(req))reasons.push('pilot-host');
 const caps=ledgerCaps(env);
 if(!caps.cents||!caps.attempts)reasons.push('no-budget');
 return Object.freeze({enabled:reasons.length===0,reasons:Object.freeze(reasons),caps});
}

// Password-free owner access ONLY on the isolated preview deployment, when
// separately opted in. Who can reach a preview URL at all is decided by the
// owner's Vercel deployment protection. Host checks only narrow further.
export function voicePreviewOwner(req,env={}){
 if(env.JEREMIAH_LIVE_VOICE_PREVIEW_NO_LOGIN!=='true')return false;
 if(!voicePreviewGate(env,req).enabled)return false;
 const host=String(req.headers?.host||'').trim().toLowerCase().split(':')[0];
 return host.endsWith('.vercel.app')&&[env.VERCEL_URL,env.VERCEL_BRANCH_URL].some(h=>h&&h.toLowerCase()===host);
}
