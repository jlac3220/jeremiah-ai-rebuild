// OG.1 assessment integrity: misconception catalog, move-scoped ID filtering
// and the paired live-check fixtures. FAKE model only: no network, no paid
// calls. This proves what the app accepts from the grader, not that a real
// model chooses the right IDs.
import assert from 'node:assert/strict';
import OG1 from '../src/core/classroom/content/OG_1_LESSON.js';
import {OG1_MISCONCEPTIONS,applicableMisconceptions} from '../src/core/classroom/content/og1Misconceptions.js';
import {teachWithJeremiah,sanitizeDecision} from '../server/teacherCore.mjs';
import {classroomContentRegistry} from '../src/core/classroom/content/classroomContentRegistry.js';
import {CASES,EXPECT} from './fixtures/og1-grading-cases.mjs';

const moves=Object.fromEntries(OG1.instructionalMoves.map(m=>[m.id,m]));
const standardById=Object.fromEntries(OG1.coveredStandards.map(s=>[s.id,s]));

// 1. Catalog: stable, unique IDs; every entry quotes its OG.1 standard verbatim.
assert.equal(OG1.brain.misconceptions,OG1_MISCONCEPTIONS,'the lesson grades against this catalog');
const ids=OG1_MISCONCEPTIONS.map(m=>m.id);
assert.equal(new Set(ids).size,ids.length,'IDs are unique');
assert.deepEqual(ids,[
 'OG.1.1.18:echad-compound-unity','OG.1.1.18:shema-superseded',
 'OG.1.2.18:uniqueness-among-gods-only','OG.1.2.18:declarations-merely-poetic',
 'OG.1.3.18:nt-revises-monotheism','OG.1.3.18:father-distinct-person',
 'OG.1.4.18:trinitarian-position-misstated','OG.1.4.18:prayer-not-grounded-in-incarnation',
 'OG.1.5.18:merely-intellectual','OG.1.5.18:divided-allegiance',
],'IDs are stable (saved learner state stores them)');
for(const m of OG1_MISCONCEPTIONS){
 assert.equal(m.standardIds.length,1,m.id+' belongs to one standard');
 assert.ok(m.id.startsWith(m.standardIds[0]+':'),m.id+' is prefixed by its standard');
 const s=standardById[m.source.standardId];
 assert.ok(s,m.id+' cites an OG.1 standard');
 assert.equal(m.source.standardId,m.standardIds[0]);
 const field=m.source.field==='scope'?s.scope:s.evidence.find(e=>`evidence-${e.level}`===m.source.field)?.text;
 assert.ok(field?.includes(m.source.text),m.id+' quotes '+m.source.standardId+' '+m.source.field+' verbatim');
 assert.ok(m.label&&m.description,m.id+' has a label and description');
}
for(const s of OG1.coveredStandards)assert.ok(OG1_MISCONCEPTIONS.some(m=>m.standardIds.includes(s.id)),s.id+' has catalog coverage');

// 2. Applicability: each written move sees only its own standard's entries.
for(const id of ['shema-try','isaiah-try','continuity-try','distinction-try','devotion-try']){
 const move=moves[id];
 const applicable=applicableMisconceptions(OG1.brain.misconceptions,move);
 assert.equal(applicable.length,2,id+' has two applicable entries');
 for(const m of applicable)assert.deepEqual(m.standardIds,move.standardIds);
}
assert.deepEqual(applicableMisconceptions([],moves['shema-try']),[],'empty catalog → nothing applies');
assert.deepEqual(applicableMisconceptions(undefined,moves['shema-try']),[]);
const legacy=[{id:'x',description:'lesson-wide'}];
assert.deepEqual(applicableMisconceptions(legacy,moves['shema-try']),legacy,'entries without standardIds (older lessons) stay lesson-wide');

// 3. sanitizeDecision: drop unknown, cross-move and cross-standard IDs; dedupe.
const cont=moves['continuity-try'];
const s1=sanitizeDecision({verdict:'weak',strategy:'misconception_correction',teacherMessage:'',followUpPrompt:'',
 misconceptionIds:['OG.1.3.18:father-distinct-person','OG.1.3.18:father-distinct-person','OG.1.1.18:echad-compound-unity','made-up',null],
 evidenceObserved:['OG.1.3.18:evidence-4','OG.1.3.18:evidence-4','OG.1.2.18:evidence-2','OG.1.3.18:evidence-9','evidence-4','',7]},OG1,cont);
assert.deepEqual(s1.misconceptionIds,['OG.1.3.18:father-distinct-person'],'other-standard and unknown misconception IDs dropped, duplicates removed');
assert.deepEqual(s1.evidenceObserved,['OG.1.3.18:evidence-4'],'cross-move, invalid and bare evidence IDs dropped, duplicates removed');
// Same-standard but different move: shema-recite owns evidence-1, shema-try does not.
const s2=sanitizeDecision({verdict:'partial',evidenceObserved:['OG.1.1.18:evidence-1','OG.1.1.18:evidence-2']},OG1,moves['shema-try']);
assert.deepEqual(s2.evidenceObserved,['OG.1.1.18:evidence-2'],'evidence from another move of the same standard is dropped');
// Garbage shapes do not throw.
const s3=sanitizeDecision({verdict:'partial',misconceptionIds:'OG.1.3.18:father-distinct-person',evidenceObserved:{a:1}},OG1,cont);
assert.deepEqual([s3.misconceptionIds,s3.evidenceObserved],[[],[]]);
// Empty catalog: nothing passes, whatever the model says.
const empty={...OG1,brain:{...OG1.brain,misconceptions:[]}};
assert.deepEqual(sanitizeDecision({misconceptionIds:['OG.1.3.18:father-distinct-person']},empty,cont).misconceptionIds,[]);
// Order preserved for valid evidence.
assert.deepEqual(sanitizeDecision({evidenceObserved:['OG.1.2.18:evidence-2','OG.1.2.18:evidence-1']},OG1,moves['isaiah-try']).evidenceObserved,['OG.1.2.18:evidence-2','OG.1.2.18:evidence-1']);

// 4. End to end with a fake model: the grader sees only applicable entries and
// the "assert, not omit" rule; the returned decision is filtered.
const calls=[];
const fakeModel=reply=>async(_url,options)=>{calls.push(JSON.parse(options.body));
 return new Response(JSON.stringify({id:'fake',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(reply)}]}]}),{status:200,headers:{'content-type':'application/json'}});};
process.env.OPENAI_API_KEY='fake-key-for-contract-test';process.env.JEREMIAH_OPENAI_MODEL_DEEP='unit-model';process.env.JEREMIAH_OPENAI_MODEL_FAST='unit-model';
const reply={verdict:'weak',strategy:'misconception_correction',teacherMessage:'Not yet.',followUpPrompt:'Look again at verse 4.',
 misconceptionIds:['OG.1.3.18:father-distinct-person','OG.1.4.18:trinitarian-position-misstated','OG.1.3.18:father-distinct-person'],
 evidenceObserved:['OG.1.3.18:evidence-1','OG.1.4.18:evidence-1','OG.1.3.18:evidence-1']};
const d=await teachWithJeremiah({standardId:OG1.standardId,moveId:'continuity-try',learnerResponse:{text:CASES.find(c=>c[0]==='3')[2]}},{fetcher:fakeModel(reply)});
assert.equal(d.source,'openai');
assert.deepEqual(d.misconceptionIds,['OG.1.3.18:father-distinct-person']);
assert.deepEqual(d.evidenceObserved,['OG.1.3.18:evidence-1']);
const sent=calls.at(-1);
const input=JSON.parse(sent.input[0].content[0].text);
assert.deepEqual(input.standard.misconceptions.map(m=>m.id),['OG.1.3.18:nt-revises-monotheism','OG.1.3.18:father-distinct-person'],'grader sees only this move\'s entries');
for(const m of input.standard.misconceptions)assert.deepEqual(Object.keys(m).sort(),['description','id','label']);
assert.match(sent.instructions,/only when the learner's own words assert that claim/);
assert.match(sent.instructions,/A missing idea, an incomplete answer or a vague answer is a gap, not a misconception/);
assert.match(sent.instructions,/If that list is empty, return no misconception IDs/);
assert.match(sent.instructions,/Return only evidence IDs listed in currentMove\.evidenceIds/);
// A lesson with an empty catalog sends an empty list and accepts no IDs.
const emptyLesson=Object.values(classroomContentRegistry).find(c=>c!==OG1&&!(c.brain?.misconceptions||[]).length&&c.instructionalMoves?.some(m=>m.type==='free_response'&&m.evidenceIds?.length));
const emptyMove=emptyLesson.instructionalMoves.find(m=>m.type==='free_response'&&m.evidenceIds?.length);
const e=await teachWithJeremiah({standardId:emptyLesson.standardId,moveId:emptyMove.id,learnerResponse:{text:'An answer.'}},
 {fetcher:fakeModel({...reply,misconceptionIds:['OG.1.3.18:father-distinct-person','anything'],evidenceObserved:[...emptyMove.evidenceIds,'OG.1.3.18:evidence-1']})});
assert.deepEqual(e.misconceptionIds,[],emptyLesson.standardId+': empty catalog yields no misconception IDs');
assert.deepEqual(e.evidenceObserved,emptyMove.evidenceIds,emptyLesson.standardId+': only that move\'s evidence survives');
assert.deepEqual(JSON.parse(calls.at(-1).input[0].content[0].text).standard.misconceptions,[]);
delete process.env.OPENAI_API_KEY;

// 5. Paired fixtures. Pair 2/2c must be genuinely equivalent: same passages,
// same stated force for each; 2c's quotations must be the lesson's KJV text.
const byId=Object.fromEntries(CASES.map(([id,moveId,text])=>[id,{moveId,text}]));
for(const [id,{moveId}] of Object.entries(byId))assert.ok(moves[moveId],id+' targets a real move');
for(const id of Object.keys(byId).filter(k=>k.endsWith('c')))assert.equal(byId[id].moveId,byId[id.slice(0,-1)].moveId,id+' pairs with the same move');
const refs=t=>[...t.matchAll(/Isaiah (\d+:\d+)/g)].map(m=>m[1]);
const clauses=t=>t.split(/Isaiah \d+:\d+:\s*/).filter(Boolean).map(c=>c.split(/,?\s+so\s+/).at(-1).trim());
const [two,twoC]=[byId['2'].text,byId['2c'].text];
assert.deepEqual(refs(two),['43:10','44:6','44:8','46:9']);
assert.deepEqual(refs(twoC),refs(two),'2 and 2c cite the same four passages');
assert.equal(new Set(refs(two)).size,4,'four distinct passages (OG.1.2.18 evidence-2 asks for at least four)');
assert.deepEqual(clauses(twoC),clauses(two),'2 and 2c state the same force for each passage, in the same words');
const kjv=OG1.brain.requiredScripture.filter(v=>v.reference.startsWith('Isaiah')).map(v=>v.text).join(' ');
const quotes=[...twoC.matchAll(/"([^"]+)"/g)].map(m=>m[1]);
assert.equal(quotes.length,4,'2c quotes each passage');
for(const q of quotes)assert.ok(kjv.includes(q),'2c quotes the lesson KJV exactly: '+q);
assert.ok(!/"/.test(two),'2 paraphrases (no quotations)');
// The rubric is unchanged: the paraphrase/quotation question is recorded, not decided.
assert.match(standardById['OG.1.2.18'].evidence.find(e=>e.level===2).text,/^Quotes at least four passages/);
assert.match(EXPECT['2'],/rubric question for the owner/);
// Discussion vs exact recall stays distinct: isaiah-try is graded as discussion; shema-recite is recall.
assert.equal(moves['isaiah-try'].assessmentRole,undefined);
assert.equal(moves['shema-recite'].assessmentRole,'memory_recall');
// Expectations name only real catalog IDs; omission rows expect none.
for(const [id,text] of Object.entries(EXPECT))for(const m of text.matchAll(/OG\.1\.\d\.18:[a-z-]+/g))assert.ok(ids.includes(m[0]),id+' expects a real ID: '+m[0]);
assert.match(EXPECT['5'],/NO misconception ID/);

console.log(`OG.1 assessment integrity: ${ids.length} standard-quoted misconceptions (2 per standard), move-scoped misconception/evidence filtering with dedupe, empty-catalog handling, and an equivalent Isaiah pair verified offline (no paid calls).`);
