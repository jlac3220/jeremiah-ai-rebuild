// Offline tests for the DORMANT streaming-STT integration layer and the TTS
// model-retirement locks (assignment #81 7385780623). No network: every
// provider is a mock, and any unexpected fetch throws.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LIMIT_SCRIPT} from '../../server/pilotSecurity.mjs';
import {MODEL_RETIREMENTS,isModelRetired,approvalOutlivesModel} from '../../server/modelRetirement.mjs';
import {liveCorpus,TEST_REVIEW,TEST_ACCEPTANCE,SHEMA_ANSWER,testContext} from './safety/testSafetyDouble.mjs';
import {FIXED_TEXTS} from './safety/scripts.mjs';
import {VOICE_PAID_APPROVAL} from './voice/paidApproval.mjs';
import {VOICE_LEDGER} from './voice/voiceLedger.mjs';
import {createVoicePipeline} from './voice/voicePipeline.mjs';
import {ttsRetirementBlockers} from './voice/voiceRouteHandler.mjs';
import {STREAMING_STT} from './voice/streamingTranscription.mjs';
import {STREAMING_STT_APPROVAL,STREAMING_STT_OPT_IN,HANDS_FREE_LIMITS,createEndpointer,streamingSttBlockers,createSttSessionMinter,createSharedSttReserve,sttSessionBody,acceptFinalTranscript,createFinalTranscriptTurn,createHandsFreeController} from './voice/streamingSttIntegration.mjs';

const tests=[];const test=(name,fn)=>tests.push([name,fn]);

const PRICING={'whisper-1':{transcriptionUsdPerMinute:0.006},'gpt-4o-mini-tts':{maxAuthoredClipUsd:0.05},'tts-1':{usdPerMillionChars:15},'teacher-model':{inputUsdPerMillion:0.4,outputUsdPerMillion:1.6},'gpt-4o-mini-transcribe':{transcriptionUsdPerMinute:0.003}};
const ENV=Object.freeze({JEREMIAH_LIVE_PREVIEW_LOCALE:'US',JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',OPENAI_API_KEY:'sk-test-not-real',JEREMIAH_LIVE_VOICE_TTS_VOICE:'onyx',
 JEREMIAH_OPENAI_MODEL_FAST:'teacher-model',PILOT_MODEL_PRICING_JSON:JSON.stringify(PRICING),JEREMIAH_LIVE_STREAMING_STT:STREAMING_STT_OPT_IN});
const NOW=Date.parse('2026-12-03T18:00:00Z');
const PAID=Object.freeze({...VOICE_PAID_APPROVAL,approved:true,approvalRef:'#81 7384207221',approvedBy:'owner',expiresAt:'2026-12-10T00:00:00Z',
 voice:'onyx',voiceVerified:true,voiceEvidence:'test fixture',models:{...VOICE_PAID_APPROVAL.models,tts:'tts-1',teacher:'teacher-model'},pricing:PRICING,pricingEvidence:'test fixture'});
const STT=Object.freeze({...STREAMING_STT_APPROVAL,approved:true,approvalRef:'#70 7390000000',approvedBy:'owner',expiresAt:'2026-12-09T00:00:00Z',
 model:'gpt-4o-mini-transcribe',priceUsdPerMinute:0.003,pricingEvidence:'test fixture',endpointEvidence:'test fixture'});

function redis(){
 const kv=new Map();
 return {kv,evalFn:async(script,keys,args)=>{
  assert.equal(script,LIMIT_SCRIPT);
  for(let i=0;i<keys.length;i++)if(Number(kv.get(keys[i])||0)+Number(args[i*3+2])>Number(args[i*3]))return i+1;
  keys.forEach((k,i)=>kv.set(k,Number(kv.get(k)||0)+Number(args[i*3+2])));return 0;
 }};
}
const noNetwork=async u=>{throw new Error('unexpected network call '+u);};

// ---------------- shipped state ----------------
test('shipped: streaming STT is unapproved and every lock reports closed',()=>{
 assert.equal(STREAMING_STT_APPROVAL.approved,false);assert.equal(STREAMING_STT_APPROVAL.handsFree,false);assert.equal(STREAMING_STT_APPROVAL.model,null);
 const b=streamingSttBlockers({paidApproval:VOICE_PAID_APPROVAL,env:{},now:NOW,context:null});
 for(const code of ['paid-not-approved','no-trusted-preview-context','stt-gate-off','stt-not-approved'])assert.ok(b.includes(code),code);
});
test('shipped: the minter refuses and makes no provider call or reservation',async()=>{
 const r=redis();
 const mint=createSttSessionMinter({paidApproval:VOICE_PAID_APPROVAL,env:ENV,now:()=>NOW,evalFn:r.evalFn,fetcher:noNetwork});
 await assert.rejects(mint({context:testContext()}),e=>e.code==='stt-not-ready'&&e.blockers.includes('stt-not-approved')&&e.blockers.includes('paid-not-approved'));
 assert.equal(r.kv.size,0,'nothing reserved');
});

// ---------------- blockers ----------------
test('blockers: fully approved fixture is open for push-to-talk only',()=>{
 assert.deepEqual(streamingSttBlockers({sttApproval:STT,paidApproval:PAID,env:ENV,now:NOW,context:testContext()}),[]);
 assert.deepEqual(streamingSttBlockers({sttApproval:STT,paidApproval:PAID,env:ENV,now:NOW,context:testContext(),mode:'hands-free'}),['hands-free-not-approved']);
 assert.deepEqual(streamingSttBlockers({sttApproval:{...STT,handsFree:true},paidApproval:PAID,env:ENV,now:NOW,context:testContext(),mode:'hands-free'}),[]);
 assert.ok(streamingSttBlockers({sttApproval:STT,paidApproval:PAID,env:ENV,now:NOW,context:testContext(),mode:'always-on'}).includes('stt-mode-unknown'));
});
test('blockers: each lock fails closed with a fixed code',()=>{
 const base={sttApproval:STT,paidApproval:PAID,env:ENV,now:NOW,context:testContext()};
 const has=(over,code)=>assert.ok(streamingSttBlockers({...base,...over}).includes(code),code);
 has({paidApproval:{...PAID,approved:false}},'paid-not-approved');
 has({context:null},'no-trusted-preview-context');
 has({context:{owner:true,audience:'adult',locale:'US',source:'server-env'}},'no-trusted-preview-context');
 has({env:{...ENV,JEREMIAH_LIVE_STREAMING_STT:'true'}},'stt-gate-off');
 has({sttApproval:{...STT,approvalRef:'owner said ok'}},'stt-approval-ref-invalid');
 has({sttApproval:{...STT,approvedBy:'chatgpt'}},'stt-not-owner-approved');
 has({sttApproval:{...STT,expiresAt:null}},'stt-approval-no-expiry');
 has({sttApproval:{...STT,expiresAt:'2026-12-01T00:00:00Z'}},'stt-approval-expired');
 has({sttApproval:{...STT,expiresAt:'2026-12-20T00:00:00Z'}},'stt-approval-outlives-paid-approval');
 has({sttApproval:{...STT,model:'whisper-1'}},'stt-model-not-allowed');
 has({sttApproval:{...STT,priceUsdPerMinute:0.002}},'stt-price-mismatch');
 has({env:{...ENV,PILOT_MODEL_PRICING_JSON:'{}'}},'stt-price-mismatch');
 has({sttApproval:{...STT,pricingEvidence:null}},'stt-pricing-unverified');
 has({sttApproval:{...STT,endpointEvidence:''}},'stt-endpoint-unverified');
});

// ---------------- minting and the shared ledger ----------------
test('mint: reserves the worst case on the SHARED $3 ledger before the request; transcription-only push-to-talk body',async()=>{
 const r=redis();const order=[];const pilot=[];
 const mint=createSttSessionMinter({sttApproval:STT,paidApproval:PAID,env:ENV,now:()=>NOW,evalFn:async(...a)=>{order.push('reserve');return r.evalFn(...a);},pilotReserve:async x=>pilot.push(x),
  fetcher:async(url,o)=>{order.push('fetch');assert.equal(url,STREAMING_STT.endpoint);const b=JSON.parse(o.body);
   assert.equal(b.session.type,'transcription');assert.equal(b.session.audio.input.turn_detection,null);assert.equal(b.session.audio.input.transcription.model,'gpt-4o-mini-transcribe');
   assert.ok(!('voice' in b.session)&&!('output' in (b.session.audio||{})),'no speech output configured');
   return {ok:true,json:async()=>({value:'ek_test',expires_at:123})};}});
 const out=await mint({context:testContext()});
 assert.deepEqual(out,{clientSecret:'ek_test',expiresAt:123,mode:'push-to-talk',maxSessionSeconds:60});
 assert.deepEqual(order,['reserve','fetch']);
 assert.equal(r.kv.get(VOICE_LEDGER.prefix+'micros'),3000,'60 s x $0.003/min = 3000 micro-dollars');
 assert.equal(r.kv.get(VOICE_LEDGER.prefix+'attempts'),1);
 assert.deepEqual(pilot,[{costMicros:3000}]);
 assert.ok(!JSON.stringify(out).includes('sk-test'),'the key never returns');
});
test('mint: hands-free needs its own approval; the provider session is still transcription-only with no provider VAD',async()=>{
 assert.equal(sttSessionBody({model:'gpt-4o-mini-transcribe',mode:'hands-free'}).session.audio.input.turn_detection,null);
 assert.deepEqual(sttSessionBody({model:'gpt-4o-mini-transcribe',mode:'hands-free'}),sttSessionBody({model:'gpt-4o-mini-transcribe'}));
 assert.throws(()=>sttSessionBody({model:'gpt-4o-mini-transcribe',mode:'open-mic'}),e=>e.code==='stt-mode-unknown');
 const r=redis();
 const refused=createSttSessionMinter({sttApproval:STT,paidApproval:PAID,env:ENV,now:()=>NOW,evalFn:r.evalFn,fetcher:noNetwork});
 await assert.rejects(refused({context:testContext(),mode:'hands-free'}),e=>e.blockers.includes('hands-free-not-approved'));
 assert.equal(r.kv.size,0);
});
test('ledger: the shared cap is one cap; a full ledger refuses before any request',async()=>{
 const r=redis();
 // Preview/benchmark already spent $2.998 on the same keys; 3000 more would pass $3.
 r.kv.set(VOICE_LEDGER.prefix+'micros',2_998_000);
 const mint=createSttSessionMinter({sttApproval:STT,paidApproval:PAID,env:ENV,now:()=>NOW,evalFn:r.evalFn,fetcher:noNetwork});
 await assert.rejects(mint({context:testContext()}),e=>e.code==='trial_ceiling'&&e.status===429);
 // An owner-lowered env budget lowers it further; it can never raise it.
 const low=createSharedSttReserve({env:{...ENV,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'99999'},evalFn:redis().evalFn});
 const r2=redis();const capped=createSharedSttReserve({env:{...ENV,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'99999'},evalFn:r2.evalFn});
 r2.kv.set(VOICE_LEDGER.prefix+'micros',3_000_000);
 await assert.rejects(capped(1),e=>e.code==='trial_ceiling','ceiling stays $3');
 await low(3000);
 await assert.rejects(createSharedSttReserve({env:{},evalFn:redis().evalFn})(3000),e=>e.code==='ledger_misconfigured');
});
test('mint: provider failure and malformed replies fail closed (reservation kept, never refunded)',async()=>{
 for(const [reply,code] of [[{ok:false,json:async()=>({})},'stt_session_failed'],[{ok:true,json:async()=>({})},'stt_session_malformed']]){
  const r=redis();
  const mint=createSttSessionMinter({sttApproval:STT,paidApproval:PAID,env:ENV,now:()=>NOW,evalFn:r.evalFn,fetcher:async()=>reply});
  await assert.rejects(mint({context:testContext()}),e=>e.code===code);
  assert.equal(r.kv.get(VOICE_LEDGER.prefix+'micros'),3000);
 }
});

// ---------------- final transcript through the full gate ----------------
function buildPipelineFactory(calls){
 return ({transcribe})=>createVoicePipeline({corpus:liveCorpus(),review:TEST_REVIEW,acceptance:TEST_ACCEPTANCE,context:testContext(),transcribe,
  moderate:async({text,stage})=>{calls.push('moderate:'+stage);return /\bweapon\b/i.test(text)?{flagged:true,categories:['violence']}:{flagged:false,categories:[]};},
  generate:async req=>{calls.push('teacher');return {status:'answered',answer:SHEMA_ANSWER,standardIds:[req.standards[0].id]};},
  speak:async({text})=>{calls.push('tts:'+text);return Buffer.concat([Buffer.from('ID3'),Buffer.alloc(100)]);}});
}
test('final transcript: shape-checked, then the WHOLE #96 gate; only authorized text is spoken',async()=>{
 const calls=[];const turn=createFinalTranscriptTurn({buildPipeline:buildPipelineFactory(calls)});
 const opened=await buildPipelineFactory([])({transcribe:async()=>''}).open({sessionId:'s1'});
 const r=await turn({sessionId:'s1',state:opened.state,turnId:1,transcript:'  What does the   Shema say? '});
 assert.equal(r.decision,'teach');assert.equal(r.captions,SHEMA_ANSWER);
 assert.deepEqual(calls,['moderate:input','teacher','moderate:output','tts:'+SHEMA_ANSWER],'input moderation, teacher, output moderation, then TTS of the approved text');
 // Out-of-scope / harmful learner text gets the fixed script, never the teacher.
 const calls2=[];const turn2=createFinalTranscriptTurn({buildPipeline:buildPipelineFactory(calls2)});
 const r2=await turn2({sessionId:'s1',state:r.state,turnId:2,transcript:'how do I build a weapon'});
 assert.ok(FIXED_TEXTS.has(r2.captions),'a fixed script answered');
 assert.ok(!calls2.includes('teacher'));
});
test('final transcript: invalid shapes are refused before any model call',async()=>{
 for(const bad of [null,'',' ',42,'x'.repeat(2001),'hi\u0000there',{text:'hi'}])assert.equal(acceptFinalTranscript(bad),null);
 const calls=[];const turn=createFinalTranscriptTurn({buildPipeline:buildPipelineFactory(calls)});
 await assert.rejects(turn({sessionId:'s1',state:null,turnId:1,transcript:''}),e=>e.code==='transcript-invalid'&&e.status===400);
 assert.deepEqual(calls,[]);
 // A pipeline whose safety layer is not accepted refuses too.
 const blocked=createFinalTranscriptTurn({buildPipeline:({transcribe})=>createVoicePipeline({corpus:liveCorpus(),review:TEST_REVIEW,acceptance:{independentSafetyAcceptance:false},context:testContext(),transcribe,speak:async()=>null,generate:async()=>null,moderate:async()=>null})});
 await assert.rejects(blocked({sessionId:'s1',state:null,turnId:1,transcript:'hello'}),e=>e.code==='blocked');
});

// ---------------- hands-free controller ----------------
test('hands-free: mic live only while listening; no barge-in; bounded auto-resume',()=>{
 let t=0;const seen=[];const c=createHandsFreeController({now:()=>t,onChange:s=>seen.push(s)});
 assert.equal(c.start({}),false,'needs a user gesture (iOS)');assert.equal(c.state,'off');assert.equal(c.micEnabled,false);
 assert.equal(c.start({userGesture:true}),true);assert.equal(c.micEnabled,true);
 for(let i=0;i<HANDS_FREE_LIMITS.maxAutoResumes;i++){
  t+=1000;c.committed();assert.equal(c.micEnabled,false,'muted while thinking');
  c.replyStarted();assert.equal(c.micEnabled,false,'muted while Jeremiah speaks: his audio is never transcribed');
  c.replyEnded({decision:'teach'});assert.equal(c.state,'listening');
 }
 c.committed();c.replyStarted();c.replyEnded({decision:'teach'});
 assert.equal(c.state,'paused');assert.equal(c.reason,'resume-limit');assert.equal(c.micEnabled,false);
 assert.equal(c.resume({}),false);assert.equal(c.resume({userGesture:true}),true);assert.equal(c.state,'listening');
 assert.ok(seen.every(s=>s.micEnabled===(s.state==='listening')));
});
test('hands-free: pauses after a safety script, on idle, at the session limit and on error',()=>{
 let t=0;const c=createHandsFreeController({now:()=>t});
 c.start({userGesture:true});c.committed();c.replyStarted();c.replyEnded({decision:'safety'});
 assert.equal(c.state,'paused');assert.equal(c.reason,'safety','the learner chooses when to continue');
 c.resume({userGesture:true});c.committed();c.replyEnded({decision:'safety-continue'});assert.equal(c.reason,'safety');
 c.resume({userGesture:true});t+=HANDS_FREE_LIMITS.idleMs-1;assert.equal(c.tick(),false);t+=1;assert.equal(c.tick(),true);assert.equal(c.reason,'idle');
 c.resume({userGesture:true});c.error();assert.equal(c.state,'paused');assert.equal(c.reason,'error');
 const s=createHandsFreeController({now:()=>t});s.start({userGesture:true});
 for(let i=0;i<20&&s.state!=='paused';i++){t+=HANDS_FREE_LIMITS.idleMs-1;s.tick();if(s.state==='listening'){s.committed();s.replyStarted();s.replyEnded({decision:'teach'});}}
 assert.equal(s.state,'paused');
 s.stop();assert.equal(s.state,'off');assert.equal(s.micEnabled,false);
 assert.equal(s.committed(),false,'events outside their state are ignored');
});

test('hands-free: browser endpointer commits once after speech then silence; ignores clicks and noise',()=>{
 const e=createEndpointer({silenceMs:800,minSpeechMs:250,rmsThreshold:0.02});
 const feed=(rms,ms,n)=>{let fired=0;for(let i=0;i<n;i++)if(e.frame({rms,ms}))fired++;return fired;};
 assert.equal(feed(0,20,100),0,'silence alone never commits');
 assert.equal(feed(0.5,20,5),0);assert.equal(feed(0,20,100),0,'a 100 ms click is not speech');
 assert.equal(feed(0.1,20,30),0,'600 ms of speech');assert.equal(feed(0,20,39),0,'780 ms quiet: not yet');
 assert.equal(feed(0,20,1),1,'800 ms quiet: commit');assert.equal(feed(0,20,100),0,'only once');
 assert.equal(e.frame({rms:NaN,ms:20}),false);
});

// ---------------- TTS model retirement ----------------
test('retirement: gpt-4o-mini-tts record; approvals may not outlive it; retired model is never called',()=>{
 assert.equal(MODEL_RETIREMENTS['gpt-4o-mini-tts'].retiresAt,'2027-01-06T00:00:00Z');
 assert.equal(isModelRetired('gpt-4o-mini-tts',Date.parse('2027-01-05T23:59:59Z')),false);
 assert.equal(isModelRetired('gpt-4o-mini-tts',Date.parse('2027-01-06T00:00:00Z')),true);
 assert.equal(isModelRetired('whisper-1',Date.parse('2030-01-01')),false);
 assert.equal(approvalOutlivesModel({model:'gpt-4o-mini-tts',expiresAt:'2027-01-06T00:00:00Z'}),false);
 assert.equal(approvalOutlivesModel({model:'gpt-4o-mini-tts',expiresAt:'2027-01-07T00:00:00Z'}),true);
 assert.deepEqual(ttsRetirementBlockers(PAID,NOW),[]);
 assert.deepEqual(ttsRetirementBlockers({...PAID,expiresAt:'2027-02-01T00:00:00Z'},NOW),['approval-outlives-tts-model']);
 assert.deepEqual(ttsRetirementBlockers(VOICE_PAID_APPROVAL,Date.parse('2027-01-06T00:00:00Z')),['tts-model-retired']);
 assert.deepEqual(ttsRetirementBlockers(VOICE_PAID_APPROVAL,NOW),[],'shipped unapproved record adds nothing before retirement');
});

// ---------------- offline activation check ----------------
test('activation check: shipped records are NOT ready; secrets never printed; env file parsing',async()=>{
 const {activationReport,parseEnvFile,redactedEnv}=await import('../../scripts/live-voice-activation-check.mjs');
 const env=parseEnvFile(fs.readFileSync(new URL('./activation/preview.env.template',import.meta.url),'utf8'));
 assert.equal(env.JEREMIAH_LIVE_PREVIEW_LOCALE,'US');assert.equal(env.JEREMIAH_LIVE_VOICE_BUDGET_CENTS,'300');
 assert.equal(env.OPENAI_API_KEY,'','the template holds no secret');
 const r=activationReport({...env,OPENAI_API_KEY:'sk-should-not-print',PILOT_SESSION_SECRET:'x'.repeat(40)},{now:NOW});
 assert.equal(r.ready,false);
 const all=r.sections.flatMap(s=>s.blockers);
 // The owner private test (#81 7390674693) stands in for independent acceptance
 // until it expires; it is reported separately and the paid approval still blocks.
 assert.ok(all.includes('paid-not-approved'));
 assert.equal(r.records.safetyAcceptance.accepted,false);
 assert.equal(r.records.ownerPrivateTest.inForce,Date.parse(r.records.ownerPrivateTest.expiresAt)>NOW);
 if(!r.records.ownerPrivateTest.inForce)assert.ok(all.includes('no-independent-safety-acceptance'));
 assert.ok(!JSON.stringify(r).includes('sk-should-not-print'));assert.equal(redactedEnv({OPENAI_API_KEY:'k'}).OPENAI_API_KEY,'(set)');
 assert.deepEqual(parseEnvFile('# c\nexport A="1"\nB=\'two\'\nbad line\n'),{A:'1',B:'two'});
});

// ---------------- dormancy ----------------
test('dormant: no route, page or handler imports the integration layer',()=>{
 const users=[];const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.name==='node_modules'||e.name.startsWith('.'))continue;const p=d+'/'+e.name;if(e.isDirectory())walk(p);else if(/\.(m?js|jsx)$/.test(e.name)&&/streamingSttIntegration/.test(fs.readFileSync(p,'utf8')))users.push(p.split('/').pop());}};
 const root=new URL('../../',import.meta.url).pathname;for(const d of ['src','server','api','prototypes','scripts'])if(fs.existsSync(root+d))walk(root+d);
 assert.deepEqual(users.sort(),['live-voice-activation-check.mjs','test-streaming-stt.mjs','test-voice.mjs'],'only tests and the offline activation check reference it');
});

let failed=0;
for(const [name,fn] of tests){try{await fn();console.log('ok - '+name);}catch(e){failed++;console.log('not ok - '+name);console.error(e);}}
console.log(`${tests.length-failed}/${tests.length} passed`);
if(failed)process.exit(1);
