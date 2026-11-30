// Contract test for discussion-question guidance and the grading rules behind
// it. This uses a FAKE model (no network, no paid calls). It proves what
// Jeremiah shows, what the grader is told, and how the app treats the grader's
// verdict. It does NOT prove a real model reads meaning correctly; that needs
// a live, approved model check (see the equivalent/incorrect samples below).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import OG1 from '../src/core/classroom/content/OG_1_LESSON.js';
import {DISCUSSION_ANSWER_GUIDANCE,DISCUSSION_GRADING_RULES,isDiscussionQuestion} from '../src/core/classroom/answerGuidance.js';
import {teachWithJeremiah} from '../server/teacherCore.mjs';
import {createLearningState} from '../src/core/classroom/learningEngine.js';
import {saveTeachingDecision} from '../src/core/classroom/teacherLedEngine.js';

// 1. Exact learner-facing wording, as approved.
assert.equal(DISCUSSION_ANSWER_GUIDANCE.heading,'Answer in your own words.');
assert.equal(DISCUSSION_ANSWER_GUIDANCE.body,'Jeremiah evaluates your understanding, not your spelling, grammar, or sentence structure. Focus on communicating what you understand.');

// 2. One shared rule: every OG.1 written explanation gets it; recall never does.
const written=OG1.instructionalMoves.filter(m=>['free_response','mastery_response'].includes(m.type));
const discussion=written.filter(isDiscussionQuestion);
const recall=written.filter(m=>m.assessmentRole==='memory_recall');
assert.ok(discussion.length>=5,'OG.1 has its discussion questions');
assert.ok(recall.length>=1,'OG.1 has a rote recall item');
for(const move of recall)assert.equal(isDiscussionQuestion(move),false,move.id+' is exact recall, not discussion');
for(const move of OG1.instructionalMoves.filter(m=>!written.includes(m)))assert.equal(isDiscussionQuestion(move),false,move.id+' is not written');

// 3. The UI renders it through one component, inside the shared workspace that
// every OG.1 written task uses (ShemaTeachBack wraps the same workspace).
const workspace=readFileSync(new URL('../src/features/classroom/OG1ResponseWorkspace.jsx',import.meta.url),'utf8');
const guidanceUi=readFileSync(new URL('../src/features/classroom/OG1AnswerGuidance.jsx',import.meta.url),'utf8');
assert.match(workspace,/<OG1AnswerGuidance move=\{move\}/);
assert.match(guidanceUi,/isDiscussionQuestion\(move\)/);
assert.match(guidanceUi,/DISCUSSION_ANSWER_GUIDANCE/);
assert.doesNotMatch(guidanceUi,/Answer in your own words/,'wording lives in one place only');
const shema=readFileSync(new URL('../src/features/classroom/ShemaExperience.jsx',import.meta.url),'utf8');
assert.match(shema,/<OG1ResponseWorkspace \{\.\.\.props\}/);

// 4. What the grader is told, and that the answer reaches it unaltered.
const calls=[];
const fakeModel=reply=>async(_url,options)=>{
 calls.push(JSON.parse(options.body));
 return new Response(JSON.stringify({id:'fake',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(reply)}]}]}),{status:200,headers:{'content-type':'application/json'}});
};
process.env.OPENAI_API_KEY='fake-key-for-contract-test';process.env.JEREMIAH_OPENAI_MODEL_DEEP='unit-model';process.env.JEREMIAH_OPENAI_MODEL_FAST='unit-model';
const move=discussion.find(m=>m.id==='shema-try')||discussion[0];
const strong={verdict:'strong',strategy:'affirm_and_deepen',teacherMessage:'Yes.',followUpPrompt:'',misconceptionIds:[],evidenceObserved:move.evidenceIds||[]};
const weak={verdict:'weak',strategy:'misconception_correction',teacherMessage:'Not yet.',followUpPrompt:'Look again at Mark 12:29.',misconceptionIds:[],evidenceObserved:[]};

// Differently worded answers with the same meaning, including dictation noise.
const equivalent=[
 'Hear O Israel means listen and obey. The Lord our God is one Lord, echad means one, not a group of persons. Verse 5 says love him with all your heart because he is the only one. One flesh in Genesis is a marriage, it does not count persons in God, Isaiah 44:6 says beside me there is no God and Jesus quotes it in Mark 12:29.',
 'god is one lord not several. shema is a call to hear and obey and echad is the number one. since there is only one god you give him your whole heart, thats why verse 5 comes after. genesis 2:24 is about a husband and wife so it cant prove persons in god. isaiah 44 6 no god beside me. jesus said the same in mark 12 29',
 'Here owe Israel the Lord our God is won Lord. ...',
];
// Substantive doctrinal errors, however well worded.
const incorrect=[
 'Deuteronomy 6:4 is a beautifully phrased statement that the one God exists eternally as three distinct persons, which Genesis 2:24 illustrates through the unity of one flesh.',
 'The Lord our God is a Lord among the gods of Israel.',
];
for(const text of [...equivalent,...incorrect]){
 calls.length=0;
 await teachWithJeremiah({standardId:OG1.standardId,moveId:move.id,learnerResponse:{text}},{fetcher:fakeModel(strong)});
 assert.equal(calls.length,1,'one grader call');
 const sent=calls[0];
 for(const rule of DISCUSSION_GRADING_RULES)assert.ok(sent.instructions.includes(rule),'grader receives: '+rule.slice(0,50));
 assert.match(sent.instructions,/hard-coded standard is the authority/);
 const input=JSON.parse(sent.input[0].content[0].text);
 assert.equal(input.learner.response.text,text,'the learner\'s words reach the grader exactly as submitted (no silent correction)');
 assert.ok(input.currentMove.assessmentCriteria.length>0,'grader judges against the standard\'s criteria');
}
// Key grading rules, stated outright.
const rules=DISCUSSION_GRADING_RULES.join(' ');
for(const phrase of [/grammar/,/sentence structure/,/paraphrase/i,/doctrinal errors/,/never credit an idea the learner did not express/,/ambiguous/,/do not silently resolve/])assert.match(rules,phrase);

// Rote recall and objective items do not get discussion rules.
calls.length=0;
await teachWithJeremiah({standardId:OG1.standardId,moveId:recall[0].id,learnerResponse:{text:'Hear O Israel'}},{fetcher:fakeModel(strong)}).catch(()=>{});
for(const call of calls)assert.ok(!call.instructions.includes(DISCUSSION_GRADING_RULES[0]),'recall is not graded as discussion');

// 5. The app never upgrades a verdict: a strong verdict without the evidence
// IDs is reduced, and weak stays weak.
const state={...createLearningState(OG1),currentMoveId:move.id};
const unproven=saveTeachingDecision(state,OG1,move,{...strong,evidenceObserved:[],source:'openai'});
assert.equal(unproven.experience.teachingDecision.decision.verdict,'partial');
const wrong=saveTeachingDecision(state,OG1,move,{...weak,source:'openai'});
assert.equal(wrong.experience.teachingDecision.decision.verdict,'weak');

// 6. With no grader, neither a paraphrase nor a wrong answer gets a fabricated
// score: both are saved and unscored.
delete process.env.OPENAI_API_KEY;
for(const text of [equivalent[1],incorrect[0]]){
 const decision=await teachWithJeremiah({standardId:OG1.standardId,moveId:move.id,learnerResponse:{text}});
 assert.equal(decision.verdict,'unscored');
}
console.log(`OG.1 discussion guidance: ${discussion.length} discussion questions, ${recall.length} recall item excluded; grader rules, verbatim answers and verdict guards verified with a fake model (no paid calls).`);
