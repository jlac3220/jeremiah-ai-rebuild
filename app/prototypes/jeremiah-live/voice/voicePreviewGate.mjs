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
// Exact value only; anything else leaves Live preview-only.
export const LIVE_EVERYWHERE_OWNER='owner';
export const liveEverywhere=(env={})=>env.JEREMIAH_LIVE_EVERYWHERE===LIVE_EVERYWHERE_OWNER;
export function voicePreviewGate(env={},req=null){
 const reasons=[];
 if(env.JEREMIAH_LIVE_VOICE_PREVIEW!==VOICE_PREVIEW_OPT_IN)reasons.push('gate-off');
 // Owner, Dec 16 2026 (#181): "make live available everywhere" — for the
 // owner only, on every link. This switch drops only the WHERE checks
 // (preview-only, branch, pilot host, released pilot). The opt-in above, the
 // budget caps below, the owner check, the safety lock and pricing all stay.
 const everywhere=liveEverywhere(env);
 if(!everywhere){
  if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview')reasons.push('not-preview');
  if(env.PILOT_RELEASE_APPROVED==='true')reasons.push('pilot-released');
  const branch=env.JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH;
  if(!branch||env.VERCEL_GIT_COMMIT_REF!==branch)reasons.push('branch');
  if(req&&pilotHostname(req))reasons.push('pilot-host');
 }else if(env.VERCEL!=='1')reasons.push('not-vercel');
 const caps=ledgerCaps(env);
 if(!caps.cents||!caps.attempts)reasons.push('no-budget');
 return Object.freeze({enabled:reasons.length===0,reasons:Object.freeze(reasons),caps});
}

// Owner access: Basic owner credentials, the owner `verify` session, or the
// password-free owner PASSKEY (server/ownerPasskey.mjs, #81 7391842487 after
// the owner's correction 7391641551). The passkey is a server-verified,
// owner-specific proof on top of Vercel deployment protection, never
// protection alone, and it exists only where this gate is enabled.
