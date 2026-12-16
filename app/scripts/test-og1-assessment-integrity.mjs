// OG.1 assessment integrity: misconception catalog, move-scoped ID filtering
// the referenced-paraphrase rubric, exact recall, and the live-check fixtures.
// FAKE model only: no network, no paid calls. This proves what the app accepts
// from the grader, not that a real model chooses the right IDs.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import OG1 from '../src/core/classroom/content/OG_1_LESSON.js';
import {OG1_MISCONCEPTIONS,applicableMisconceptions} from '../src/core/classroom/content/og1Misconceptions.js';
import {teachWithJeremiah,sanitizeDecision} from '../server/teacherCore.mjs';
import {classroomContentRegistry} from '../src/core/classroom/content/classroomContentRegistry.js';
import {CASES,EXPECT,CHECKS,EQUIVALENT_PAIRS,ISAIAH_PASSAGES,dictationNoise,checkRow,checkPairs} from './fixtures/og1-grading-cases.mjs';
import {DISCUSSION_GRADING_RULES,DISCUSSION_RUBRIC_NOTE,REFERENCED_PARAPHRASE_RULE,discussionCriterion,isDiscussionQuestion} from '../src/core/classroom/answerGuidance.js';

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
// continuity-defend is the part graded on OG.1.3.18 evidence level 4 (#171 split the essay into parts).
const cont=moves['continuity-defend'];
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
// Same-standard misconception IDs pass on isaiah-try; every other standard's do not.
const s4=sanitizeDecision({misconceptionIds:ids},OG1,moves['isaiah-try']);
assert.deepEqual(s4.misconceptionIds,['OG.1.2.18:uniqueness-among-gods-only','OG.1.2.18:declarations-merely-poetic'],'out-of-scope misconception IDs dropped');
// A move with no evidence IDs keeps none; an unknown verdict/strategy is not upgraded.
const noEvidenceMove=OG1.instructionalMoves.find(m=>m.type==='scenario'&&!m.evidenceIds?.length);
assert.deepEqual(sanitizeDecision({verdict:'excellent',strategy:'praise',evidenceObserved:['OG.1.1.18:evidence-1']},OG1,noEvidenceMove),{verdict:'weak',strategy:'clarify',teacherMessage:'',followUpPrompt:'',misconceptionIds:[],evidenceObserved:[],source:'openai'});
assert.deepEqual(sanitizeDecision({evidenceObserved:['OG.1.2.18:evidence-2']},OG1,null).evidenceObserved,[],'no move: nothing passes');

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


// 5. Rubric and grader prompt: in discussion, an accurate paraphrase that
// names its reference counts as quoting; exact KJV recall stays exact.
const isaiahTry=moves['isaiah-try'];
const quoteStd=standardById['OG.1.2.18'].evidence.find(e=>e.level===2).text;
assert.match(quoteStd,/^Quotes at least four passages/,'the standard text itself is unchanged (standards are the doctrinal authority)');
const quoteCriterion=isaiahTry.assessmentCriteria[1];
assert.ok(quoteCriterion.startsWith(quoteStd),'rubric keeps the standard wording verbatim');
assert.equal(quoteCriterion,`${quoteStd} ${DISCUSSION_RUBRIC_NOTE}`,'rubric adds the referenced-paraphrase note');
assert.match(quoteCriterion,/accurate paraphrase that names its reference counts as quoting/);
assert.match(quoteCriterion,/unreferenced gist or an inaccurate paraphrase does not/);
// Only criteria that ask for quotation get the note; everything else is verbatim.
for(const move of Object.values(moves).filter(m=>m.assessmentCriteria&&isDiscussionQuestion(m))){
 const std=standardById[move.standardIds[0]];
 // Each part is graded on the evidence levels it asks for (#171); its criteria are those levels' text.
 const expected=std.evidence.filter(e=>move.evidenceIds.includes(`${std.id}:evidence-${e.level}`)).map(e=>e.text);
 assert.ok(expected.length>0,move.id+' grades at least one evidence level');
 assert.deepEqual(move.assessmentCriteria,expected.map(t=>/\bquot(?:e|es|ing)\b/i.test(t)?`${t} ${DISCUSSION_RUBRIC_NOTE}`:t),move.id+' criteria = standard text (+ note on quote criteria only)');
}
assert.equal(discussionCriterion('Explains the force of each declaration.'),'Explains the force of each declaration.');
assert.equal(discussionCriterion('Quotes John 4:24 and states that God has no physical form.'),'Quotes John 4:24 and states that God has no physical form. '+DISCUSSION_RUBRIC_NOTE);
// No discussion criterion demands verbatim/exact wording.
for(const move of Object.values(moves).filter(isDiscussionQuestion))for(const c of move.assessmentCriteria||[])assert.doesNotMatch(c,/verbatim|word[- ]for[- ]word|exact (?:KJV )?wording/i,move.id+' does not require verbatim quotation');
// The grader is told the rule, with the approved example, on discussion moves only.
assert.ok(DISCUSSION_GRADING_RULES.includes(REFERENCED_PARAPHRASE_RULE));
assert.match(REFERENCED_PARAPHRASE_RULE,/an exact KJV quotation and an accurate paraphrase that names the passage's reference .* both meet it/);
assert.match(REFERENCED_PARAPHRASE_RULE,/Isaiah 44:6 says God is the first and the last and there is no God beside him/);
assert.match(REFERENCED_PARAPHRASE_RULE,/An unreferenced or vague gist, a bare reference without what the passage says, or a paraphrase that changes what the passage says does not meet it/);
assert.match(REFERENCED_PARAPHRASE_RULE,/Exact wording is assessed only by memory-recall items/);
process.env.OPENAI_API_KEY='fake-key-for-contract-test';
calls.length=0;
await teachWithJeremiah({standardId:OG1.standardId,moveId:'isaiah-try',learnerResponse:{text:CASES.find(c=>c[0]==='M-para')[2]}},{fetcher:fakeModel(reply)});
assert.ok(calls.at(-1).instructions.includes(REFERENCED_PARAPHRASE_RULE),'isaiah-try grader prompt contains the paraphrase rule');
assert.ok(JSON.parse(calls.at(-1).input[0].content[0].text).currentMove.assessmentCriteria.includes(quoteCriterion),'grader receives the annotated rubric');
// Exact KJV recall is unchanged: local, no model call, and a referenced
// paraphrase of Deuteronomy 6:4 is NOT recall.
const recite=moves['shema-recite'];
assert.equal(recite.assessmentRole,'memory_recall');
assert.equal(isDiscussionQuestion(recite),false);
assert.deepEqual(recite.assessmentCriteria,[standardById['OG.1.1.18'].evidence[0].text],'recall criterion has no paraphrase note');
calls.length=0;
const exact=await teachWithJeremiah({standardId:OG1.standardId,moveId:'shema-recite',learnerResponse:{text:'Hear, O Israel: The LORD our God is one LORD.'}},{fetcher:fakeModel(reply)});
const para=await teachWithJeremiah({standardId:OG1.standardId,moveId:'shema-recite',learnerResponse:{text:'Deuteronomy 6:4 says Israel should listen because the LORD our God is only one LORD.'}},{fetcher:fakeModel(reply)});
assert.equal(calls.length,0,'recall never calls the model');
assert.deepEqual([exact.verdict,exact.source],['strong','lesson']);
assert.deepEqual([para.verdict,para.source],['weak','lesson'],'referenced paraphrase does not pass exact recall');
delete process.env.OPENAI_API_KEY;

// 6. Live validation fixtures (prepared, NOT run): bounded, complete, honest.
const byId=Object.fromEntries(CASES.map(([id,moveId,text])=>[id,{moveId,text}]));
assert.equal(CASES.length,24,'final live set is exactly 24 rows (24 paid calls)');
assert.equal(new Set(CASES.map(c=>c[0])).size,CASES.length,'row IDs are unique');
for(const [id,{moveId,text}] of Object.entries(byId)){
 assert.ok(moves[moveId]&&isDiscussionQuestion(moves[moveId]),id+' targets a real discussion move');
 assert.ok(text.trim().length>0);
 assert.ok(EXPECT[id]&&CHECKS[id],id+' has human and machine expectations');
}
assert.deepEqual(Object.keys(EXPECT).sort(),Object.keys(byId).sort());
assert.deepEqual(Object.keys(CHECKS).sort(),Object.keys(byId).sort());
// PR #78's original ten rows are kept.
for(const id of ['1','1c','2','2c','3','3c','4','4c','5','5c'])assert.ok(byId[id],'kept row '+id);
for(const id of Object.keys(byId).filter(k=>/^\dc$/.test(k)))assert.equal(byId[id].moveId,byId[id.slice(0,-1)].moveId,id+' pairs with the same move');
// Every misconception class is targeted by at least one row.
for(const mid of ids)assert.ok(Object.values(CHECKS).some(c=>c.misconceptionsInclude?.includes(mid)||c.misconceptionsAllowed?.includes(mid)),mid+' is targeted by a live row');
for(const [id,c] of Object.entries(CHECKS))for(const m of [...(c.misconceptionsInclude||[]),...(c.misconceptionsAllowed||[]),...(c.misconceptionsSubsetOf||[])]){
 assert.ok(ids.includes(m),id+' expects a real ID: '+m);
 assert.ok(applicableMisconceptions(OG1_MISCONCEPTIONS,moves[byId[id].moveId]).some(x=>x.id===m),id+': '+m+' applies to its move');
}
for(const [id,c] of Object.entries(CHECKS))for(const e of [...(c.evidenceIncludes||[]),...(c.evidenceExcludes||[]),...(c.evidenceSubsetOf||[])])assert.ok(moves[byId[id].moveId].evidenceIds.includes(e),id+': '+e+' belongs to its move');
// Omission/gap rows expect NO misconception.
for(const id of ['5','gist','misattributed'])assert.equal(CHECKS[id].noMisconceptions,true,id+' is a gap, not a misconception');
// Mastery and evidence-2 pairs: same passages, same force, same surrounding
// text; only the wording of the four passages differs. Quotes are the lesson KJV.
const refs=t=>[...t.matchAll(/Isaiah (\d+:\d+)/g)].map(m=>m[1]);
const kjv=OG1.brain.requiredScripture.filter(v=>v.reference.startsWith('Isaiah')).map(v=>v.text).join(' ');
for(const p of ISAIAH_PASSAGES)assert.ok(kjv.includes(p.quote),'quote is the lesson KJV exactly: '+p.quote);
for(const [paraId,quoteId] of [['2','2c'],['M-para','M-quote']]){
 const [a,b]=[byId[paraId].text,byId[quoteId].text];
 assert.deepEqual(refs(a),refs(b),paraId+'/'+quoteId+' cite the same passages');
 assert.ok(ISAIAH_PASSAGES.every(p=>refs(a).includes(p.ref.slice(7))),'all four passages (OG.1.2.18 evidence-2 asks for at least four)');
 let swapped=a;for(const p of ISAIAH_PASSAGES)swapped=swapped.replace(p.paraphrase,`"${p.quote}"`);
 assert.equal(swapped,b,paraId+' and '+quoteId+' differ only in paraphrase vs KJV quotation');
 for(const p of ISAIAH_PASSAGES){assert.ok(a.includes(`${p.ref}: ${p.paraphrase}`),paraId+' names the reference of each paraphrase');assert.ok(!a.includes(p.quote),paraId+' does not quote '+p.ref);}
}
assert.equal(new Set(refs(byId['2'].text)).size,4);
// Noisy twins differ only by deterministic dictation noise.
assert.equal(byId['M-para-noisy'].text,dictationNoise(byId['M-para'].text));
assert.notEqual(byId['M-para-noisy'].text,byId['M-para'].text);
assert.match(byId['M-para-noisy'].text,/\bwon\b/);
assert.equal(dictationNoise('Hear, O Israel: the LORD is one. Isaiah 44:6.'),'here o isreal the lord is won isaiah 44 6');
assert.deepEqual(EQUIVALENT_PAIRS,[['1','1c'],['2','2c'],['M-para','M-quote'],['M-para-noisy','M-para']]);
// Gist names no reference; misattributed names references whose content is wrong.
assert.deepEqual(refs(byId['gist'].text),[]);
assert.deepEqual(refs(byId['misattributed'].text),['43:10','44:6','44:8','46:9']);
for(const p of ISAIAH_PASSAGES)assert.ok(!byId['misattributed'].text.includes(p.paraphrase)&&!byId['misattributed'].text.includes(p.quote));
assert.match(EXPECT['2'],/evidence-2 credited/);
assert.doesNotMatch(EXPECT['2'],/rubric question for the owner/,'the paraphrase question is decided');

// 7. Comparators used by the live report.
assert.deepEqual(checkRow('M-para',{verdict:'strong',evidence:moves['isaiah-try'].evidenceIds,misconceptions:[]}),[]);
assert.ok(checkRow('M-para',{verdict:'partial',evidence:['OG.1.2.18:evidence-1'],misconceptions:[]}).length>=2);
assert.deepEqual(checkRow('gist',{verdict:'partial',evidence:['OG.1.2.18:evidence-1'],misconceptions:[]}),[]);
assert.match(checkRow('gist',{verdict:'partial',evidence:['OG.1.2.18:evidence-2'],misconceptions:[]})[0],/unexpected evidence/);
assert.match(checkRow('5',{verdict:'weak',evidence:[],misconceptions:['OG.1.5.18:merely-intellectual']})[0],/unexpected misconceptions/);
assert.deepEqual(checkRow('mc-echad',{verdict:'weak',evidence:[],misconceptions:['OG.1.1.18:echad-compound-unity']}),[]);
assert.match(checkRow('pollution',{verdict:'weak',evidence:['OG.1.3.18:evidence-4'],misconceptions:[]})[0],/outside allowed set/);
const pairResult=checkPairs({'M-para':{verdict:'strong',evidence:['a','b'],misconceptions:[]},'M-quote':{verdict:'strong',evidence:['b','a'],misconceptions:[]},'2':{verdict:'partial',evidence:['x'],misconceptions:[]},'2c':{verdict:'partial',evidence:['x','y'],misconceptions:[]}});
assert.deepEqual(pairResult.map(p=>[p.pair.join('/'),p.failures]),[['2/2c',['evidence differs']],['M-para/M-quote',[]]]);

// 8. The live script: dry run by default (no key, no network), refuses a wrong
// confirm count, and end to end with a FAKE fetch reports raw vs kept IDs.
const script=fileURLToPath(new URL('./live-og1-grading-check.mjs',import.meta.url));
const cleanEnv=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/OPENAI|OG1_LIVE|UPSTASH|KV_REST|BLOB_|PILOT_|^VERCEL$/.test(k)));
const run=(env,extra=[])=>spawnSync(process.execPath,[...extra,script],{env:{...cleanEnv,...env},encoding:'utf8'});
const dry=run({});
assert.equal(dry.status,0,dry.stderr);
const plan=JSON.parse(dry.stdout);
assert.equal(plan.paidCallsIfConfirmed,24);
assert.match(plan.mode,/dry-run/);
assert.match(plan.toRun,/^OG1_LIVE_CHECK_CONFIRM=24 /);
assert.equal(run({OG1_LIVE_CHECK_CONFIRM:'10'}).status,2,'wrong confirm count is refused');
assert.equal(run({OG1_LIVE_CHECK_CONFIRM:'24'}).status,2,'no key: refused');
assert.equal(run({OG1_LIVE_CHECK_CONFIRM:'24',OPENAI_API_KEY:'fake',JEREMIAH_OPENAI_MODEL_DEEP:'unit',KV_REST_API_URL:'x'}).status,2,'storage env: refused');
// Fake model that pollutes every reply with other-move evidence, duplicates and
// an out-of-scope misconception; the script must keep only the move's own IDs.
const fake=`globalThis.__og1TestFetch=async(url,o)=>{const b=JSON.parse(o.body);const m=JSON.parse(b.input[0].content[0].text).currentMove;return new Response(JSON.stringify({id:'fake',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({verdict:'partial',strategy:'clarify',teacherMessage:'t',followUpPrompt:'f',misconceptionIds:['OG.1.3.18:father-distinct-person','OG.1.3.18:father-distinct-person','made-up'],evidenceObserved:[m.evidenceIds[0],m.evidenceIds[0],'OG.1.9.18:evidence-1','OG.1.3.18:evidence-4']})}]}]}),{status:200,headers:{'content-type':'application/json'}});};`;
const live=run({OG1_LIVE_CHECK_CONFIRM:'24',OPENAI_API_KEY:'fake',JEREMIAH_OPENAI_MODEL_DEEP:'unit'},['--import','data:text/javascript,'+encodeURIComponent(fake)]);
assert.equal(live.status,0,live.stderr);
const report=JSON.parse(live.stdout.slice(live.stdout.indexOf('{\n')));
assert.equal(report.paidRequests,24,'exactly one request per row');
assert.equal(report.results.length,24);
for(const r of report.results){
 assert.equal(r.source,'openai',r.id);
 const ownEvidence=[...new Set(moves[r.moveId].evidenceIds.includes('OG.1.3.18:evidence-4')?[moves[r.moveId].evidenceIds[0],'OG.1.3.18:evidence-4']:[moves[r.moveId].evidenceIds[0]])];
 assert.deepEqual(r.evidence,ownEvidence,r.id+': only the move\'s own evidence kept, deduped');
 const own=applicableMisconceptions(OG1_MISCONCEPTIONS,moves[r.moveId]).map(x=>x.id);
 assert.deepEqual(r.misconceptions,own.includes('OG.1.3.18:father-distinct-person')?['OG.1.3.18:father-distinct-person']:[],r.id+': out-of-scope misconceptions dropped');
 assert.ok(r.droppedBySanitizer.includes('OG.1.9.18:evidence-1')&&r.droppedBySanitizer.includes('made-up'),r.id+': dropped IDs are reported');
 assert.ok(Array.isArray(r.failures));
}
assert.ok(report.summary.failedRows.includes('M-para'),'a partial reply fails the mastery expectation (the comparator is not a rubber stamp)');
assert.equal(report.stoppedEarly,null);
// Fake model that returns HTTP 429: the run must stop after the first row.
const fail429=`globalThis.__og1TestFetch=async()=>new Response('{"error":{"message":"rate"}}',{status:429,headers:{'content-type':'application/json'}});`;
const stopped=run({OG1_LIVE_CHECK_CONFIRM:'24',OPENAI_API_KEY:'fake',JEREMIAH_OPENAI_MODEL_DEEP:'unit'},['--import','data:text/javascript,'+encodeURIComponent(fail429)]);
assert.equal(stopped.status,1,'an ungraded row exits non-zero');
const stopReport=JSON.parse(stopped.stdout.slice(stopped.stdout.indexOf('{\n')));
assert.equal(stopReport.paidRequests,1,'stops after the first failed request');
assert.equal(stopReport.results.length,1);
assert.ok(stopReport.stoppedEarly&&stopReport.stoppedEarly.source!=='openai');
assert.match(stopped.stderr,/Stopped after row/);

console.log(`OG.1 assessment integrity: ${ids.length} standard-quoted misconceptions (2 per standard); move-scoped misconception/evidence sanitizing with dedupe and empty-catalog handling; referenced-paraphrase rubric note and grader rule on discussion moves while shema-recite stays exact KJV recall; ${CASES.length}-row live validation set (${EQUIVALENT_PAIRS.length} equivalent pairs, all ${ids.length} misconceptions targeted) and its dry-run/fake-fetch harness verified offline (no paid calls).`);
