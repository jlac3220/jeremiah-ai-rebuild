// Live practice (Practice with Jeremiah in Live mode, adults): offline checks.
// No network: the provider is a mock; nothing paid runs.
import assert from 'node:assert/strict';
import {handleLiveTalk,sessionConfig,CHARACTER,VOICE_INSTRUCTIONS,PRACTICE_VOICE_INSTRUCTIONS,practiceBrainInstructions,PRACTICE_TOOLS,PRACTICE_TOOL_NAMES} from '../server/liveTalkHandler.mjs';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {createLivePracticeTools,cleanRecitation,LIVE_PRACTICE_TOOL_NAMES} from '../src/core/practice/livePracticeTools.js';
import {buildPassageItem} from '../src/core/practice/passageSource.js';
import {OG1_PRACTICE_ITEMS} from '../src/core/practice/og1Practice.js';
import {isLivePracticeRoute} from '../src/features/live/liveRoute.js';

const ENV=Object.freeze({VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,
 JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',
 OPENAI_API_KEY:'sk-test',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'});
const SDP='v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
const tests=[];const test=(n,f)=>tests.push([n,f]);
function call(action,body,{env=ENV,owner=true,fetcher,reserve=async()=>{}}={}){
 const res={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};
 const req={method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app'},body:JSON.stringify(body)};
 return handleLiveTalk(req,res,{env,fetcher,reserve,isOwnerReq:()=>owner,store:{},service:async(_q,_s,_n,work)=>work()})
  .then(()=>({status:res.statusCode,json:JSON.parse(res.body)}));
}

// Two real KJV-shaped items: one lesson verse and one learner-chosen passage.
const lesson=OG1_PRACTICE_ITEMS.find(i=>!i.excerpt);
const john=buildPassageItem({book:'John',chapter:11,from:35,to:35,verses:[{verse:35,text:'Jesus wept.'}]}).item;
const ITEMS=[lesson,john];

test('one Jeremiah: practice uses the same voice and the same character lines as Live talk',()=>{
 const p=sessionConfig(ENV,{mode:'practice'}),t=sessionConfig(ENV);
 assert.equal(p.audio.output.voice,'ash');assert.equal(p.audio.output.voice,t.audio.output.voice);assert.equal(p.model,t.model);
 for(const k of ['who','plainWords','noRambling','mishear','boundaries','safety'])assert.ok(PRACTICE_VOICE_INSTRUCTIONS.includes(CHARACTER[k]),k);
 for(const v of Object.values(CHARACTER))assert.ok(VOICE_INSTRUCTIONS.includes(v));
});
test('practice session: memorization-only voice, coaching brain, four no-argument tools, no standards library',()=>{
 const c=sessionConfig(ENV,{mode:'practice'});
 assert.equal(c.instructions,PRACTICE_VOICE_INSTRUCTIONS);
 assert.match(c.instructions,/memorization only/);assert.match(c.instructions,/Never say a verse, a reference, or even one word of Scripture from your own memory/);
 assert.match(c.instructions,/Do not jump in during a pause/);assert.match(c.instructions,/Ask Jeremiah is the place for questions/);
 const r=c.delegation.responses;
 assert.equal(r.instructions,practiceBrainInstructions());assert.ok(!r.instructions.includes('LIBRARY'));
 assert.deepEqual(r.tools.map(t=>t.name),['get_verse','check_recitation','give_hint','next_verse']);
 for(const t of PRACTICE_TOOLS)assert.deepEqual(Object.keys(t.parameters.properties),[]);
 assert.deepEqual([...PRACTICE_TOOL_NAMES],[...LIVE_PRACTICE_TOOL_NAMES]);
});
test('talk-session: mode practice sends the practice config; anything else stays Live talk',async()=>{
 const sent=[];const fetcher=async(url,init)=>{sent.push(JSON.parse(init.body));return {ok:true,status:201,json:async()=>({session:{id:'s'},transport:{sdp:'v=0\r\na'}})};};
 assert.equal((await call('talk-session',{sdp:SDP,mode:'practice'},{fetcher})).status,200);
 assert.equal((await call('talk-session',{sdp:SDP,mode:'weird'},{fetcher})).status,200);
 assert.equal(sent[0].session.instructions,PRACTICE_VOICE_INSTRUCTIONS);
 assert.equal(sent[1].session.instructions,VOICE_INSTRUCTIONS);
 assert.equal((await call('talk-session',{sdp:SDP,mode:'practice'},{owner:false})).status,403);
 assert.equal((await call('talk-tool',{name:'check_recitation',arguments:'{}'})).status,400,'practice tools are never run on the server');
});
test('route: #talk-practice in preview builds only',()=>{
 assert.equal(isLivePracticeRoute('#talk-practice',true),true);assert.equal(isLivePracticeRoute('#talk-practice',false),false);assert.equal(isLivePracticeRoute('#talk',true),false);
});

const run=async(tools,name)=>JSON.parse(await tools.run(name));
test('get_verse gives the exact KJV words from the item, never from a model',async()=>{
 const tools=createLivePracticeTools({items:ITEMS,learnerText:async()=>''});
 const v=await run(tools,'get_verse');
 assert.equal(v.kjv,lesson.kjvText);assert.equal(v.reference,lesson.reference);assert.equal(v.passage,1);assert.equal(v.of,2);
});
test('check_recitation: exact, close with exact KJV focus words, unclear, empty',async()=>{
 let said='';const outcomes=[];
 const tools=createLivePracticeTools({items:ITEMS,learnerText:async()=>said,onOutcome:(i,o)=>outcomes.push([i.id,o.result])});
 said='';assert.equal((await run(tools,'check_recitation')).result,'empty');
 const words=lesson.kjvText.replace(/[^A-Za-z\s']/g,' ').split(/\s+/).filter(Boolean);
 said=words.slice(0,-1).join(' ');
 const close=await run(tools,'check_recitation');
 assert.equal(close.result,'close');assert.ok(lesson.phrases.includes(close.focus));
 assert.ok(!JSON.stringify(close).includes('"said"'),'the learner\'s words are never handed back to speak');
 said=lesson.kjvText.replace(/\bthy\b/i,'the');
 if(/\bthy\b/i.test(lesson.kjvText))assert.equal((await run(tools,'check_recitation')).result,'unclear');
 said='Okay, '+lesson.kjvText+' I\'m done.';
 assert.equal((await run(tools,'check_recitation')).result,'exact');
 assert.deepEqual(outcomes,[[lesson.id,'exact']]);
});
test('hints climb to the whole verse; next_verse moves on and reports done',async()=>{
 const outcomes=[];
 const tools=createLivePracticeTools({items:ITEMS,learnerText:async()=>'',onOutcome:(i,o)=>outcomes.push([i.id,o.result,o.hints])});
 const h1=await run(tools,'give_hint'),h2=await run(tools,'give_hint'),h3=await run(tools,'give_hint'),h4=await run(tools,'give_hint');
 assert.equal(h1.hint_level,1);assert.match(h1.say,/^It begins: /);assert.equal(h3.hint_level,3);assert.ok(h3.say.endsWith(lesson.kjvText));assert.equal(h4.hint_level,3);
 assert.ok(h2.say.startsWith('Listen: '));
 const n=await run(tools,'next_verse');
 assert.equal(n.done,false);assert.equal(n.kjv,'Jesus wept.');
 const d=await run(tools,'next_verse');
 assert.equal(d.done,true);assert.equal(d.passages,2);
 assert.deepEqual(outcomes,[[lesson.id,'shown',3],[john.id,'moved-on',0]]);
 assert.equal(JSON.parse(await tools.run('shell')).error,'unknown');
});
test('cleanRecitation trims openers and done-words, never words inside or that the verse itself uses',()=>{
 assert.equal(cleanRecitation('Um okay, Jesus wept. I\'m done.','Jesus wept.'),'Jesus wept');
 assert.equal(cleanRecitation('so be it. Amen.','So be it. Amen.'),'so be it. Amen.');
 assert.equal(cleanRecitation('So God so loved','So God so loved'),'So God so loved');
 assert.equal(cleanRecitation('Jesus okay wept','Jesus wept.'),'Jesus okay wept');
});
test('a learner error inside the tools never throws to the call',async()=>{
 const tools=createLivePracticeTools({items:ITEMS,learnerText:async()=>{throw new Error('mic');}});
 assert.equal(JSON.parse(await tools.run('check_recitation')).error,'unavailable');
 assert.throws(()=>createLivePracticeTools({items:[],learnerText:async()=>''}));
});

let passed=0;
for(const [n,f] of tests){try{await f();passed++;console.log('ok - '+n);}catch(e){console.log('not ok - '+n);console.error(e);process.exitCode=1;}}
console.log(process.exitCode?`Live practice checks FAILED (${passed}/${tests.length})`:`Live practice checks passed (${passed})`);
