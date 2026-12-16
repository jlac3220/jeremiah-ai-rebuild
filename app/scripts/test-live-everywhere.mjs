// Live everywhere, owner only (owner, Dec 16 2026, #181). Offline: no network,
// no Redis, no provider.
import assert from 'node:assert/strict';
import {voicePreviewGate,VOICE_PREVIEW_OPT_IN,liveEverywhere} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {passkeyConfig,ownerPasskeyHosts} from '../server/ownerPasskey.mjs';
import {voicePreviewPaidApproval} from '../prototypes/jeremiah-live/voice/paidApproval.mjs';
import {renewedOwnerPreview} from '../prototypes/jeremiah-live/voice/ownerRenewal.mjs';
import {buildFlags} from '../buildFlags.mjs';
import {ownerLiveVisible} from '../src/features/live/ownerLive.js';

const TRIAL='codex/jeremiah-iphone-trial',BRANCH_URL='jeremiah-ai-pilot-git-codex-jer-17e222-jlace3320-3949s-projects.vercel.app';
const base=(extra={})=>({VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:TRIAL,VERCEL_BRANCH_URL:BRANCH_URL,
 JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:TRIAL,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'60',...extra});
const req=host=>({headers:{host}});
const PROD={VERCEL_ENV:'production'};
const ON={JEREMIAH_LIVE_EVERYWHERE:'owner'};

// 1. Gate: without the switch nothing changes.
assert.equal(voicePreviewGate(base(),req(BRANCH_URL)).enabled,true,'preview branch link: on, as before');
assert.deepEqual([...voicePreviewGate(base(PROD),req(BRANCH_URL)).reasons],['not-preview'],'production: off without the switch');
assert.ok(voicePreviewGate(base(),req('pilot.jeremiah.app')).reasons.includes('pilot-host'),'pilot host: off without the switch');
assert.equal(liveEverywhere({JEREMIAH_LIVE_EVERYWHERE:'true'}),false,'only the exact value turns it on');
// With the switch: production and the pilot host pass the WHERE checks...
assert.equal(voicePreviewGate(base({...PROD,...ON}),req('pilot.jeremiah.app')).enabled,true,'pilot host with the switch');
assert.equal(voicePreviewGate(base({...PROD,...ON,PILOT_RELEASE_APPROVED:'true'}),req('pilot.jeremiah.app')).enabled,true,'released pilot with the switch');
// ...but the opt-in and the budget still hold, and it must be a Vercel deployment.
assert.ok(voicePreviewGate(base({...PROD,...ON,JEREMIAH_LIVE_VOICE_PREVIEW:''}),req('pilot.jeremiah.app')).reasons.includes('gate-off'));
assert.ok(voicePreviewGate(base({...PROD,...ON,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'0'}),req('pilot.jeremiah.app')).reasons.includes('no-budget'));
assert.deepEqual([...voicePreviewGate({...base(ON),VERCEL:''},req('localhost')).reasons],['not-vercel']);

// 2. Passkey: one enrollment per address; the branch link keeps its existing keys.
const now=Date.parse('2026-12-16T18:00:00Z');
const env=base({...PROD,...ON,JEREMIAH_OWNER_PASSKEY_HOSTS:'pilot.jeremiah.app, jeremiah-ai-pilot.vercel.app, bad host, https://x.example'});
assert.deepEqual(ownerPasskeyHosts(env),['pilot.jeremiah.app','jeremiah-ai-pilot.vercel.app'],'plain host names only');
const branchCfg=passkeyConfig(env,req(BRANCH_URL),now);
assert.deepEqual([branchCfg.enabled,branchCfg.rpId,branchCfg.scope],[true,BRANCH_URL,TRIAL],'branch link: same RP and same storage scope as before');
const pilotCfg=passkeyConfig(env,req('pilot.jeremiah.app'),now);
assert.deepEqual([pilotCfg.enabled,pilotCfg.rpId,pilotCfg.origin,pilotCfg.scope],[true,'pilot.jeremiah.app','https://pilot.jeremiah.app',TRIAL+'@pilot.jeremiah.app'],'pilot: its own RP and its own storage');
assert.equal(passkeyConfig(env,req('evil.example'),now).enabled,false,'unlisted host: off');
assert.equal(passkeyConfig(env,req('PILOT.jeremiah.app.evil.example'),now).enabled,false,'host must match exactly');
assert.equal(passkeyConfig(base({...PROD,JEREMIAH_OWNER_PASSKEY_HOSTS:'pilot.jeremiah.app'}),req('pilot.jeremiah.app'),now).enabled,false,'host list alone does nothing without the switch');
assert.equal(passkeyConfig(base({JEREMIAH_OWNER_PASSKEY_HOSTS:'pilot.jeremiah.app'}),req('pilot.jeremiah.app'),now).enabled,false,'preview without the switch: pilot host stays off');

// 3. Paid approval: production builds of the trial branch share the renewed owner approval (same cap) only with the switch.
assert.equal(renewedOwnerPreview(base(PROD)),false);
assert.equal(renewedOwnerPreview(base({...PROD,...ON})),true);
assert.equal(renewedOwnerPreview(base({...PROD,...ON,VERCEL_GIT_COMMIT_REF:'main'})),false,'other branches never');
assert.equal(voicePreviewPaidApproval(base({...PROD,...ON})),voicePreviewPaidApproval(base()),'same approval record and cap as the iPhone preview');

// 4. Client build flag and owner-only visibility.
assert.equal(buildFlags({VERCEL_ENV:'production'}).liveMockPreview,false);
assert.equal(buildFlags({VERCEL_ENV:'production',VITE_LIVE_EVERYWHERE:'owner'}).liveMockPreview,true);
assert.equal(buildFlags({VERCEL_ENV:'production',VITE_LIVE_EVERYWHERE:'owner',VITE_OG1_EVALUATION:'true'}).liveMockPreview,false);
assert.equal(ownerLiveVisible({available:false,verified:true},'?owner=1'),false,'route closed: never');
assert.equal(ownerLiveVisible({available:true,verified:false},''),false,'reviewers: no Live button');
assert.equal(ownerLiveVisible({available:true,verified:true},''),true,'verified owner: button');
assert.equal(ownerLiveVisible({available:true,verified:false},'?owner=1'),true,'owner sign-in entry (server still refuses non-owners)');
console.log('PASS live everywhere: owner-only on every link; preview behaviour unchanged without the switch.');
