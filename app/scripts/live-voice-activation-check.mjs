#!/usr/bin/env node
// Offline activation check for the owner-only Jeremiah Live voice preview
// (assignment #81 7385780623, item 4). See
// prototypes/jeremiah-live/ACTIVATION_CHECKLIST.md.
//
//   node scripts/live-voice-activation-check.mjs                     # uses process.env
//   node scripts/live-voice-activation-check.mjs --env-file preview.env
//   node scripts/live-voice-activation-check.mjs --json
//
// It makes NO network call, reads no Redis, and never prints a secret value:
// secrets are reported as present or missing only. It evaluates the SAME
// functions the route uses, so "ready" here means every code lock agrees.
// Exit code: 0 when every lock is open, 2 otherwise.
import {readFileSync} from 'node:fs';
import {SCRIPT_REVIEW} from '../prototypes/jeremiah-live/safety/scripts.mjs';
import {trustedPreviewContext,previewContextBlockers} from '../prototypes/jeremiah-live/safety/previewContext.mjs';
import {createApprovedCorpus} from '../prototypes/jeremiah-live/safety/approvedCorpus.mjs';
import {LIVE_CORPUS_MANIFEST} from '../prototypes/jeremiah-live/safety/liveCorpusManifest.mjs';
import {CURRICULUM_STUDIES} from '../src/core/classroom/content/curriculumContent.js';
import {VOICE_SAFETY_ACCEPTANCE,OWNER_PRIVATE_TEST,voiceRouteAcceptance,ownerPrivateTestBlockers} from '../prototypes/jeremiah-live/voice/acceptance.mjs';
import {VOICE_PAID_APPROVAL,paidApprovalBlockers} from '../prototypes/jeremiah-live/voice/paidApproval.mjs';
import {voicePreviewGate} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {configBlockers,ttsRetirementBlockers} from '../prototypes/jeremiah-live/voice/voiceRouteHandler.mjs';
import {createVoicePipeline} from '../prototypes/jeremiah-live/voice/voicePipeline.mjs';
import {STREAMING_STT_APPROVAL,streamingSttBlockers} from '../prototypes/jeremiah-live/voice/streamingSttIntegration.mjs';
import {MODEL_RETIREMENTS} from '../server/modelRetirement.mjs';

export function parseEnvFile(text){
 const env={};
 for(const raw of String(text).split(/\r?\n/)){
  const line=raw.trim();if(!line||line.startsWith('#'))continue;
  const m=/^(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);if(!m)continue;
  let v=m[2].trim();if(/^(['"]).*\1$/.test(v))v=v.slice(1,-1);
  env[m[1]]=v;
 }
 return env;
}

const SECRET=/KEY|SECRET|TOKEN|PASSWORD/;
export function redactedEnv(env){
 const names=['VERCEL','VERCEL_ENV','VERCEL_GIT_COMMIT_REF','PILOT_RELEASE_APPROVED','JEREMIAH_LIVE_VOICE_PREVIEW','JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH','JEREMIAH_LIVE_PREVIEW_LOCALE',
  'JEREMIAH_LIVE_VOICE_BUDGET_CENTS','JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS','JEREMIAH_LIVE_VOICE_TTS_VOICE','JEREMIAH_OPENAI_MODEL_FAST','JEREMIAH_LIVE_STREAMING_STT',
  'OPENAI_API_KEY','PILOT_SESSION_SECRET','PILOT_MODEL_PRICING_JSON'];
 return Object.fromEntries(names.map(n=>[n,env[n]===undefined||env[n]===''?'(unset)':SECRET.test(n)?'(set)':n==='PILOT_MODEL_PRICING_JSON'?'(set; prices compared below)':env[n]]));
}

export function activationReport(env,{now=Date.now()}={}){
 const gate=voicePreviewGate(env,null);
 const context=trustedPreviewContext({env,ownerVerified:true});
 const corpus=createApprovedCorpus({studies:CURRICULUM_STUDIES,manifest:LIVE_CORPUS_MANIFEST});
 const never=async()=>{throw new Error('activation check makes no provider call');};
 const pipeline=createVoicePipeline({corpus,review:SCRIPT_REVIEW,acceptance:voiceRouteAcceptance(VOICE_SAFETY_ACCEPTANCE,OWNER_PRIVATE_TEST,now),context,transcribe:never,speak:never,generate:never,moderate:never});
 const sections=[
  {lock:'1. Preview gate (env; 404 when closed)',blockers:[...gate.reasons]},
  {lock:'2. Trusted owner-only adult US context',blockers:previewContextBlockers({env,ownerVerified:true}),note:'Owner identity is checked per request by the route; this assumes a verified owner.'},
  {lock:'3. Safety layer (scripts review, corpus, independent acceptance or the owner private test)',blockers:[...pipeline.blockers],note:'Acceptance mode: '+(pipeline.acceptanceMode||'none')+' (the owner private test is NOT independent acceptance).'},
  {lock:'4. Committed paid approval and env prices',blockers:paidApprovalBlockers(VOICE_PAID_APPROVAL,{env,now})},
  {lock:'5. TTS model retirement',blockers:ttsRetirementBlockers(VOICE_PAID_APPROVAL,now)},
  {lock:'6. Server configuration',blockers:configBlockers(env)},
 ];
 const stt={lock:'Optional: streaming STT (dormant; not wired)',blockers:streamingSttBlockers({sttApproval:STREAMING_STT_APPROVAL,paidApproval:VOICE_PAID_APPROVAL,env,now,context})};
 return {
  ready:sections.every(s=>s.blockers.length===0),
  checkedAt:new Date(now).toISOString(),
  env:redactedEnv(env),
  records:{
   scriptReview:{reviewed:SCRIPT_REVIEW?.reviewed===true,ref:SCRIPT_REVIEW?.approvalRef??SCRIPT_REVIEW?.reviewedBy??null},
   safetyAcceptance:{accepted:VOICE_SAFETY_ACCEPTANCE.independentSafetyAcceptance===true,reviewer:VOICE_SAFETY_ACCEPTANCE.reviewer},
   ownerPrivateTest:{inForce:ownerPrivateTestBlockers(OWNER_PRIVATE_TEST,now).length===0,ref:OWNER_PRIVATE_TEST.approvalRef,expiresAt:OWNER_PRIVATE_TEST.expiresAt,blockers:ownerPrivateTestBlockers(OWNER_PRIVATE_TEST,now)},
   paidApproval:{approved:VOICE_PAID_APPROVAL.approved===true,ref:VOICE_PAID_APPROVAL.approvalRef,expiresAt:VOICE_PAID_APPROVAL.expiresAt,capCents:VOICE_PAID_APPROVAL.capCents,models:VOICE_PAID_APPROVAL.models,voice:VOICE_PAID_APPROVAL.voice,voiceVerified:VOICE_PAID_APPROVAL.voiceVerified},
   streamingStt:{approved:STREAMING_STT_APPROVAL.approved===true,model:STREAMING_STT_APPROVAL.model,handsFree:STREAMING_STT_APPROVAL.handsFree===true},
   retirements:MODEL_RETIREMENTS,
  },
  sections,stt,
 };
}

function render(r){
 const out=[`Jeremiah Live voice preview activation check (${r.checkedAt}) — offline, no network`,'',`READY: ${r.ready?'YES — every code lock is open':'NO — the preview stays NOT ACTIVE'}`,''];
 for(const s of [...r.sections,r.stt]){out.push(`${s.blockers.length?'✗':'✓'} ${s.lock}`);for(const b of s.blockers)out.push(`    - ${b}`);if(s.note)out.push(`    (${s.note})`);}
 out.push('','Environment (secrets shown as set/unset only):');
 for(const [k,v] of Object.entries(r.env))out.push(`  ${k}=${v}`);
 out.push('','Kill switch: see ACTIVATION_CHECKLIST.md "Kill switch". Fastest: exhaust the shared ledger attempts counter (instant, all instances); then remove JEREMIAH_LIVE_VOICE_PREVIEW and redeploy.');
 return out.join('\n');
}

const isMain=process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href;
if(isMain){
 const args=process.argv.slice(2);
 const i=args.indexOf('--env-file');
 const env=i>=0?parseEnvFile(readFileSync(args[i+1],'utf8')):process.env;
 const report=activationReport(env);
 console.log(args.includes('--json')?JSON.stringify(report,null,1):render(report));
 process.exit(report.ready?0:2);
}
