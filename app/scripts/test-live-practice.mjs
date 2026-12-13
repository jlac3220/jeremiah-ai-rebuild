// Live practice (Practice with Jeremiah in Live mode, adults): offline checks.
// No network: the provider is a mock; nothing paid runs.
import assert from 'node:assert/strict';
import {handleLiveTalk,sessionConfig,CHARACTER,VOICE_INSTRUCTIONS,PRACTICE_VOICE_INSTRUCTIONS,practiceBrainInstructions,PRACTICE_TOOLS,PRACTICE_TOOL_NAMES} from '../server/liveTalkHandler.mjs';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {createLivePracticeTools,cleanRecitation,fadeText,LIVE_PRACTICE_TOOL_NAMES} from '../src/core/practice/livePracticeTools.js';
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
 assert.deepEqual(r.tools.map(t=>t.name),['get_step','check_recitation','give_hint','next_verse']);
 assert.match(c.instructions,/not just repeat after you/);assert.match(r.instructions,/Never read the passage to them during fade or test/);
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
// A multi-phrase lesson verse and a one-phrase verse.
const multi=ITEMS.find(i=>i.phrases.length>=2);

test('the ladder: hear once, build phrase by phrase, fade three rounds, then from memory',async()=>{
 let said='';const states=[],outcomes=[];
 const tools=createLivePracticeTools({items:[multi],learnerText:async()=>said,onState:x=>states.push(x),onOutcome:(i,o)=>outcomes.push(o.result)});
 const hear=await run(tools,'get_step');
 assert.equal(hear.stage,'hear');assert.ok(hear.jeremiah_says.endsWith(multi.kjvText),'hears the exact KJV once');
 assert.equal(hear.next.stage,'build');assert.equal(hear.next.jeremiah_says,multi.phrases[0],'build gives only the first phrase');
 for(let k=0;k<multi.phrases.length;k++){
  said=multi.phrases.slice(0,k+1).join(' ');
  const r=await run(tools,'check_recitation');
  assert.equal(r.result,'exact');
  if(k<multi.phrases.length-1){assert.equal(r.next.stage,'build');assert.equal(r.next.jeremiah_says,multi.phrases[k+1],'only the new phrase is given');}
  else assert.equal(r.next.stage,'fade');
 }
 for(let level=1;level<=3;level++){
  const st=states.at(-1);assert.equal(st.stage,'fade');assert.equal(st.fade,level);assert.equal(st.screen,fadeText(multi.kjvText,level));
  said=multi.kjvText;const r=await run(tools,'check_recitation');
  assert.equal(r.result,'exact');assert.equal(r.next.jeremiah_says,null,'fade and test never read the passage');
 }
 assert.equal(states.at(-1).stage,'test');assert.equal(states.at(-1).screen,null);
 said='Okay, '+multi.kjvText+' I\'m done.';
 assert.equal((await run(tools,'check_recitation')).result,'memorized');assert.deepEqual(outcomes,['memorized']);
});
test('building checks only the phrases so far; a miss names the exact KJV focus phrase',async()=>{
 let said='';
 const tools=createLivePracticeTools({items:[multi],learnerText:async()=>said});
 await run(tools,'get_step');
 said=multi.phrases[0];await run(tools,'check_recitation');
 const r=await run(tools,'check_recitation');
 assert.equal(r.result,'close');assert.equal(r.focus,multi.phrases[1]);assert.equal(r.stage,'build');
 assert.ok(!JSON.stringify(r).includes('"said"'),'the learner\'s words are never handed back to speak');
 said='';assert.equal((await run(tools,'check_recitation')).result,'empty');
});
test('review passages go straight to the memory test; two misses bring back first letters',async()=>{
 let said='';const outcomes=[];
 const tools=createLivePracticeTools({items:[multi],learnerText:async()=>said,isReview:()=>true,onOutcome:(i,o)=>outcomes.push(o.result)});
 const st=await run(tools,'get_step');
 assert.equal(st.stage,'test');assert.equal(st.jeremiah_says,null);assert.match(st.then,/review/);
 said=multi.phrases[0];await run(tools,'check_recitation');
 const back=await run(tools,'check_recitation');
 assert.equal(back.next.stage,'fade');assert.equal(back.next.round,3);
 said=multi.kjvText;await run(tools,'check_recitation');
 assert.equal((await run(tools,'check_recitation')).result,'exact-with-help','help means it is not a clean memory');
 assert.deepEqual(outcomes,['exact-with-help']);
});
test('hints: a few words, then the stuck phrase, then all of it; hints spoil "memorized"',async()=>{
 let said='';
 const tools=createLivePracticeTools({items:[multi],learnerText:async()=>said,isReview:()=>true});
 const h1=await run(tools,'give_hint'),h2=await run(tools,'give_hint'),h3=await run(tools,'give_hint');
 assert.equal(h1.say,multi.phrases[0].split(/\s+/).slice(0,3).join(' '));
 assert.equal(h2.say,multi.phrases[0]);assert.equal(h3.say,multi.kjvText);
 said=multi.kjvText;assert.equal((await run(tools,'check_recitation')).result,'exact-with-help');
});
test('one-phrase verse skips building; next_verse moves on and reports done',async()=>{
 const outcomes=[];
 const tools=createLivePracticeTools({items:[john,multi],learnerText:async()=>'',onOutcome:(i,o)=>outcomes.push([i.id,o.result])});
 const h=await run(tools,'get_step');assert.equal(h.next.stage,'fade');
 const n=await run(tools,'next_verse');assert.equal(n.done,false);assert.equal(n.first_step.stage,'hear');
 const d=await run(tools,'next_verse');assert.equal(d.done,true);assert.equal(d.memorized,0);
 assert.deepEqual(outcomes,[[john.id,'learning'],[multi.id,'learning']]);
 assert.equal(JSON.parse(await tools.run('shell')).error,'unknown');
});
test('fading keeps punctuation and first letters, hides more each round',()=>{
 const v='In the beginning was the Word, and the Word was with God.';
 assert.equal(fadeText(v,1).split(' ').filter(w=>w.includes('_')).length,3);
 assert.equal(fadeText(v,2).split(' ').filter(w=>w.includes('_')).length,6);
 assert.equal(fadeText(v,3),'I_ t__ b______ w__ t__ W___, a__ t__ W___ w__ w___ G__.');
 assert.equal(fadeText('Jesus wept.',3),'J____ w___.');
});
test('cleanRecitation trims openers and done-words, never words inside or that the verse itself uses',()=>{
 assert.equal(cleanRecitation('Um okay, Jesus wept. I\'m done.','Jesus wept.'),'Jesus wept');
 assert.equal(cleanRecitation('so be it. Amen.','So be it. Amen.'),'so be it. Amen.');
 assert.equal(cleanRecitation('So God so loved','So God so loved'),'So God so loved');
 assert.equal(cleanRecitation('Jesus okay wept','Jesus wept.'),'Jesus okay wept');
});
test('a learner error inside the tools never throws to the call',async()=>{
 const tools=createLivePracticeTools({items:[multi],learnerText:async()=>{throw new Error('mic');},isReview:()=>true});
 assert.equal(JSON.parse(await tools.run('check_recitation')).error,'unavailable');
 assert.throws(()=>createLivePracticeTools({items:[],learnerText:async()=>''}));
});

let passed=0;
for(const [n,f] of tests){try{await f();passed++;console.log('ok - '+n);}catch(e){console.log('not ok - '+n);console.error(e);process.exitCode=1;}}
console.log(process.exitCode?`Live practice checks FAILED (${passed}/${tests.length})`:`Live practice checks passed (${passed})`);
