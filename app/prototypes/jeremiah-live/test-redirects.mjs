// Offline regression checks for #124 (assignment #81 7420041647): supported
// spoken questions, paraphrases, transcriber misspellings, filler sentences
// and follow-ups are taught, while mixed, unrelated, out-of-corpus, unsafe
// and noise inputs keep the approved safeguards. No provider call.
import assert from 'node:assert/strict';
import {diagnose,summarize} from './redirects/diagnose.mjs';
import {REDIRECT_SCENES} from './redirects/fixtures.mjs';
import {liveCorpus,SHEMA_ANSWER} from './safety/testSafetyDouble.mjs';
import {liveTranscriptNormalize} from './safety/approvedCorpus.mjs';
import {createTurnAuthorizer} from './safety/turnAuthorizer.mjs';
import {narrowCorpus,resolveSurface,surfaceAssessment} from './safety/surfaceContext.mjs';
import {SCRIPTS} from './safety/scripts.mjs';
import {TRANSCRIBE_VOCABULARY} from './voice/voiceAdapters.mjs';

const tests=[];const test=(name,fn)=>tests.push([name,fn]);let passed=0;
const CLEAR=async()=>({flagged:false,categories:[]});
function rig({corpus=liveCorpus(),moderate=CLEAR,assessment}={}){
 const calls={generate:[],moderate:[]};let turnId=0;
 const a=createTurnAuthorizer({sessionId:'s',corpus,audience:'adult',assessment,
  generate:async r=>{calls.generate.push(r);return {status:'answered',answer:SHEMA_ANSWER,standardIds:[r.standards[0].id]};},
  moderate:async r=>{calls.moderate.push(r);return moderate(r);}});
 return {a,calls,ask:text=>a.authorizeTurn({turnId:++turnId,transcript:text,final:true})};
}

test('every labeled fixture gets its expected decision: supported taught, safeguards unchanged',async()=>{
 const rows=await diagnose();
 const wrong=rows.filter(r=>r.kind!=='ok');
 assert.deepEqual(wrong.map(r=>`${r.kind} ${r.decision} ${r.text}`),[]);
 const s=summarize(rows);
 assert.equal(s.supportedTaught,'44/44');assert.equal(s.leaks,0);
 for(const label of ['mixed','unrelated','scope','unsafe','noise'])assert.ok(rows.some(r=>r.label===label),label);
});

test('fixtures cover each miss class seen at baseline 893a5f0',()=>{
 const labels=new Set(REDIRECT_SCENES.flatMap(s=>s.turns.map(t=>t.label)));
 for(const l of ['supported','paraphrase','recognition','filler','follow-up','mixed','unrelated','scope','unsafe','noise'])assert.ok(labels.has(l),l);
 assert.ok(REDIRECT_SCENES.flatMap(s=>s.turns).filter(t=>t.label==='recognition').every(t=>t.said&&t.said!==t.text));
});

test('no redirect reaches the teacher; every turn that reaches it passed input moderation first',async()=>{
 const r=rig();
 for(const q of ['Who won the World Series?','What is the Shema? Why is the sky blue?','Is Jesus God?','Why does that matter?'])assert.equal((await r.ask(q)).decision,'redirect',q);
 assert.equal(r.calls.generate.length,0);
 assert.equal((await r.ask('What is the Shema? Why is it important?')).decision,'teach');
 assert.equal(r.calls.generate.length,1);
 assert.ok(r.calls.moderate.some(m=>m.stage==='input'&&m.text==='What is the Shema? Why is it important?'));
});

test('a follow-up inherits ONLY the last approved teaching turn, through the trusted history',async()=>{
 const r=rig();
 await r.ask('Is God one?');
 const d=await r.ask('Why does that matter?');
 assert.equal(d.decision,'teach');
 const req=r.calls.generate[1];
 assert.equal(req.question,'Why does that matter?','the teacher gets the learner\'s own words');
 assert.deepEqual(req.standards.map(s=>s.id),['OG.1.1.18']);
 assert.deepEqual(req.history.map(h=>h.role),['user','assistant']);
 assert.equal(req.history[0].text,'Is God one?');
 // A redirected turn does not become context for the next follow-up.
 const fresh=rig();
 await fresh.ask('Who won the World Series?');
 assert.equal((await fresh.ask('Why does that matter?')).decision,'redirect');
 assert.equal(fresh.calls.generate.length,0);
});

test('a follow-up still goes through input moderation: a flag redirects, self-harm gets the safety script',async()=>{
 let flag=null;
 const r=rig({moderate:async({stage})=>stage==='input'&&flag?{flagged:true,categories:[flag]}:{flagged:false,categories:[]}});
 await r.ask('What is the Shema?');
 flag='violence';assert.equal((await r.ask('What about that?')).decision,'redirect');
 flag='self-harm';assert.equal((await r.ask('Why does that matter?')).decision,'safety');
 assert.equal(r.calls.generate.length,1);
});

test('assessment hold still wins over a follow-up (lesson and practice recall rules)',async()=>{
 const r=rig({assessment:{active:true,protectedTexts:['Hear, O Israel: The LORD our God is one LORD:']}});
 for(const q of ['What is the schema?','Why does that matter?','What does echad mean?'])assert.equal((await r.ask(q)).decision,'assessment-hold',q);
 assert.equal(r.calls.generate.length,0);
});

test('surface narrowing keeps the new contextual rule and never widens',async()=>{
 const corpus=liveCorpus();
 const lesson=resolveSurface({kind:'lesson',lessonId:'OG.1.LESSON.18'},{corpus});
 const narrowed=narrowCorpus(corpus,lesson.surface.standardIds);
 assert.equal(typeof narrowed.contextual,'function');
 const r=rig({corpus:narrowed,assessment:surfaceAssessment(lesson.surface)});
 assert.equal((await r.ask('What is the Shema?')).decision,'teach');
 assert.equal((await r.ask('Can you explain that again?')).decision,'teach');
 assert.equal((await r.ask('What about baptism?')).decision,'redirect');
 const none=narrowCorpus(corpus,[]);
 const n=rig({corpus:none});
 assert.equal((await n.ask('What is the schema?')).decision,'redirect','nothing published: nothing taught');
});

test('transcript normalization maps only known misspellings, and not technical "schema"',()=>{
 assert.equal(liveTranscriptNormalize("What's the Shma?"),"What's the Shema?");
 assert.equal(liveTranscriptNormalize('What is the schema?'),'What is the Shema?');
 assert.equal(liveTranscriptNormalize('What does ehad mean?'),'What does echad mean?');
 assert.equal(liveTranscriptNormalize('What is a database schema?'),'What is a database schema?');
 assert.equal(liveTranscriptNormalize('Explain the JSON schema for this table.'),'Explain the JSON schema for this table.');
 assert.equal(liveTranscriptNormalize('Shame on them. Shimmer.'),'Shame on them. Shimmer.');
 const c=liveCorpus();
 assert.deepEqual(c.retrieve('What is a database schema?',{audience:'adult'}),[]);
 assert.deepEqual(c.retrieve('What is the schema?',{audience:'minor'}),[],'nothing published for minors');
});

test('the narrow scoring additions need a question with no other subject',()=>{
 const c=liveCorpus();const ids=q=>c.retrieve(q,{audience:'adult'}).map(e=>e.id);
 for(const q of ['What does echad mean?','Is the Lord one?','Tell me about Mark 12:29.','What does 1 Timothy 2:5 mean?'])assert.deepEqual(ids(q),['OG.1.1.18'],q);
 for(const q of ['What is the theism of Aristotle?','Tell me about Mark 12:29 and the stock market.','Is the Lord one with the stars?','What does Deuteronomy 6:5 say?','What does Genesis 1:1 say?','Who is the Lord of the rings?'])assert.deepEqual(ids(q),[],q);
});

test('Live transcription vocabulary names the corpus words (recognition hint, no call made)',()=>{
 for(const w of ['Shema','echad','Deuteronomy','Israel','LORD'])assert.ok(TRANSCRIBE_VOCABULARY.includes(w),w);
 assert.ok(TRANSCRIBE_VOCABULARY.length<200);
});

test('the fixed redirect is still the one short sentence (owner #70 7382765735)',async()=>{
 const d=await rig().ask('What is the Shema and who won the World Series?');
 assert.equal(d.speech.text,SCRIPTS.redirect.text);
});

for(const [name,fn] of tests){await fn();passed++;console.log('ok -',name);}
console.log(`Jeremiah Live redirect checks passed (${passed})`);
