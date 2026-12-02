// Preview-only direct Classroom test entry (?classroomTest=1#lesson).
// Owner direction #70 7357691194. Offline: no browser, network or paid call.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {register} from 'node:module';

// App modules use Vite-style extensionless imports; resolve them as .js here.
register('data:text/javascript,'+encodeURIComponent(`export async function resolve(s,c,next){try{return await next(s,c);}catch(e){if(e?.code==='ERR_MODULE_NOT_FOUND'&&/^\\.{1,2}\\//.test(s)&&!/\\.[cm]?jsx?$/.test(s))return next(s+'.js',c);throw e;}}`));

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};
const memStore=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size;},m};};
const src=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');

// A preview build with a browser-like window; the define is a global here.
globalThis.__CLASSROOM_TEST_ENTRY__=true;
const win={location:{search:'',hostname:'jeremiah-git-branch.vercel.app',href:'https://jeremiah-git-branch.vercel.app/'},sessionStorage:memStore(),localStorage:memStore(),history:{state:null,replaceState(_s,_t,url){win.location.href=url;win.location.search=new URL(url).search;}}};
globalThis.window=win;globalThis.sessionStorage=win.sessionStorage;globalThis.localStorage=win.localStorage;
const at=search=>{win.location.search=search;win.location.href='https://jeremiah-git-branch.vercel.app/'+search+'#lesson';};

const entry=await import('../src/core/classroom/classroomTestEntry.js');
const {readClassroomTestMode,CLASSROOM_TEST_SESSION_KEY,CLASSROOM_TEST_STANDARD_ID}=entry;
const engine=await import('../src/core/classroom/learningEngine.js');
const {default:content}=await import('../src/core/classroom/content/OG_1_LESSON.js');
const session=await import('../src/core/classroom/classroomSessionData.js');

await test('the flag is ignored outside preview builds (production, standalone pilot)',()=>{
 const s=memStore();
 assert.deepEqual(readClassroomTestMode({search:'?classroomTest=1',hostname:'jeremiah.app',session:s,testBuild:false}),{enabled:false,fresh:false});
 assert.deepEqual(readClassroomTestMode({search:'?classroomTest=fresh',hostname:'jeremiah.app',session:s,testBuild:false}),{enabled:false,fresh:false});
 assert.equal(s.m.size,0,'a production build stores nothing');
});
await test('the pilot host ignores the flag even in a preview build',()=>{
 const s=memStore();
 for(const h of ['pilot.jeremiah.app','PILOT.jeremiah.app.'])assert.equal(readClassroomTestMode({search:'?classroomTest=1',hostname:h,session:s,testBuild:true}).enabled,false);
 assert.equal(s.m.size,0);
});
await test('?classroomTest=1 and =fresh turn test mode on for the tab; =0 turns it off',()=>{
 const s=memStore(),o={hostname:'x.vercel.app',session:s,testBuild:true};
 assert.deepEqual(readClassroomTestMode({...o,search:''}),{enabled:false,fresh:false});
 assert.deepEqual(readClassroomTestMode({...o,search:'?classroomTest=1'}),{enabled:true,fresh:false});
 assert.deepEqual(readClassroomTestMode({...o,search:''}),{enabled:true,fresh:false},'kept for this tab');
 assert.deepEqual(readClassroomTestMode({...o,search:'?discussionVoice=1&classroomTest=fresh'}),{enabled:true,fresh:true});
 assert.deepEqual(readClassroomTestMode({...o,search:'?classroomTest=0'}),{enabled:false,fresh:false});
 assert.equal(s.getItem(CLASSROOM_TEST_SESSION_KEY),null);
 assert.deepEqual(readClassroomTestMode({...o,search:'?classroomTest=yes'}),{enabled:false,fresh:false},'only 1 or fresh');
});
await test('test progress is stored apart from real progress; real progress is never read or changed',()=>{
 win.localStorage.m.clear();win.sessionStorage.m.clear();at('');
 const real=engine.createLearningState(content,'direct');real.currentMoveId=content.instructionalMoves[3].id;
 engine.saveLearningState(real);
 const realKey='jeremiah-learning-state:OG.1.LESSON.18:direct';
 const realRaw=win.localStorage.getItem(realKey);assert.ok(realRaw,'real key unchanged');
 at('?classroomTest=1');
 const t=engine.loadLearningState(content,'direct');
 assert.equal(t.currentMoveId,content.instructionalMoves[0].id,'a test tab does not read real progress');
 t.currentMoveId=content.instructionalMoves[5].id;engine.saveLearningState(t);
 assert.ok(win.localStorage.getItem('jeremiah-learning-state:classroom-test:OG.1.LESSON.18:direct'));
 assert.equal(win.localStorage.getItem(realKey),realRaw,'real progress untouched by a test save');
 engine.clearLearningState(content,'direct');
 assert.equal(win.localStorage.getItem(realKey),realRaw,'real progress untouched by a test reset');
 at('?classroomTest=0');
 assert.equal(engine.loadLearningState(content,'direct').currentMoveId,content.instructionalMoves[3].id,'leaving test mode returns to real progress');
});
await test('applying the entry on #lesson selects OG.1.LESSON.18 and the new player, fresh and resumed',async()=>{
 const {applyClassroomTestEntry}=await import('../src/app/applyClassroomTestEntry.js');
 win.localStorage.m.clear();win.sessionStorage.m.clear();
 win.sessionStorage.setItem('jeremiah-og1-classic','1');win.sessionStorage.setItem('jeremiah-pilot-active','1');
 at('');assert.equal(applyClassroomTestEntry('lesson'),false,'nothing without the flag');
 assert.equal(session.getActiveClassroomStandardId(),'OG.1.1.18','baseline: plain #lesson is the legacy default');
 at('?classroomTest=1');assert.equal(applyClassroomTestEntry('home'),true);
 assert.equal(session.getActiveClassroomStandardId(),'OG.1.1.18','other routes are left alone');
 assert.equal(applyClassroomTestEntry('lesson'),true);
 assert.equal(session.getActiveClassroomStandardId(),CLASSROOM_TEST_STANDARD_ID);
 assert.equal(session.getActiveClassroomSessionPreset(),'direct');
 assert.equal(win.sessionStorage.getItem('jeremiah-og1-classic'),null,'legacy-view flag cleared');
 assert.equal(win.sessionStorage.getItem('jeremiah-pilot-active'),null,'not a pilot session');
 // Resume: progress saved in test mode survives a reload.
 const s=engine.loadLearningState(content,'direct');s.currentMoveId=content.instructionalMoves[4].id;engine.saveLearningState(s);
 assert.equal(applyClassroomTestEntry('lesson'),true);
 assert.equal(engine.loadLearningState(content,'direct').currentMoveId,content.instructionalMoves[4].id,'resumed');
 // Fresh: clears only the test run and drops "fresh" from the address so a reload resumes.
 at('?discussionVoice=1&classroomTest=fresh');
 assert.equal(applyClassroomTestEntry('lesson'),true);
 assert.equal(engine.loadLearningState(content,'direct').currentMoveId,content.instructionalMoves[0].id,'fresh run');
 assert.equal(new URLSearchParams(win.location.search).get('classroomTest'),'1');
 assert.equal(new URLSearchParams(win.location.search).get('discussionVoice'),'1');
});
await test('test runs record no pilot milestones and send no survey',async()=>{
 const calls=[];globalThis.fetch=async(...a)=>{calls.push(a);return {ok:true};};
 const {recordPilotMilestone}=await import('../src/features/pilot/pilotProgress.js');
 win.location.hostname='localhost';at('?classroomTest=1');
 recordPilotMilestone('started',0);
 assert.equal(calls.length,0,'no /api/pilot/progress in test mode');
 const survey=src('src/features/pilot/OG1PilotSurvey.jsx');
 const guard=survey.indexOf('if(testRun){setError('),post=survey.indexOf("fetch('/api/pilot/feedback'");
 assert.ok(guard>survey.indexOf('async function submit(){')&&guard<post,'survey returns before /api/pilot/feedback in test mode');
 win.location.hostname='jeremiah-git-branch.vercel.app';
});
await test('vite exposes the entry only to preview builds of the full app',async()=>{
 // The gate lives in buildFlags.mjs (shared with the discussion-voice gate) and is wired in vite.config.js.
 const cfg=src('vite.config.js')+'\n'+src('buildFlags.mjs');
 assert.match(cfg,/buildFlags\(env\)/);
 const {buildFlags}=await import('../buildFlags.mjs');
 assert.equal(buildFlags({VERCEL_ENV:'preview'}).classroomTestEntry,true);
 assert.equal(buildFlags({VERCEL_ENV:'production',VITE_CLASSROOM_TEST_ENTRY:'true'}).classroomTestEntry,false);
 assert.equal(buildFlags({VERCEL_ENV:'preview',VITE_OG1_EVALUATION:'true'}).classroomTestEntry,false);
 assert.match(cfg,/env\.VERCEL_ENV !== "production" &&\s*env\.VITE_OG1_EVALUATION !== "true" &&\s*\(env\.VERCEL_ENV === "preview" \|\| env\.VITE_CLASSROOM_TEST_ENTRY === "true"\)/);
 assert.match(cfg,/__CLASSROOM_TEST_ENTRY__: JSON\.stringify\(classroomTestEntry\)/);
 assert.match(src('src/app/AppShell.jsx'),/applyClassroomTestEntry\(route\)/);
 assert.doesNotMatch(src('src/features/pilot/OG1EvaluationApp.jsx'),/classroomTest/,'standalone pilot app has no test entry');
});
console.log(`\n${passed} classroom test-entry checks passed.`);
