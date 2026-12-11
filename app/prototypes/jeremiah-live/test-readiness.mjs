// Owner-only Live activation READINESS evidence (assignment #81 7389831940).
// Offline only: no network beyond a throwaway 127.0.0.1 redis-server (skipped
// when not installed), no paid call, no env read, no change to any record.
// Run from app/: node prototypes/jeremiah-live/test-readiness.mjs
//
// It proves three things READINESS.md relies on:
//  A. With a COMPLETE synthetic configuration, the shipped committed records
//     are the only locks still closed (independent acceptance + paid approval),
//     and production / pilot / wrong-branch deployments stay closed anyway.
//  B. The quarantine -> disable -> drain -> decide -> recycle drill keeps every
//     invariant WITHOUT treating a client timeout as proof that provider work
//     ended: in-flight cost is already charged, and nothing new can be charged
//     or sent while quarantined.
//  C. Every test the READINESS.md acceptance matrix cites actually exists.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {respClient} from './testRespClient.mjs';
import {speechLockTwin} from './testSpeechLockTwin.mjs';
import * as DS from './voice/durableState.mjs';
import {VOICE_LEDGER} from './voice/voiceLedger.mjs';
import {VOICE_PAID_APPROVAL,paidApprovalBlockers,ADAPTER_MODELS,SHARED_CAP_CENTS} from './voice/paidApproval.mjs';
import {VOICE_SAFETY_ACCEPTANCE,OWNER_PRIVATE_TEST} from './voice/acceptance.mjs';
import {voicePreviewGate} from './voice/voicePreviewGate.mjs';
import {ttsRetirementBlockers} from './voice/voiceRouteHandler.mjs';
import {SCRIPT_REVIEW} from './safety/scripts.mjs';

const tests=[];const test=(n,f)=>tests.push([n,f]);
const NOW=Date.parse('2026-12-03T20:00:00Z');
const TEACHER='teacher-model-under-test';
// Synthetic, test-only prices. NOT provider prices and NOT a proposal.
const PRICING=Object.freeze({'whisper-1':{transcriptionUsdPerMinute:0.5},'gpt-4o-mini-tts':{maxAuthoredClipUsd:0.5},'tts-1':{usdPerMillionChars:15},[TEACHER]:{inputUsdPerMillion:5,outputUsdPerMillion:20}});
const BRANCH='claude/owner-live-preview';
const FULL_ENV=Object.freeze({
 VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:BRANCH,
 JEREMIAH_LIVE_VOICE_PREVIEW:'owner-approved-voice-preview',JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:BRANCH,
 JEREMIAH_LIVE_PREVIEW_LOCALE:'US',JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',
 JEREMIAH_LIVE_VOICE_TTS_VOICE:'onyx',JEREMIAH_OPENAI_MODEL_FAST:TEACHER,
 PILOT_MODEL_PRICING_JSON:JSON.stringify(PRICING),OPENAI_API_KEY:'sk-test-never-printed',PILOT_SESSION_SECRET:'s'.repeat(40),
});
const SYNTH_APPROVAL=Object.freeze({...VOICE_PAID_APPROVAL,approved:true,approvalRef:'#81 7389831940',approvedBy:'owner',expiresAt:'2026-12-10T00:00:00Z',
 voice:'onyx',voiceVerified:true,voiceEvidence:'test fixture only',models:{...ADAPTER_MODELS,tts:'tts-1',teacher:TEACHER},pricing:PRICING,pricingEvidence:'test fixture only'});
// The complete configuration uses the character-billed speech profile, the
// only one with an enforceable pre-call cost ceiling (#81 7414709458).

// ---------------- A. readiness: only the committed records remain ----------------
test('A1: with a complete configuration, the ONLY closed lock is the paid approval (owner private test in force; independent acceptance still false)',async()=>{
 const {activationReport}=await import('../../scripts/live-voice-activation-check.mjs');
 const r=activationReport(FULL_ENV,{now:NOW});
 assert.equal(r.ready,false);
 const closed=r.sections.flatMap(s=>s.blockers).sort();
 assert.deepEqual(closed,['paid-not-approved']);
 // The same configuration with Marin also reports the unenforceable speech bound.
 const marin=activationReport({...FULL_ENV,JEREMIAH_LIVE_VOICE_TTS_VOICE:'marin'},{now:NOW}).sections.flatMap(s=>s.blockers);
 assert.ok(marin.includes('tts-cost-bound-unenforceable'),'Marin is refused');
 assert.equal(r.records.safetyAcceptance.accepted,false);assert.equal(r.records.ownerPrivateTest.inForce,true);
 // After the owner test expires, independent acceptance is required again.
 const later=activationReport(FULL_ENV,{now:Date.parse(OWNER_PRIVATE_TEST.expiresAt)+1});
 assert.ok(later.sections.flatMap(s=>s.blockers).includes('no-independent-safety-acceptance'));
 assert.ok(!JSON.stringify(r).includes('sk-test-never-printed'),'secrets never printed');
 // The shipped records themselves.
 assert.equal(VOICE_SAFETY_ACCEPTANCE.independentSafetyAcceptance,false);
 assert.equal(VOICE_PAID_APPROVAL.approved,false);assert.equal(VOICE_PAID_APPROVAL.voiceVerified,false);
 assert.equal(VOICE_PAID_APPROVAL.pricing,null);assert.equal(VOICE_PAID_APPROVAL.capCents,SHARED_CAP_CENTS);assert.equal(SHARED_CAP_CENTS,300);
 assert.equal(SCRIPT_REVIEW.wordingSha256,'acb9ef65e259437d728270aa8d7ced596d59d8881632eab4482e328373b3fc2f');
});
test('owner trial approval is confined to the designated preview and $1',async()=>{
 const {activationReport}=await import('../../scripts/live-voice-activation-check.mjs');
 const branch='claude/modest-knuth-suj0aa';
 const env={...FULL_ENV,VERCEL_GIT_COMMIT_REF:branch,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:branch,
  JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'100',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna',
  PILOT_MODEL_PRICING_JSON:JSON.stringify({'whisper-1':{transcriptionUsdPerMinute:0.006},
   'tts-1':{usdPerMillionChars:15},'gpt-6-luna':{inputUsdPerMillion:0.10,outputUsdPerMillion:0.50}})};
 const report=activationReport(env,{now:Date.parse('2026-12-04T15:00:00Z')});
 assert.equal(report.ready,true,JSON.stringify(report.sections));
 assert.equal(report.records.paidApproval.capCents,100);
 const trial='codex/jeremiah-iphone-trial';
 const renewed={...env,VERCEL_GIT_COMMIT_REF:trial,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:trial,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'200',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'1000'};
 const expires=Date.parse('2026-12-19T06:00:00Z');
 assert.equal(activationReport(renewed,{now:expires-1}).ready,true);
 assert.equal(activationReport(renewed,{now:expires}).ready,false);
 assert.equal(activationReport({...renewed,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'201'},{now:expires-1}).ready,false);
 assert.equal(activationReport({...env,VERCEL_ENV:'production'},{now:NOW}).records.paidApproval.approved,false);
 assert.equal(activationReport(env,{now:Date.parse('2026-12-10T20:00:00Z')}).ready,false);
});
test('A2: a synthetic owner approval that names the adapter models, verified voice and EQUAL prices clears the paid lock; each deviation re-closes it',()=>{
 assert.deepEqual(paidApprovalBlockers(SYNTH_APPROVAL,{env:FULL_ENV,now:NOW}),[]);
 assert.deepEqual(ttsRetirementBlockers(SYNTH_APPROVAL,NOW),[]);
 const has=(patch,code,env=FULL_ENV)=>assert.ok(paidApprovalBlockers({...SYNTH_APPROVAL,...patch},{env,now:NOW}).includes(code),code);
 has({voiceVerified:false},'voice-unverified');
 has({pricingEvidence:null},'pricing-unverified');
 has({capCents:301},'approval-cap-invalid');
 has({expiresAt:'2026-12-01T00:00:00Z'},'approval-expired');
 has({approvalRef:'chat'},'approval-ref-invalid');
 has({models:{...SYNTH_APPROVAL.models,tts:'gpt-4o-mini-tts'}},'model-not-approved:tts');
 // Marin: no documented pre-call ceiling, so it stays closed even fully configured.
 const MARIN_ENV={...FULL_ENV,JEREMIAH_LIVE_VOICE_TTS_VOICE:'marin'};
 has({voice:'marin',models:{...SYNTH_APPROVAL.models,tts:'gpt-4o-mini-tts'}},'tts-cost-bound-unenforceable',MARIN_ENV);
 has({},'voice-not-approved',MARIN_ENV);
 has({},'teacher-model-not-approved',{...FULL_ENV,JEREMIAH_OPENAI_MODEL_FAST:'other-model'});
 has({},'price-mismatch:tts',{...FULL_ENV,PILOT_MODEL_PRICING_JSON:JSON.stringify({...PRICING,'tts-1':{usdPerMillionChars:30}})});
 has({},'budget-exceeds-approval',{...FULL_ENV,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'400'});
 // An approval may not outlive the documented (unverified) TTS shutdown date.
 assert.deepEqual(ttsRetirementBlockers({...SYNTH_APPROVAL,expiresAt:'2027-01-07T00:00:00Z'},NOW),['approval-outlives-tts-model']);
});
test('A3: the full configuration never opens production, the released pilot, another branch or the pilot host',()=>{
 assert.equal(voicePreviewGate(FULL_ENV,null).enabled,true,'baseline: the preview branch opens the gate');
 assert.ok(voicePreviewGate({...FULL_ENV,VERCEL_ENV:'production'},null).reasons.includes('not-preview'));
 assert.ok(voicePreviewGate({...FULL_ENV,PILOT_RELEASE_APPROVED:'true'},null).reasons.includes('pilot-released'));
 assert.ok(voicePreviewGate({...FULL_ENV,VERCEL_GIT_COMMIT_REF:'main'},null).reasons.includes('branch'));
 assert.ok(voicePreviewGate({...FULL_ENV,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:''},null).reasons.includes('no-budget'));
 assert.ok(voicePreviewGate(FULL_ENV,{headers:{host:'pilot.jeremiah.app'}}).reasons.includes('pilot-host'));
});

// ---------------- B. offline quarantine / disable / drain / recycle drill ----------------
const VOICE='marin',CAP={attemptCap:600,microsCap:3_000_000};
function twinEval(){
 const kv=new Map();
 const evalFn=async(script,keys,args)=>{
  const t=speechLockTwin(kv,script,keys,args);if(t!==undefined)return t;
  if(script===DS.MARKER_GET)return kv.has(keys[0])?String(kv.get(keys[0])):null;
  if(script===DS.MARKER_SET){kv.set(keys[0],args[0]);return 1;}
  throw new Error('unexpected script');
 };
 return {evalFn,get:async k=>kv.has(k)?String(kv.get(k)):null,set:async(k,v)=>{kv.set(k,String(v));}};
}
async function withRealRedis(fn){
 if(spawnSync('redis-server',['--version']).status!==0)return 'skip';
 const port=20000+Math.floor(Math.random()*20000);
 const srv=spawn('redis-server',['--port',String(port),'--bind','127.0.0.1','--save','','--appendonly','no','--protected-mode','yes'],{stdio:'ignore'});
 try{
  let c;for(let i=0;i<50;i++){try{c=respClient(port);await c.ready;break;}catch{c=null;await new Promise(r=>setTimeout(r,100));}}
  assert.ok(c,'redis-server started');
  const evalFn=async(script,keys,args)=>{const r=await c.cmd(['EVAL',script,keys.length,...keys,...args]);if(r&&r.error)throw new Error(r.error);return r;};
  try{await fn({evalFn,get:k=>c.cmd(['GET',k]),set:(k,v)=>c.cmd(['SET',k,String(v)])});}finally{c.close();}
 }finally{srv.kill('SIGKILL');}
}
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code;}};
async function drill(R){
 const A=DS.DURABLE_KEYS.attempts,M=DS.DURABLE_KEYS.micros,LOCK=DS.DURABLE_KEYS.speechLock(VOICE),MARK=DS.DURABLE_KEYS.voiceRejected(VOICE);
 const ledger=async()=>({attempts:Number(await R.get(A)||0),micros:Number(await R.get(M)||0)});
 const reserve=(nonce,now,micros=50_000)=>DS.reserveSpeech(R.evalFn,{voice:VOICE,nonce,attemptCap:CAP.attemptCap,microsCap:CAP.microsCap,micros,now});
 // 0. An instance takes the lock and its request's outcome is never confirmed
 //    (crash / lost reply). The provider may STILL be working on it.
 const holder=randomUUID();
 assert.equal(await code(reserve(holder,NOW)),'ok');
 const charged=await ledger();
 assert.deepEqual(charged,{attempts:1,micros:50_000},'the in-flight request was charged its upper bound BEFORE it was sent');
 const lockValue=await R.get(LOCK);
 // 1. QUARANTINE: recovery mode + exhausted attempts. Nothing new is charged.
 await DS.ownerBeginSpeechRecovery(R.evalFn,VOICE,{ref:'#81 7389831940'});
 const savedAttempts=charged.attempts;await R.set(A,CAP.attemptCap);
 for(const t of [NOW,NOW+1,NOW+DS.SPEECH_LOCK_STALE_MS*10])
  assert.equal(await code(reserve(randomUUID(),t)),'voice_lock_recovering','quarantined at any time, by any instance');
 assert.equal(await code(reserve(holder,NOW+1000)),'voice_lock_recovering','even the holder cannot resend');
 assert.deepEqual(await ledger(),{attempts:CAP.attemptCap,micros:50_000},'quarantine charges nothing');
 // 2-3. DISABLE + DRAIN are external (revoke key, remove gate var, redeploy);
 //      the drill models their effect: no instance holds the old key, so the
 //      only remaining provider activity is the already-charged request.
 //      Its late outcome can only fail closed: a late verified rejection always
 //      writes the marker (`test-voice.mjs` "Codex #107 F3").
 // 4. DECIDE (owner, from provider usage/logs, never from a timeout).
 //    a) Outcome NOT established -> leave the lock (or set the marker): the
 //       voice stays off; no deletion happens on the strength of elapsed time.
 assert.equal(await R.get(LOCK),lockValue,'quarantine and drain never delete the lock by themselves');
 //    b) Outcome established as not-a-rejection -> atomic compare-and-delete
 //       of the exact value inspected (the stale-age guard is kept, but is a
 //       belt, not the proof).
 assert.equal(await DS.ownerRecoverSpeechLock(R.evalFn,VOICE,{expectedValue:'someone-else|1',now:NOW+DS.SPEECH_LOCK_STALE_MS+1}),'mismatch');
 assert.equal(await DS.ownerRecoverSpeechLock(R.evalFn,VOICE,{expectedValue:lockValue,now:NOW+DS.SPEECH_LOCK_STALE_MS+1}),'recovered');
 assert.equal(await DS.readSpeechEpoch(R.evalFn,VOICE),1);
 //    The late reply of the drained request can no longer change anything but
 //    the marker: a late 'released' does not touch a NEW holder's lock.
 // 5. RECYCLE: end recovery mode with the ledger STILL exhausted -> refused
 //    for the ceiling, nothing charged; only restoring the recorded counter
 //    (after the new key and redeploy) re-admits synthesis.
 await DS.ownerEndSpeechRecovery(R.evalFn,VOICE);
 assert.equal(await code(reserve(randomUUID(),NOW+DS.SPEECH_LOCK_STALE_MS+2)),'trial_ceiling');
 assert.deepEqual(await ledger(),{attempts:CAP.attemptCap,micros:50_000});
 await R.set(A,savedAttempts);
 const fresh=randomUUID();
 assert.equal(await code(reserve(fresh,NOW+DS.SPEECH_LOCK_STALE_MS+3)),'ok','recycled: synthesis resumes, charged again before sending');
 assert.deepEqual(await ledger(),{attempts:2,micros:100_000},'cumulative: the drained request is never refunded');
 assert.equal(await DS.finishSpeech(R.evalFn,{voice:VOICE,nonce:holder,outcome:'released'}),'not-owner','a late reply of the drained request leaves the new lock alone');
 assert.ok(String(await R.get(LOCK)).startsWith(fresh+'|'));
 // 6. Alternative DECIDE: the voice WAS (or may have been) rejected -> marker.
 //    Every later reservation is refused before any charge, permanently.
 await R.set(MARK,'1');
 const before=await ledger();
 assert.equal(await code(reserve(randomUUID(),NOW+DS.SPEECH_LOCK_STALE_MS*3)),'tts_voice_rejected');
 assert.deepEqual(await ledger(),before);
}
test('B1: quarantine/disable/drain/recycle drill on the JS twin',()=>drill(twinEval()));
test('B2: the same drill on REAL Lua (throwaway local redis-server)',async()=>{const r=await withRealRedis(drill);if(r==='skip')console.log('   (skipped: redis-server not installed)');});
test('B3: the stale-age guard stays a belt (stale age > send window + fetch timeout); the $3 ceiling is unchanged',()=>{
 // Documented constants, kept as a belt: if these ever shrink, the guard weakens, but
 // the procedure's safety argument (charged-before-send + no new sends) does not change.
 assert.ok(DS.SPEECH_LOCK_STALE_MS>DS.SPEECH_SEND_WINDOW_MS+DS.SPEECH_FETCH_TIMEOUT_MS);
 assert.equal(VOICE_LEDGER.maxCentsCeiling,300);
});

// ---------------- C. matrix integrity ----------------
test('C1: every test READINESS.md cites exists in the named suite',()=>{
 const doc=fs.readFileSync(new URL('./READINESS.md',import.meta.url),'utf8');
 const cites=[...doc.matchAll(/`(test-[\w-]+\.mjs)` "([^"]+)"/g)].map(m=>[m[1],m[2]]);
 assert.ok(cites.length>=15,'the matrix cites its evidence ('+cites.length+')');
 const missing=cites.filter(([f,label])=>!fs.readFileSync(new URL('./'+f,import.meta.url),'utf8').includes(label)).map(c=>c.join(': '));
 assert.deepEqual(missing,[]);
});

let failed=0;
for(const [name,fn] of tests){try{await fn();console.log('ok - '+name);}catch(e){failed++;console.log('not ok - '+name);console.error(e);}}
console.log(`Jeremiah Live readiness checks: ${tests.length-failed}/${tests.length} passed`);
if(failed)process.exit(1);
