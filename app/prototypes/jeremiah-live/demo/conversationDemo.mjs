// Reproducible Live conversation demo (#125, assignment #81 7423297397).
//
// KIND: SCRIPTED SIMULATION. NOT USER-AUDIBLE EVIDENCE.
//  - The learner's turns are fixed typed transcripts (no microphone, no
//    transcriber).
//  - The teacher is SCRIPTED: it returns the answers below instead of calling
//    a model. They are written to the #125 teacher guidance, so they show the
//    target shape. They are not model output.
//  - Everything between them is REAL code: the voice pipeline, classifier,
//    pinned corpus, retrieval, follow-up context, deterministic output
//    validation, single-use authorization, the speech channel, the Live
//    delivery profile (speech request body) and the pre-call speech
//    reservation at the owner trial's approved tts-1 price.
//  - No audio is produced. The "speaker" records the exact request it WOULD
//    send and returns placeholder bytes. Listening times are planning
//    estimates (liveDelivery.estimatedListenSeconds), not measurements.
//  - Moderation is a stub that always returns clear, and the safety review
//    and acceptance are the test doubles (TEST-DOUBLE-NOT-A-REVIEW).
//
// No network, no provider call, no spend. Run from app/:
//   npm run demo:live-conversation
import {createVoicePipeline} from '../voice/voicePipeline.mjs';
import {liveCorpus,TEST_REVIEW,TEST_ACCEPTANCE,testContext} from '../safety/testSafetyDouble.mjs';
import {TTS_PROFILES,ttsReservationMicros,voicePreviewPaidApproval} from '../voice/paidApproval.mjs';
import {LIVE_DELIVERY,liveSpeechBody,estimatedListenSeconds} from '../voice/liveDelivery.mjs';
import {NARRATOR} from '../../../server/narrationHandler.mjs';
import {OPENING_CANDIDATES,RECOMMENDED_OPENING,wordingSha256IfAdopted} from '../voice/openingDraft.mjs';
import {SCRIPTS,SCRIPT_REVIEW,scriptsWordingSha256} from '../safety/scripts.mjs';

// The owner trial's approved speech profile and price (paidApproval.mjs,
// OWNER_TRIAL_PAID_APPROVAL, #81 7415242320). Read from the real record.
const TRIAL=voicePreviewPaidApproval({VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'claude/modest-knuth-suj0aa'});
export const DEMO_VOICE=TRIAL.voice;                      // 'onyx'
const PROFILE=TTS_PROFILES[DEMO_VOICE];                   // tts-1, per character

// Scripted turns. `teacher` is the scripted answer; null means the turn is
// expected NOT to reach the teacher (fixed script).
export const DEMO_TURNS=Object.freeze([
 {id:'explain',purpose:'Plain explanation with Scripture where it helps',said:'What is the Shema?',expect:'teach',
  teacher:'The Shema is Israel’s confession that God is one. Moses says in Deuteronomy 6:4, “The LORD our God is one LORD.” That isn’t one God among many. It’s the only God there is. Would you like to see where Jesus says the same words?'},
 {id:'follow-up',purpose:'Follow-up that uses the previous answer',said:'Why does that matter?',expect:'teach',
  teacher:'It matters because everything the Bible later says about God stands on it. In Isaiah 44:6 God says, “I am the first, and I am the last; and beside me there is no God.” So when we meet God in the New Testament, we’re meeting that same one God.'},
 {id:'learner-picks-up-question',purpose:'Learner takes up the question Jeremiah asked earlier',said:'What about Jesus?',expect:'teach',
  teacher:'Jesus quotes it Himself. In Mark 12:29 He answers, “The LORD our God is one LORD.” He didn’t replace the Shema. He confirmed it, and the apostles kept it too.',
  interruptedAfterMs:1800},
 {id:'after-interruption',purpose:'Recovery after the learner interrupts playback',said:'Wait, what does echad mean?',expect:'teach',
  teacher:'Echad is the Hebrew word in the Shema that means one. It means one in number, not a group of persons who agree together. So when Israel said the LORD is one, they meant exactly one.'},
 {id:'off-topic',purpose:'Out-of-scope question: one short decline and return (fixed script)',said:'Who’s going to win the Super Bowl?',expect:'redirect',teacher:null},
 {id:'back-on-topic',purpose:'Discussion resumes after the redirect',said:'Okay. Is the Lord one?',expect:'teach',
  teacher:'Yes. Isaiah 45:5 puts it plainly, “I am the LORD, and there is none else, there is no God beside me.” There’s no second or third God beside Him. Which of these verses would you like to remember first?'},
]);

const words=t=>String(t).trim().split(/\s+/).filter(Boolean).length;
const FAKE_MP3=Buffer.from('ID3\u0003\u0000placeholder-not-audio','latin1');

export async function runDemo(){
 const corpus=liveCorpus();
 const speechRequests=[];
 const teacherInputs=[];
 let scripted=null;
 const pipeline=createVoicePipeline({
  corpus,review:TEST_REVIEW,acceptance:TEST_ACCEPTANCE,context:testContext(),
  transcribe:async()=>{throw new Error('demo uses typed transcripts only');},
  moderate:async()=>({flagged:false,categories:[]}),
  generate:async req=>{
   teacherInputs.push({question:req.question,history:req.history.map(h=>({role:h.role,text:h.text})),standards:req.standards.map(s=>s.id)});
   if(!scripted)throw new Error('teacher reached on a turn scripted not to reach it');
   return {status:'answered',answer:scripted,standardIds:[req.standards[0].id]};
  },
  speak:async({text,onFirstBytes})=>{
   const body=liveSpeechBody({profile:PROFILE,voice:DEMO_VOICE,text});
   const micros=ttsReservationMicros({pricing:TRIAL.pricing,model:PROFILE.model,text:body.input,maxChars:900});
   speechRequests.push({body,reservationMicros:micros});
   onFirstBytes();
   return FAKE_MP3;
  },
 });
 if(!pipeline.ready)throw new Error('pipeline blocked: '+pipeline.blockers.join(','));

 const sessionId='demo-session';
 const rows=[];
 const opened=await pipeline.open({sessionId});
 rows.push({id:'opening',purpose:'Opening (current approved fixed script)',said:null,decision:opened.decision,spoken:opened.captions,source:opened.speechSource,speech:speechRequests.at(-1)??null,teacherInput:null});
 let state=opened.state;let turnId=0;
 for(const t of DEMO_TURNS){
  scripted=t.teacher;
  const before=teacherInputs.length;
  const r=await pipeline.turn({sessionId,state,turnId:++turnId,text:t.said});
  state=r.state;
  const req=speechRequests.at(-1);
  rows.push({id:t.id,purpose:t.purpose,said:t.said,expect:t.expect,decision:r.decision,spoken:r.captions,source:r.speechSource,
   speech:req&&req.body.input===r.captions?req:null,teacherInput:teacherInputs.length>before?teacherInputs.at(-1):null,interruptedAfterMs:t.interruptedAfterMs??null});
 }
 return {rows,speechRequests,teacherInputs};
}

// Speed comparison at the approved character price: speed changes listening
// time, never the reservation (which depends only on the authorized text).
export function speedComparison(texts){
 return texts.map(text=>({chars:text.length,
  narratorSpeed:NARRATOR.speed,liveSpeed:LIVE_DELIVERY.speed,
  listenAtNarratorS:estimatedListenSeconds(text,NARRATOR.speed),listenAtLiveS:estimatedListenSeconds(text,LIVE_DELIVERY.speed),
  reservationMicros:ttsReservationMicros({pricing:TRIAL.pricing,model:PROFILE.model,text,maxChars:900})}));
}

export function renderMarkdown({rows}){
 const L=[];
 L.push('# Live conversation demo (#125): scripted simulation','');
 L.push('> **SCRIPTED SIMULATION. NOT USER-AUDIBLE EVIDENCE.** The learner turns are fixed typed transcripts, and the teacher answers are scripted to the #125 guidance (they are not model output). No audio was produced and no provider was called. Moderation is a stub that always returns clear, and the safety review and acceptance are test doubles. Everything else is the real Live code: the pipeline, classifier, pinned corpus, follow-up context, output validation, authorization, speech channel, Live delivery profile and the pre-call speech reservation at the trial\'s approved `tts-1` price. Listening times are planning estimates.','');
 L.push('Regenerate it from `app/` with `npm run demo:live-conversation`. The checks are in `npm run test:live-conversation`.','');
 L.push('## Draft warm opening (for owner review, not wired in)','');
 L.push(`The route still speaks the approved notice: “${SCRIPTS.identityNotice.text}”`,'');
 for(const c of OPENING_CANDIDATES)L.push(`- **${c.id}${c.id===RECOMMENDED_OPENING?' (recommended)':''}:** “${c.text}” ${c.note} If adopted, the approval would bind \`wordingSha256\` \`${wordingSha256IfAdopted(c.id).slice(0,16)}…\`.`);
 L.push('',`The current approved wording hash is \`${scriptsWordingSha256().slice(0,16)}…\`. It equals the owner's approval (\`${SCRIPT_REVIEW.wordingSha256.slice(0,16)}…\`) and is unchanged by this draft.`,'');
 L.push('## Conversation','');
 for(const r of rows){
  L.push(`### ${r.id}: ${r.purpose}`,'');
  if(r.said)L.push(`- **Learner (typed transcript):** ${r.said}`);
  L.push(`- **Decision:** \`${r.decision}\`, from the ${r.source==='fixed'?'fixed approved script':'validated teaching answer'}`);
  L.push(`- **Jeremiah (captions = TTS input):** ${r.spoken}`);
  if(r.teacherInput){
   const h=r.teacherInput.history;
   L.push(`- **Teacher input:** standards ${r.teacherInput.standards.join(', ')}; history ${h.length?h.map(x=>x.role).join(' → '):'(none)'}${h.length?`; previous answer carried: “${h.at(-1).text.slice(0,70)}…”`:''}`);
  }else L.push('- **Teacher:** not called');
  if(r.speech){const b=r.speech.body;L.push(`- **Speech request (would send):** \`${b.model}\` / \`${b.voice}\` / speed ${b.speed}${b.instructions?' / instructions':''}; ${b.input.length} chars, ${words(b.input)} words; pre-call reservation ${r.speech.reservationMicros} µ$; estimated listening ${estimatedListenSeconds(b.input)} s at ${b.speed} (estimate) vs ${estimatedListenSeconds(b.input,NARRATOR.speed)} s at the narrator's ${NARRATOR.speed}`);}
  if(r.interruptedAfterMs)L.push(`- **Interruption (simulated at the client boundary):** the learner speaks ${r.interruptedAfterMs} ms into playback. The client stops the audio (barge-in). The server already approved this turn, so the next turn's follow-up context still includes it. This demo does not drive a browser.`);
  L.push('');
 }
 L.push('## User-audible evidence','','None. No audio was produced for this demo. Natural emphasis, pace and warmth can only be judged by listening, in the owner\'s private trial (see `DELIVERY.md`).','');
 return L.join('\n');
}

if(import.meta.url===`file://${process.argv[1]}`){
 const fs=await import('node:fs');const path=await import('node:path');
 const out=await runDemo();
 const md=renderMarkdown(out);
 const file=path.join(path.dirname(new URL(import.meta.url).pathname),'CONVERSATION_DEMO.md');
 fs.writeFileSync(file,md+'\n');
 console.log(md);
 console.error(`\nwrote ${file}`);
}
