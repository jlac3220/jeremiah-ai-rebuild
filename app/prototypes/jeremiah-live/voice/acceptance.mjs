import {ownerRenewal, renewedOwnerPreview} from './ownerRenewal.mjs';
// Independent safety acceptance record for the Jeremiah Live voice preview
// (assignment #81 7383683310; owner decision #70 7382804638: "Independent
// acceptance tests before release").
//
// This is a COMMITTED record, deliberately not an environment variable: it
// can only change through a reviewed commit that names the reviewer and the
// evidence. While it is false, the voice pipeline and route refuse every
// session, whatever the deployment settings say.
export const VOICE_SAFETY_ACCEPTANCE=Object.freeze({
 independentSafetyAcceptance:false,
 reviewer:null,
 evidence:null,
 scope:'owner-only adult voice preview, corpus live-corpus-2026-12-06.1 (OG and NB)',
 pending:'Codex independent safety acceptance of #96 + this slice, including real-model classification on synthetic adult prompts',
});

// Owner PRIVATE TEST authorization (assignment #81 7390915920; owner
// direction relayed #81 7390674693: "Owner explicitly authorizes immediate
// real private voice test within existing $3 cap ... Keep actual
// standards-only safeguards and owner authentication; do not fake
// independent acceptance").
//
// This is NOT independent acceptance and never claims to be:
// `independentSafetyAcceptance` above stays false, the status route reports
// both separately, and the screen labels the session "owner private test, not
// independently accepted". It only lets the OWNER run the voice preview while
// independent acceptance is pending. Every other lock still applies: the
// preview gate (branch-scoped Vercel preview only), owner credentials, the
// trusted adult US context, the owner-reviewed scripts, the pinned corpus,
// both moderation passes, deterministic validation, single-use speech
// authorization, the committed paid approval and the single $3 ledger.
// It is honoured ONLY by the voice preview route (voiceRouteHandler.mjs);
// the Live relay broker never receives it. It expires on its own.
export const OWNER_PRIVATE_TEST=Object.freeze({
 authorized:true,
 approvalRef:'#81 7390674693',
 confirmedRef:'#81 7390915920',
 approvedBy:'owner',
 scope:'owner-private-test',
 audience:'adult',
 expiresAt:'2026-12-10T20:00:00Z',
});
const renewedTest = Object.freeze({...OWNER_PRIVATE_TEST, ...ownerRenewal, confirmedRef:ownerRenewal.approvalRef});
export function privateTestForPreview(env) {
 return renewedOwnerPreview(env) ? renewedTest : OWNER_PRIVATE_TEST;
}
const OWNER_TEST_REF=/^#(70|81) \d{6,}$/;
// Fixed codes; [] means the owner private test is in force at `now`.
export function ownerPrivateTestBlockers(rec,now=Date.now()){
 if(!rec||rec.authorized!==true)return ['owner-test-not-authorized'];
 const b=[];
 if(typeof rec.approvalRef!=='string'||!OWNER_TEST_REF.test(rec.approvalRef))b.push('owner-test-ref-invalid');
 if(rec.approvedBy!=='owner')b.push('owner-test-not-owner');
 if(rec.scope!=='owner-private-test'||rec.audience!=='adult')b.push('owner-test-scope');
 const exp=Date.parse(rec.expiresAt);
 // At most 14 days from approval: a private test, not a standing release.
 if(!Number.isFinite(exp))b.push('owner-test-no-expiry');
 else if(exp<=now)b.push('owner-test-expired');
 else if(exp-now>14*24*3600*1000)b.push('owner-test-expiry-too-long');
 return b;
}
// The acceptance the voice preview route passes to the safety layer: the
// independent record when it exists, otherwise the independent record PLUS
// the owner private test (which liveSafety checks separately and reports as
// `acceptanceMode:'owner-private-test'`). Never sets independentSafetyAcceptance.
export function voiceRouteAcceptance(acceptance=VOICE_SAFETY_ACCEPTANCE,ownerTest=OWNER_PRIVATE_TEST,now=Date.now()){
 if(acceptance?.independentSafetyAcceptance===true)return acceptance;
 return Object.freeze({...acceptance,independentSafetyAcceptance:false,ownerPrivateTest:ownerTest,ownerPrivateTestCheckedAt:now});
}
