// Coach him: owner only, standards still decide, and it can never stop an answer.
process.env.JEREMIAH_OPENAI_MODEL_FAST='gpt-6-luna';
import assert from 'node:assert/strict';
import {draftGuide,handleCoaching,coachingStore,cleanRounds,coachedExamples,loadExamples,BEYOND,COACHING} from '../server/coaching.mjs';
import {answerTyped} from '../server/typedJeremiah.mjs';
import {handleAskJeremiah} from '../server/askJeremiahHandler.mjs';
// A stand-in for Redis that answers the three scripts.
const db=new Map();
const evalFn=async(s,[k],a)=>{assert.equal(k,COACHING.key);if(s.includes("'HSET'")){if(!db.has(a[0])&&db.size>=Number(a[2]))return 0;db.set(a[0],a[1]);return 1;}if(s.includes('HVALS'))return [...db.values()];return db.delete(a[0])?1:0;};
const store=coachingStore(evalFn);
const hit=async(action,body,owner=true)=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(x){this.body=JSON.parse(x);}};await handleCoaching({method:'POST',body},res,action,{owner,store});return res;};
const lesson={question:'Who’s right?',rounds:[{answer:'A long one.',note:'Too much. Start with Philip.'}],guide:'Start inside the story, then let them say it.',kept:'Philip had walked with him for years. What was he still missing?'};
for(const a of ['keep','list','remove']){const r=await hit(a,lesson,false);assert.equal(r.statusCode,403,a);}assert.equal(db.size,0,'nobody but the owner can teach him');
let r=await hit('keep',lesson);assert.equal(r.statusCode,200);r=await hit('list',{});assert.equal(r.body.lessons[0].kept,lesson.kept);assert.deepEqual(r.body.lessons[0].rounds,lesson.rounds);
assert.equal((await hit('keep',{question:'x'})).statusCode,400);assert.equal((await hit('nope',{})).statusCode,404);
const ex=await loadExamples(store);assert.match(ex,/- Start inside the story, then let them say it\./);assert.match(ex,/never a source of teaching; the standards alone decide/);
assert.ok(!ex.includes(lesson.kept)&&!ex.includes(lesson.question),'he never sees the answer, so he cannot recite it');assert.equal((await hit('keep',{...lesson,guide:' '})).statusCode,400);
assert.equal(coachedExamples([]),'');assert.equal(await loadExamples({list:async()=>{throw new Error('down');}}),'');assert.equal(await loadExamples({list:()=>new Promise(()=>{})},20),'','slow storage never holds him up');
assert.equal(cleanRounds({rounds:Array(9).fill({answer:'a',note:'b'})}).length,6);assert.equal(cleanRounds({rounds:[{answer:'a'}]}).length,0);
// In an answer: the owner's note goes in as the coach; anyone else's is ignored.
const run=async(text,opts)=>{let sent;const out=await answerTyped({question:lesson.question,history:[],coach:{rounds:lesson.rounds}},{env:{OPENAI_API_KEY:'k',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'},coaching:store,request:async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({output:[{type:'message',content:[{type:'output_text',text}]}]})};},...opts});return {out,sent};};
let a=await run('Philip asked him.',{owner:true});assert.deepEqual(a.sent.input.map(i=>i.role),['user','assistant','developer']);assert.match(a.sent.input[2].content[0].text,/Start with Philip/);assert.match(a.sent.instructions,/WHAT YOUR COACH HAS TAUGHT YOU/);assert.ok(!a.sent.instructions.includes(lesson.kept));assert.equal(a.out.status,'answered');
a=await run(BEYOND+' No standard covers that.',{owner:true});assert.deepEqual([a.out.status,a.out.answer],['beyond','No standard covers that.']);
a=await run('Hi.',{owner:false});assert.deepEqual(a.sent.input.map(i=>i.role),['user']);
// Through the real door, without a passkey.
{const res={setHeader(){},end(x){this.body=JSON.parse(x);}};await handleAskJeremiah({method:'POST',url:'/api/jeremiah/ask?coaching=list',headers:{host:'x'},body:{}},res,{env:{},store:{},coaching:store});assert.equal(res.statusCode,403);assert.equal(res.body.lessons,undefined);}
// The guideline is written from his remarks, and he can change it later.
{
 let sent;const g=await draftGuide({question:'How are you saved?',rounds:[{answer:'Hello! A list.',note:'nobody screams hello'},{answer:'Hey.',note:'Much better'}],kept:'The good one.'},{env:{OPENAI_API_KEY:'k',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'},request:async(_u,o)=>{sent=JSON.parse(o.body);return {json:async()=>({output:[{content:[{type:'output_text',text:'- When you first meet someone, greet them easily.\n\n- When you use two passages, show how they fit.\nextra'}]}]})};}});
 assert.equal(g,'When you first meet someone, greet them easily.\nWhen you use two passages, show how they fit.');assert.match(sent.instructions,/never what to teach/);assert.match(sent.instructions,/only to the start of a new conversation/);
 await assert.rejects(draftGuide({},{env:{}}),e=>e.status===400);
 const id=(await hit('list',{})).body.lessons[0].id;assert.equal((await hit('edit',{id,guide:g},false)).statusCode,403);assert.equal((await hit('edit',{id,guide:g})).body.guide,g);assert.equal((await hit('edit',{id:'no',guide:g})).statusCode,400);assert.equal(db.size,1);
 assert.match(await loadExamples(store),/- When you first meet someone, greet them easily\.\n- When you use two passages/);
 const res={setHeader(){},end(x){this.body=JSON.parse(x);}};let called=0;await handleAskJeremiah({method:'POST',url:'/api/jeremiah/ask?coaching=draft',headers:{host:'x'},body:{kept:'x'}},res,{env:{},store:{},coaching:store,draft:async()=>{called++;return 'x';}});assert.equal(res.statusCode,403);assert.equal(called,0,'only the owner can spend on it');
}
r=await hit('list',{});assert.equal((await hit('remove',{id:r.body.lessons[0].id})).body.removed,true);assert.equal(db.size,0);
// His first six, saved as loose remarks, become guidelines; his own rewrites stay.
{
 const old=['Why would you not mention the Old Testment…"\n\nWhen someone asks who God is, start in the Old Testament, then show how he made himself known in Jesus.','2. "Feels a little like … that is the only sign…"\n\nCall speaking in tongues the initial sign.','You can’t say … I don’t teach You can’t be so blunt and rude','They said: Would be better if there was a short greeting. Like … Hello\nHe said: Hello! That’s an important question.\nYou','Maybe … something like … we both believe in One God our defections','A little more than just Hello! Nah … nobody screens hello','You can teach from the story.','Say what the apostles taught, not what you teach. Stay gentle, even when the answer is no.'];
 old.forEach((guide,i)=>db.set('o'+i,JSON.stringify({id:'o'+i,at:99-i,question:'q',rounds:[],guide,kept:'k'})));
 const seen=await loadExamples(store);assert.ok(!/He said|Testment|Feels a little|blunt|defections|screens/.test(seen));assert.match(seen,/- When you use two passages, show how one explains the other\./);assert.equal(seen.split('\n- ').length-1,7);
 assert.match(seen,/as the truth you live by/);assert.ok(!seen.includes('not what you teach'));const l=(await hit('list',{})).body.lessons;assert.equal(l.length,8);assert.equal(l[6].guide,old[6]);assert.ok(!JSON.stringify(l).includes('tidied'));
 const saved=[...db.values()].join('');assert.ok(!/He said|Testment|tidied/.test(saved));assert.equal((await hit('list',{},false)).statusCode,403);db.clear();
}
console.log('Coach him: checked.');
