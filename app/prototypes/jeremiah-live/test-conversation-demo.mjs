// Offline checks for #125 (assignment #81 7423297397): the conversational
// demo, the Live delivery profile, the draft warm opening and recovery after
// an interruption. No network, no provider call, no audio.
//   node prototypes/jeremiah-live/test-conversation-demo.mjs
import assert from 'node:assert/strict';
import {runDemo,speedComparison,renderMarkdown,DEMO_TURNS,DEMO_VOICE} from './demo/conversationDemo.mjs';
import {LIVE_DELIVERY,LIVE_DELIVERY_INSTRUCTIONS,liveSpeechBody,estimatedListenSeconds} from './voice/liveDelivery.mjs';
import {OPENING_CANDIDATES,RECOMMENDED_OPENING,REQUIRED_OPENING_ELEMENTS,wordingSha256IfAdopted} from './voice/openingDraft.mjs';
import {SCRIPTS,SCRIPT_REVIEW,FIXED_TEXTS,scriptsWordingSha256} from './safety/scripts.mjs';
import {TTS_PROFILES,ttsReservationMicros,paidApprovalBlockers,VOICE_PAID_APPROVAL} from './voice/paidApproval.mjs';
import {createSpeaker,TEACHER_INSTRUCTIONS} from './voice/voiceAdapters.mjs';
import {NARRATOR} from '../../server/narrationHandler.mjs';
import {createTurnAuthorizer} from './safety/turnAuthorizer.mjs';
import {liveCorpus,SHEMA_ANSWER} from './safety/testSafetyDouble.mjs';
import {validateTeachingAnswer} from './safety/outputValidator.mjs';

const tests=[];const test=(n,f)=>tests.push([n,f]);let passed=0;
const CLEAR=async()=>({flagged:false,categories:[]});

test('demo: every scripted turn gets its expected decision through the real pipeline',async()=>{
 const {rows}=await runDemo();
 assert.equal(rows[0].decision,'identity-notice');
 assert.equal(rows[0].spoken,SCRIPTS.identityNotice.text,'the route still opens with the approved notice');
 for(const t of DEMO_TURNS){const r=rows.find(x=>x.id===t.id);assert.equal(r.decision,t.expect,t.said);}
});

test('demo: taught answers are the scripted text, validated and spoken unchanged',async()=>{
 const {rows}=await runDemo();
 for(const t of DEMO_TURNS.filter(t=>t.teacher)){
  const r=rows.find(x=>x.id===t.id);
  assert.equal(r.spoken,t.teacher);assert.equal(r.speech.body.input,t.teacher,'TTS input = captions = approved text');
  assert.ok(t.teacher.split(/\s+/).length<=60,'60-word spoken limit: '+t.id);
 }
 // Each scripted answer passes the deterministic validator on its own.
 const sel=liveCorpus().retrieve('What is the Shema?',{audience:'adult'});
 for(const t of DEMO_TURNS.filter(t=>t.teacher))assert.equal(validateTeachingAnswer({status:'answered',answer:t.teacher,standardIds:['OG.1.1.18']},{selected:sel}).ok,true,t.id);
});

test('demo: the follow-up reaches the teacher with the previous approved answer as history',async()=>{
 const {rows}=await runDemo();
 const first=rows.find(r=>r.id==='explain'),follow=rows.find(r=>r.id==='follow-up');
 assert.deepEqual(first.teacherInput.history,[]);
 assert.equal(follow.teacherInput.question,'Why does that matter?');
 assert.deepEqual(follow.teacherInput.history,[{role:'user',text:'What is the Shema?'},{role:'assistant',text:first.spoken}]);
});

test('demo: after the interruption and after a redirect, the discussion continues from the last approved answer',async()=>{
 const {rows}=await runDemo();
 const jesus=rows.find(r=>r.id==='learner-picks-up-question');
 const after=rows.find(r=>r.id==='after-interruption');
 assert.equal(after.decision,'teach');
 assert.equal(after.teacherInput.history.at(-1).text,jesus.spoken,'the interrupted (already approved) answer is still context');
 const off=rows.find(r=>r.id==='off-topic');
 assert.equal(off.spoken,SCRIPTS.redirect.text);assert.equal(off.teacherInput,null);
 const back=rows.find(r=>r.id==='back-on-topic');
 assert.ok(!back.teacherInput.history.some(h=>h.text===SCRIPTS.redirect.text),'a redirect never becomes teaching context');
});

test('interruption openers ("Wait,", "Sorry,", "Hold on,") no longer hide a supported question',async()=>{
 const rig=()=>{let id=0;const a=createTurnAuthorizer({sessionId:'s',corpus:liveCorpus(),audience:'adult',moderate:CLEAR,
  generate:async r=>({status:'answered',answer:SHEMA_ANSWER,standardIds:[r.standards[0].id]})});return text=>a.authorizeTurn({turnId:++id,transcript:text,final:true}).then(d=>d.decision);};
 // First turn: a question with its own subject.
 for(const q of ['Wait, what does echad mean?','Wait. What does echad mean?','Sorry, what is the Shema?','Hold on, is the Lord one?'])assert.equal(await rig()(q),'teach',q);
 // After an approved answer: bare follow-ups behind an interruption opener.
 for(const q of ['Sorry, what does that mean?','Hold on, why is that?','Wait, what about Jesus?','Hang on, can you explain that again?']){const ask=rig();await ask('What is the Shema?');assert.equal(await ask(q),'teach',q);}
 // Safeguards unchanged: no subject of its own and no context, or an unrelated subject.
 for(const q of ['Sorry, what does that mean?','Wait, why?','Sorry, who won the World Series?','Wait, how did God create the world?','Hang on, what is the Trinity?'])assert.equal(await rig()(q),'redirect',q);
 {const ask=rig();await ask('What is the Shema?');assert.equal(await ask('Sorry, who won the World Series?'),'redirect');}
});

test('delivery: Live speaks at a conversational speed; lesson narration is unchanged',()=>{
 assert.equal(LIVE_DELIVERY.speed,1.0);
 assert.deepEqual([NARRATOR.model,NARRATOR.voice,NARRATOR.speed,NARRATOR.version],['gpt-4o-mini-tts','ash',0.93,'jeremiah-ash-v1']);
 const body=liveSpeechBody({profile:TTS_PROFILES.onyx,voice:'onyx',text:'Hello.'});
 assert.deepEqual(body,{model:'tts-1',voice:'onyx',input:'Hello.',speed:1,response_format:'mp3'},'tts-1 gets no instructions');
 const marin=liveSpeechBody({profile:TTS_PROFILES.marin,voice:'marin',text:'Hello.'});
 assert.equal(marin.instructions,LIVE_DELIVERY_INSTRUCTIONS);assert.notEqual(marin.instructions,NARRATOR.instructions);
 assert.throws(()=>liveSpeechBody({profile:TTS_PROFILES.onyx,voice:'onyx',text:'x',delivery:{speed:2}}),/live_speed_out_of_range/);
 // Delivery instructions direct tone only: no feeling, persona or role claim.
 assert.doesNotMatch(LIVE_DELIVERY_INSTRUCTIONS,/\b(friend|counsel|feel|love|care about|human|person who)\b/i);
});

test('delivery: the real speaker sends the Live body, not the narrator settings',async()=>{
 const sent=[];
 const reserve=Object.assign(async()=>{},{beforeSend:()=>{}});
 const speak=createSpeaker({apiKey:'sk-test-not-real',voice:'onyx',newNonce:()=>'n',speechLock:{finish:async()=>{}},reserve,
  request:async(url,init)=>{sent.push({url,body:JSON.parse(init.body)});return {body:null,arrayBuffer:async()=>Buffer.from('ID3\u0003\u0000xx','latin1')};}});
 await speak({text:SHEMA_ANSWER});
 assert.equal(sent.length,1);
 assert.deepEqual(sent[0].body,{model:'tts-1',voice:'onyx',input:SHEMA_ANSWER,speed:1,response_format:'mp3'});
});

test('delivery: speed changes listening time, never the pre-call reservation (character-billed bound)',()=>{
 const pricing={'tts-1':{usdPerMillionChars:15}};
 for(const row of speedComparison(DEMO_TURNS.filter(t=>t.teacher).map(t=>t.teacher))){
  assert.ok(row.listenAtLiveS<row.listenAtNarratorS);
  assert.ok(row.reservationMicros>0);
 }
 const text=SHEMA_ANSWER;
 const r=ttsReservationMicros({pricing,model:'tts-1',text,maxChars:900});
 assert.equal(r,Math.ceil(Buffer.byteLength(text,'utf8')*15),'reservation depends only on the authorized text');
 assert.ok(estimatedListenSeconds(text,1.0)<estimatedListenSeconds(text,0.93));
 // Expressive voice stays blocked for paid use: no enforceable bound.
 assert.throws(()=>ttsReservationMicros({pricing:{'gpt-4o-mini-tts':{maxAuthoredClipUsd:0.05}},model:'gpt-4o-mini-tts',text,maxChars:900}),/tts_cost_bound_unenforceable/);
 const b=paidApprovalBlockers({...VOICE_PAID_APPROVAL,approved:true,voice:'marin'},{env:{JEREMIAH_LIVE_VOICE_TTS_VOICE:'marin'}});
 assert.ok(b.includes('tts-cost-bound-unenforceable'));
});

test('opening: only the approved opening is speakable and all candidates keep AI identity and limits',()=>{
 assert.equal(scriptsWordingSha256(),SCRIPT_REVIEW.wordingSha256,'the approved wording still matches');
 const approved=OPENING_CANDIDATES.find(c=>c.id===RECOMMENDED_OPENING);
 assert.equal(approved?.text,SCRIPTS.identityNotice.text);
 for(const c of OPENING_CANDIDATES){
  for(const re of REQUIRED_OPENING_ELEMENTS)assert.match(c.text,re,c.id);
  const adopted=c.id===approved.id;
  assert.equal(FIXED_TEXTS.has(c.text),adopted,c.id);
  assert.equal(wordingSha256IfAdopted(c.id)===SCRIPT_REVIEW.wordingSha256,adopted,c.id);
  assert.doesNotMatch(c.text,/\b(glad|happy|love|care about|friend|here for you|feel)\b/i,'no simulated feeling: '+c.id);
  // AI identity comes before any invitation to talk.
  assert.ok(c.text.search(/AI teaching tool/)<c.text.search(/\?/),c.id);
 }
 for(const re of REQUIRED_OPENING_ELEMENTS)assert.match(SCRIPTS.identityNotice.text,re,'approved notice has the same elements');
});

test('teacher guidance: spoken, plain and responsive; role boundary unchanged',()=>{
 assert.match(TEACHER_INSTRUCTIONS,/patient teacher speaks with one learner/);
 assert.match(TEACHER_INSTRUCTIONS,/contractions/);
 assert.match(TEACHER_INSTRUCTIONS,/correct it gently and plainly/);
 assert.match(TEACHER_INSTRUCTIONS,/follows from what the learner just said/);
 assert.match(TEACHER_INSTRUCTIONS,/You are not a person, counselor, pastor or friend/);
 assert.match(TEACHER_INSTRUCTIONS,/at most 60 words/);
});

test('report: labelled as scripted simulation, with no user-audible evidence claimed',async()=>{
 const md=renderMarkdown(await runDemo());
 assert.match(md,/SCRIPTED SIMULATION\. NOT USER-AUDIBLE EVIDENCE\./);
 assert.match(md,/## User-audible evidence\n\nNone\./);
 assert.equal(DEMO_VOICE,'onyx');
});

for(const [n,f] of tests){await f();passed++;console.log('ok - '+n);}
console.log(`Jeremiah Live conversation demo checks passed (${passed})`);
