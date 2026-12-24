// Real-time Live Jeremiah (server/liveTalkHandler.mjs): offline checks.
// No network: the provider is a mock fetcher; nothing paid runs.
import assert from 'node:assert/strict';
import {calls} from './liveMinutesRedis.mjs';
import {handleLiveTalk,sessionConfig,readStandards,checkSpoken,brainInstructions,VOICE_INSTRUCTIONS,MIND_TOOLS,GO_TO_TOOL,TALK_DEFAULTS,TRIAL_VOICES,talkCorpus} from '../server/liveTalkHandler.mjs';
import {VOICES} from '../src/features/live/hisVoice.js';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';

const ENV=Object.freeze({VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,
 JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',
 OPENAI_API_KEY:'sk-test',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'});
const SDP='v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
const tests=[];const test=(n,f)=>tests.push([n,f]);

function call(action,body,{env=ENV,owner=true,fetcher,reserve=async()=>{}}={}){
 const res={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};
 const req={method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app'},body:JSON.stringify(body)};
 return handleLiveTalk(req,res,{...calls,env,fetcher,reserve,isOwnerReq:()=>owner,store:{},service:async(_q,_s,_n,work)=>work()})
  .then(()=>({status:res.statusCode,json:JSON.parse(res.body)}));
}

test('session config: GPT-Live voice, Ash, Responses brain with the standards library and one read tool',()=>{
 const c=sessionConfig(ENV);
 assert.equal(c.model,'gpt-live-1.1');assert.equal(c.audio.output.voice,'cedar');
 for(const v of TRIAL_VOICES)for(const mode of ['talk','practice'])assert.equal(sessionConfig(ENV,{mode,voice:v}).audio.output.voice,v);
 assert.equal(sessionConfig(ENV,{voice:'nope'}).audio.output.voice,'cedar');assert.deepEqual(VOICES.map(v=>v.id),[...TRIAL_VOICES]);
 assert.equal(c.delegation.type,'responses');assert.equal(c.delegation.responses.model,'gpt-6-luna');
 assert.deepEqual(c.delegation.responses.tools,[...MIND_TOOLS,GO_TO_TOOL],'read standards and passages, and move around the app by voice');
 assert.match(c.delegation.responses.instructions,/OG\.9\.3\.18 \| The Holy Spirit/);
 assert.match(c.delegation.responses.instructions,/Matt\. 3:16/);
 assert.ok(c.delegation.acknowledgement_delay_ms===800,'within the provider limit');
 assert.match(VOICE_INSTRUCTIONS,/Never say you are thinking or checking/);
 // Dec 12 iPhone run: evolution vs creation got a filler, then silence.
 assert.match(VOICE_INSTRUCTIONS,/If nothing comes back, say you lost your train of thought/);
 // Dec 12 iPhone run: a rambling greeting that invented a day for Jeremiah.
 assert.match(VOICE_INSTRUCTIONS,/Never describe your own day/);
 // Dec 23, the first call by someone new: "it just wasn't flowing". Short, with
 // the three policies OpenAI's guide names; a television is not an interruption.
 for(const h of ['Backchannel policy:','Interruption policy:','Delegation policy:'])assert.ok(VOICE_INSTRUCTIONS.includes(h),h);
 assert.match(VOICE_INSTRUCTIONS,/television .* is not an interruption: finish what you are saying/);
 assert.ok(VOICE_INSTRUCTIONS.split(/\s+/).length<720,'keep it short');
 // Dec 12 iPhone run: the voice answered a Trinity comparison itself, as an outsider.
 assert.match(VOICE_INSTRUCTIONS,/never say a verse, a Bible fact or a teaching it did not give you/);
 assert.match(VOICE_INSTRUCTIONS,/never as one view among others/);
 assert.match(c.delegation.responses.instructions,/CONFIDENT IN THE DOCTRINE/);
 assert.doesNotMatch(c.delegation.responses.instructions,/NOT_COVERED/);
 assert.equal(sessionConfig({...ENV,JEREMIAH_LIVE_TALK_VOICE:'cinder'}).audio.output.voice,'cinder');
 assert.throws(()=>sessionConfig({...ENV,JEREMIAH_OPENAI_MODEL_FAST:''}),/missing_brain_model/);
});

test('read_standards returns only published standards, at most four',()=>{
 const out=JSON.parse(readStandards(JSON.stringify({ids:['OG.9.3.18','NOPE','OG.1.1.18','OG.1.2.18','OG.1.3.18','OG.1.4.18']})));
 assert.deepEqual(out.standards.map(s=>s.id),['OG.9.3.18','OG.1.1.18','OG.1.2.18','OG.1.3.18']);
 assert.ok(out.standards[0].scripture.length>0);
 assert.deepEqual(JSON.parse(readStandards('not json')).standards,[]);
 assert.deepEqual(JSON.parse(readStandards({ids:['XX.1']})).standards,[]);
});

test('after-the-fact check: approved KJV quotes and cited references pass; invented ones are flagged',()=>{
 const shema=talkCorpus().get('OG.1.1.18','adult').scripture.find(v=>/Deut/.test(v.reference)).excerpt;
 assert.deepEqual(checkSpoken('Moses told Israel "'+shema.split(' ').slice(0,8).join(' ')+'" in Deuteronomy 6:4.'),{ok:true,issues:[]});
 assert.deepEqual(checkSpoken('Matthew 3:16 calls Him the Spirit of God.'),{ok:true,issues:[]});
 assert.equal(checkSpoken('Jesus said "I am the third person of the Godhead forever."').ok,false);
 assert.ok(checkSpoken('Read Obadiah 1:21 tonight.').issues.includes('reference-not-approved'));
 assert.deepEqual(checkSpoken('Hey, good to hear from you. What’s on your mind?'),{ok:true,issues:[]});
 // Dec 12 iPhone run: modern spelling in the transcript of an exact KJV quote.
 assert.deepEqual(checkSpoken('As it says, “For in him dwelleth all the fullness of the Godhead bodily”, which is Colossians 2:9.'),{ok:true,issues:[]});
 // Dec 12 iPhone run: a transcript glitch ("we 're") is not a quotation.
 assert.deepEqual(checkSpoken('Yeah, we \'re connecting passages. John 3:5 on its own doesn\'t spell out every step.'),{ok:true,issues:[]});
 assert.equal(checkSpoken('We \'re told "I am the third person of the Godhead forever."').ok,false);
});

test('gate and owner: off unless the trial preview is opted in; non-owners refused; kill switch',async()=>{
 assert.equal((await call('talk-session',{sdp:SDP},{env:{...ENV,VERCEL_ENV:'production'}})).status,404);
 assert.equal((await call('talk-session',{sdp:SDP},{env:{...ENV,JEREMIAH_LIVE_TALK:'off'}})).status,404);
 assert.equal((await call('talk-session',{sdp:SDP},{owner:false})).status,403);
});

test('session: posts the SDP and config to /v1/live/sessions and returns the answer',async()=>{
 let sent;
 const fetcher=async(url,init)=>{sent={url,body:JSON.parse(init.body),auth:init.headers.Authorization};return {ok:true,status:201,json:async()=>({session:{id:'live_1'},transport:{type:'webrtc',sdp:'v=0\r\nanswer'}})};};
 const r=await call('talk-session',{sdp:SDP},{fetcher});
 assert.equal(r.status,200);assert.equal(r.json.sdp,'v=0\r\nanswer');assert.equal(r.json.sessionId,'live_1');assert.equal(r.json.maxMinutes,TALK_DEFAULTS.maxMinutes);
 assert.equal(sent.url,'https://api.openai.com/v1/live/sessions');assert.equal(sent.auth,'Bearer sk-test');
 assert.deepEqual(sent.body.transport,{type:'webrtc',sdp:SDP});assert.equal(sent.body.session.model,'gpt-live-1.1');
});

test('session: budget refusal and provider errors stop before or after the call, with codes only',async()=>{
 let calls=0;const fetcher=async()=>{calls++;return {ok:false,status:400,json:async()=>({error:{code:'invalid_value',param:'session.audio.output.voice',message:'secret words'}})};};
 const b=await call('talk-session',{sdp:SDP},{fetcher,reserve:async()=>{throw Object.assign(new Error('over'),{code:'budget',which:'day'});}});
 assert.equal(b.status,429);assert.equal(calls,0);
 const p=await call('talk-session',{sdp:SDP},{fetcher});
 assert.equal(p.status,502);assert.equal(p.json.code,'invalid_value');assert.equal(p.json.param,'session.audio.output.voice');assert.ok(!JSON.stringify(p.json).includes('secret'));
 assert.equal((await call('talk-session',{sdp:'nope'},{fetcher})).status,400);
});

test('tool and check actions',async()=>{
 const t=await call('talk-tool',{name:'read_standards',arguments:'{"ids":["OG.9.3.18"]}'});
 assert.equal(JSON.parse(t.json.output).standards[0].id,'OG.9.3.18');
 assert.equal((await call('talk-tool',{name:'shell',arguments:'{}'})).status,400);
 const c=await call('talk-check',{text:'Read Obadiah 1:21.'});
 assert.equal(c.json.ok,false);
});

test('brain prompt lists every published adult standard',()=>{
 const lib=talkCorpus().audiences.adult;
 const p=brainInstructions(lib.map(id=>({id,title:'t',passages:''})));
 for(const id of lib)assert.ok(p.includes(id+' | '));
});

let passed=0;
for(const [n,f] of tests){try{await f();passed++;console.log('ok - '+n);}catch(e){console.log('not ok - '+n);console.error(e);process.exitCode=1;}}
console.log(process.exitCode?`Live talk checks FAILED (${passed}/${tests.length})`:`Live talk checks passed (${passed})`);
// Owner diagnosis (Dec 15 2026): a switched-off link says why and on which branch, never a secret.
{const r=await call('talk-session',{sdp:SDP},{env:{...ENV,JEREMIAH_LIVE_TALK:'off'}});
 const b=JSON.stringify(r.json??r.body??'');
 if(!b.includes('talk-off'))throw new Error('404 should name the talk-off reason: '+b);
 if(/sk-|OPENAI|BUDGET_CENTS/.test(b))throw new Error('404 must not reveal secrets: '+b);
 console.log('ok - switched-off link names its reason and branch');}
// The mind (owner, Dec 23 2026: "you keep patching instead of fixing… he has to be
// able to look at the standards and give a good answer… there is One God").
{
 const {readStandards,readPassage,checkSpoken,brainInstructions,talkCorpus,VOICE_INSTRUCTIONS:voice,sessionConfig:cfg}=await import('../server/liveTalkHandler.mjs');
 const {corpusLibrary}=await import('../prototypes/jeremiah-live/safety/conversation.mjs');
 const corpus=talkCorpus(),lib=corpusLibrary(corpus,'adult'),brain=brainInstructions(lib);
 const at=brain.indexOf('WHAT YOU TEACH (id'),rules=brain.slice(0,at),taught=brain.slice(at);
 // Every standard is in front of him, with what it teaches, and One God is the ground.
 for(const id of corpus.audiences.adult){const s=corpus.get(id,'adult');assert.ok(taught.includes(`${id} | ${s.title} | `),id);assert.ok(taught.includes(s.statement.slice(-40)),id+' statement');}
 // One man: the call and Chat start from the owner's own words.
 const {TEACHER_WORDS}=await import('../server/aprilJeremiah.mjs');assert.ok(brain.startsWith(TEACHER_WORDS));
 assert.match(rules,/There is one God, and who he is matters/);assert.match(rules,/never say whether anyone is saved or lost/);assert.match(rules,/a great step toward being born again/);assert.match(rules,/THIS IS OUT LOUD/);assert.match(rules,/call go_to with that place/);assert.match(rules,/only source of doctrine, always/);
 assert.ok(!/THIS IS TYPED|NOTES, a guide/.test(brain));assert.match(voice,/even in one word/);
 assert.match(cfg(ENV,{coached:'- Start in the story.'}).delegation.responses.instructions,/- Start in the story\./);
 assert.ok(brain.length<58000,'a call carries '+brain.length);
 // Principles stay few. If this fails, fix the principle or the standard; do not raise the limit.
 assert.ok(rules.replace(/KEY VERSES[\s\S]*/,'').length<7000,'rules are '+rules.length);assert.ok(taught.length>rules.length*3,'the standards outweigh the rules');
 // No verse shouts over the rest (Acts 2:38 once stood in this list 43 times).
 const passagesOnly=taught.split('\n').map(l=>l.split(' | ').at(-1)).join('\n');assert.ok((passagesOnly.match(/Acts 2:38/g)||[]).length<=3);
 const refs=JSON.parse(readStandards({ids:['NB.5.1.18','NB.5.3.18','NB.5.5.18']})).standards.flatMap(x=>x.scripture.map(v=>v.reference));assert.equal(new Set(refs).size,refs.length,'each passage once');
 // The passages, whole and KJV; his one example is exact.
 const say=x=>JSON.parse(readPassage({reference:x}));
 for(const [where,words] of [['Acts 2:1-4','all filled with the Holy Ghost, and began to speak with other tongues'],['Acts 10:44–48','For they heard them speak with tongues, and magnify God.'],['John 8:21-30','if ye believe not that I am he, ye shall die in your sins'],['Mark 12:28-34','The Lord our God is one Lord']]){assert.ok(say(where).verses.map(v=>v.kjv).join(' ').includes(words),where);assert.equal(checkSpoken(`He read "${words}"`).ok,true,where);}
 assert.equal(checkSpoken('"they were all filled with the Holy Ghost, and began to speak with other tongues."').ok,true);
 assert.equal(say('Acts 10').verses.length,40);assert.match(say('Acts 10').more,/verse 48/);for(const bad of ['Hezekiah 3','Acts 99',''])assert.equal(say(bad).verses.length,0,bad);
 assert.equal(checkSpoken('"Then Peter danced before them all with joy."').ok,false,'invented words are still caught');
 assert.deepEqual(cfg(ENV).delegation.responses.tools.map(x=>x.name),['read_standards','read_passage','go_to']);
 const {studyPassages}=await import('./build-study-passages.mjs');assert.deepEqual(studyPassages(),{...(await import('../server/data/studyPassages.mjs')).default},'run node scripts/build-study-passages.mjs');
 assert.equal(voice.split('Delegation policy:').length,2);assert.match(voice,/written in Ask Jeremiah in the app/);
 // The whole-picture check points at real standards and gives him no answers.
 const {ANSWER_QUESTIONS,readRight}=await import('../src/features/live/answerQuestions.js');
 assert.equal(ANSWER_QUESTIONS.length,20);
 for(const x of ANSWER_QUESTIONS){assert.deepEqual(Object.keys(x),['ask','from']);for(const f of x.from||[])assert.ok(corpus.audiences.adult.some(id=>id.startsWith(f)),f);assert.ok(!brain.includes(x.ask));}
 assert.equal(readRight({from:['OG.1.']},[{id:'OG.15.1.18'}]),false);assert.equal(readRight({from:['OG.3.2']},[{id:'OG.3.2.18'}]),true);assert.equal(readRight({from:null},[]),true);assert.equal(readRight({from:[]},[]),null);
 console.log('The mind: standards first, checked.');
}
// What the owner taught him in Chat goes with him on a call.
{
 let sent;const res={setHeader(){},end(){}};
 await handleLiveTalk({method:'POST',url:'/api/jeremiah/live-voice?action=talk-session',headers:{host:'x'},body:{sdp:SDP}},res,{...calls,env:ENV,store:{},isOwnerReq:()=>true,reserve:async()=>{},service:async(_q,_s,_n,work)=>work(),
  coaching:{list:async()=>[{id:'1',at:1,guide:'Start inside the story.',kept:'An answer he liked.',question:'q'}]},fetcher:async(_u,o)=>{sent=JSON.parse(o.body).session;return {ok:true,status:200,json:async()=>({transport:{type:'webrtc',sdp:'v=0'},id:'x'})};}});
 assert.match(sent.delegation.responses.instructions,/- Start inside the story\./);assert.ok(!sent.delegation.responses.instructions.includes('An answer he liked'));
 console.log('ok - coaching reaches a call, as guidelines only');
}
// Lesson one out loud (owner, Dec 24 2026: "just like the lesson", "it should use the same stuff").
{
 const S=await import('../src/core/classroom/spokenLesson.js');const {LESSON_MIND,LESSON_MINUTES,LESSON_TOOLS,LESSON_VOICE,gradeSpoken}=await import('../server/lessonAloud.mjs');
 const {createLearningState,getStandardProgress}=await import('../src/core/classroom/learningEngine.js');const L=S.CONTENT;
 // The written lesson's steps, all of them, in its order, with every taught paragraph that is not about the page.
 const steps=L.instructionalMoves.filter(m=>m.type!=='complete').map(m=>m.id);assert.deepEqual([...new Set(S.STOPS.map(s=>s.move.id))],steps.filter(id=>L.instructionalMoves.find(m=>m.id===id).type==='teach'||S.ASKED.includes(id)));
 // Teaching first: one or two questions a chapter, each after all of that chapter's teaching.
 for(let n=1;n<=5;n++){const c=S.STOPS.filter(s=>s.chapter===n),q=c.filter(s=>s.check).length;assert.ok(q>=1&&q<=2,'chapter '+n);assert.ok(c.slice(0,-q).every(s=>s.teach)&&c.filter(s=>s.small).length<=1);}
 const read=L.instructionalMoves.filter(m=>m.type==='teach').flatMap(m=>m.teaching),told=S.STOPS.flatMap(s=>s.teach||[]);
 assert.equal(told.length,read.filter(t=>!/^(Your place is saved|Read all six)/.test(t)).length);assert.ok(!/picture:|below|screen/i.test(told.join(' ')));assert.ok(S.STOPS.every(s=>s.scripture.length&&s.scripture.every(v=>v.kjv)));
 const make=(start={})=>{const w={state:{...createLearningState(L,'direct'),...start},words:'',verdict:'strong',graded:[]};
  w.g=S.createLessonGuide({getState:()=>w.state,setState:s=>{w.state=s;},said:async()=>{const t=w.words;w.words='';return t;},grade:async(id,a)=>{w.graded.push([id,a.text]);if(w.verdict==='down')throw new Error('x');const m=L.instructionalMoves.find(x=>x.id===id);return {verdict:w.verdict,source:'openai',teacherMessage:'Note.',evidenceObserved:m.evidenceIds,misconceptionIds:[]};}});
  w.step=async(move,from)=>JSON.parse(await w.g.run('lesson_step',{move,from}));w.check=async(from,picks=[],helped=false)=>JSON.parse(await w.g.run('check_answer',JSON.stringify({from,picks,helped})));w.say=t=>{w.words=t;w.g.heard();};return w;};
 // Straight through, answering everything well: the written lesson is complete, with its own credit.
 const w=make();let r=await w.step('here',0);assert.equal(r.kind,'teach');assert.equal((await w.step('next',1)).stop,2);assert.equal((await w.step('next',1)).stop,2,'asked twice, he does not skip');
 const ends=[];for(let n=0;n<80&&!r.lesson_done;n++){
  r=await w.step('here',0);if(r.lesson_done)break;
  if(r.chapter_done){ends.push(r.chapter_done);assert.ok(r.takeaway&&r.next_chapter&&r.next_chapter_asks);assert.equal((await w.step('next',r.stop)).chapter_done,r.chapter_done,'never on by himself');w.say('Yes, go on.');r=await w.step('next',r.stop);assert.equal(r.kind,'teach');assert.ok(r.new_chapter);continue;}
  if(r.kind!=='teach'){
   assert.ok(!JSON.stringify(r).includes('"answer"'),'he never holds the answer key');
   const m=S.STOPS[r.stop-1].move,i=m.interaction;w.say(i?.expectedText?`Okay, ${i.expectedText}`:'One God, one in number, and nobody beside him.');
   const c=await w.check(r.stop,(r.pick||[]).map(p=>({item:p.id,option:i?.type==='match'?i.items.find(x=>x.id===p.id).answer:i?.type==='reasoning'?i.answer[p.id]:m.expectedChoiceIds[0]})));
   assert.equal(c.verdict,'strong',m.id);assert.equal(c.may_try_again,false);
  }
  r=await w.step('next',r.stop);
 }
 assert.deepEqual(ends,L.lessonChapters.slice(0,4).map(c=>c.title),'each chapter closes');
 assert.ok(r.lesson_done&&r.takeaways.length);assert.equal(w.state.currentMoveId,'complete');assert.equal(getStandardProgress(L,w.state),100);assert.ok(w.state.milestones.complete);
 assert.deepEqual(Object.keys(w.state.experience.standardEvidence).sort(),L.lessonChapters.map(c=>c.standardId).filter(id=>id!=='OG.1.2.18').sort(),'only what an open answer showed; Isaiah is matched aloud and written on the page');assert.equal(w.state.completedMoveIds.length,L.instructionalMoves.filter(m=>m.type==='teach').length+S.ASKED.length);
 assert.ok(w.graded.every(([id])=>L.instructionalMoves.find(m=>m.id===id).type==='free_response'),'only open answers go to the checker');
 // Picks up exactly where the page left off, and a weak answer gets one more try before going on without credit.
 const v=make({currentMoveId:'shema-try'});r=await v.step('here',0);assert.equal(r.kind,'question');assert.equal(r.chapter,'The Shema');
 v.verdict='weak';v.say('Not sure.');let c=await v.check(r.stop);assert.equal(c.may_try_again,false,'asked once, then taught');
 assert.ok((await v.step('next',r.stop)).chapter_done);assert.ok(!v.state.completedMoveIds.includes('shema-try'));assert.equal(v.state.experience.drafts['shema-try'].responseText,'Not sure.');
 // Help first is not credit; a checker that is down never invents a grade; nothing said is not an answer.
 const h=make({currentMoveId:'shema-try'});h.say('One in number.');c=await h.check(5,[],true);assert.equal(c.verdict,'partial');assert.ok(c.had_help);assert.ok(!h.state.completedMoveIds.includes('shema-try'));
 const d=make({currentMoveId:'shema-try'});d.verdict='down';d.say('One in number.');c=await d.check(5);assert.equal(c.verdict,'unscored');assert.ok(!d.state.completedMoveIds.includes('shema-try'));
 const q=make({currentMoveId:'shema-try'});assert.equal((await q.check(5)).nothing_heard,true);assert.equal(q.graded.length,0);
 // From memory: word for word, and he is not handed the verse beforehand.
 const m=make({currentMoveId:'shema-recite'});r=await m.step('here',0);assert.equal(r.kind,'say_from_memory');assert.ok(!JSON.stringify(r).includes('Hear, O'));
 m.say('Hear O Israel the Lord our God is one God');c=await m.check(4);assert.notEqual(c.verdict,'strong');m.say('um, here oh Israel, the Lord our God is one Lord');c=await m.check(4);assert.equal(c.verdict,'strong');
 // Only listening: asked once, then taught to the end. Nothing is marked done but the teaching.
 const z=make();r=await z.step('here',0);let asked=0;for(let n=0;n<60&&!r.lesson_done;n++){if(r.chapter_done){z.g.goOn();const first=r.stop;r=await z.step('next',r.stop);assert.equal(r.stop,first,'the new chapter from its start');continue;}if(r.kind!=='teach')asked++;r=await z.step('next',r.stop);}
 assert.equal(asked,1);assert.ok(r.lesson_done);assert.ok(z.state.completedMoveIds.every(id=>L.instructionalMoves.find(x=>x.id===id).type==='teach'));assert.ok(z.state.experience.skippedMoveIds.length>10);
 // His own lesson, Dec 24 2026: listening most of the way the count crept to 26%, then leapt to 100%.
 {const y=make();let p=0,top=0;r=await y.step('here',0);while(!r.lesson_done){if(r.chapter_done){assert.equal(S.restingAfter(y.state),S.CHAPTERS.indexOf(r.chapter_done));y.g.goOn();}r=await y.step('next',r.stop);const n=getStandardProgress(L,y.state);assert.ok(n>=p,'never backward');if(!r.lesson_done)top=n;p=n;}assert.ok(top>=80,'near the end it says so: '+top);assert.equal(p,100);}
 // Handed the next question, he may not answer it himself and close.
 {const w2={state:{...createLearningState(L,'direct'),currentMoveId:'devotion-try'}};let put=false;const g=S.createLessonGuide({getState:()=>w2.state,setState:x=>{w2.state=x;},asked:()=>put});const next=async n=>JSON.parse(await g.run('lesson_step',{move:'next',from:n}));
  r=JSON.parse(await g.run('lesson_step',{move:'here',from:0}));assert.equal(r.stop,17,'a question only on the page is passed by');
  r=await next(17);assert.ok(r.not_asked_yet&&r.stop===17);w2.state={...w2.state,currentMoveId:'shema-recite'};g.heard();
  r=await next(4);assert.ok(r.not_asked_yet);r=await next(4);assert.equal(r.stop,5,'they had just spoken and he was told to skip');
  r=await next(5);assert.ok(r.not_asked_yet);r=await next(5);assert.ok(r.not_asked_yet,'nobody has spoken: it still has to be asked');put=true;assert.ok((await next(5)).chapter_done);}
 // What to study: from their answers, with the reason, and a verse to keep.
 {const {KEEP,chapterStudy}=await import('../src/core/classroom/chapterStudy.js');assert.equal(KEEP.length,L.lessonChapters.length);
  const x=make({currentMoveId:'shema-recite'});r=await x.step('here',0);x.say('I cannot. I am here O Israel the Lord our God is one Lord');c=await x.check(r.stop,[],true);assert.ok(c.had_help);r=await x.step('next',r.stop);
  x.verdict='partial';x.say('It means listen.');await x.check(r.stop);r=await x.step('next',r.stop);
  assert.equal(r.chapter_done,'The Shema');assert.deepEqual(r.study.had_with_your_help,['Remember the confession'],'coached is flagged, not credited');assert.deepEqual(r.study.go_over_again.map(q=>[q.question,q.why]),[['Explain the Shema','Note.']]);assert.equal(r.study.verse_to_keep.they_already_know_it,false);
  assert.deepEqual(chapterStudy(x.state,1).open.map(q=>q.id),['shema-guide','context-challenge','shema-defend'],'the page has more to think about');
  {const e=make({currentMoveId:'isaiah-guide'});r=await e.step('here',0);const i=S.STOPS[r.stop-1].move.interaction;e.say('mixed up');await e.check(r.stop,i.items.map((q,n)=>({item:q.id,option:n?q.answer:i.options.find(o=>o.id!==q.answer).id})));assert.equal(chapterStudy(e.state,2).again[0].why,i.items[0].explanation.replace(/\s+/g,' ').trim(),'why, not just that');}
  const none=chapterStudy(z.state,2);assert.equal(none.again.length+none.good.length,0);assert.ok(none.open.length>3);assert.equal(none.keep.known,false);assert.equal(chapterStudy(z.state,3,{knows:v=>v==='Mark 12:29'}).keep.known,true);
  for(let n=1;n<=5;n++)assert.ok(chapterStudy(w.state,n).keep.kjv&&!chapterStudy(w.state,n).again.length);assert.match(LESSON_MIND,/verse_to_keep/);assert.match(LESSON_MIND,/helped true/);}
 // Tied to Practice both ways.
 {const K=await import('../src/core/practice/lessonLink.js');const {KEEP,keptText}=await import('../src/core/classroom/chapterStudy.js');const {default:P}=await import('../server/data/studyPassages.mjs');
  const clean=t=>t.replace(/[^A-Za-z ]/g,'').replace(/\s+/g,' ').trim();for(const ref of KEEP){const m=/^(.+ \d+):(\d+)$/.exec(ref),whole=P[m[1]]?.[m[2]-1];if(whole)assert.ok(clean(whole).endsWith(clean(keptText(ref))),ref);}assert.equal(clean(P['Isaiah 44'][5]),clean(keptText('Isaiah 44:6')));
  assert.deepEqual(K.lessonVerses(make().state),[]);assert.deepEqual(K.lessonVerses(w.state),[...KEEP].reverse());assert.deepEqual(K.lessonVerses(make({currentMoveId:'isaiah-show'}).state),['Deuteronomy 6:4']);
  const box={v:{},getItem(k){return this.v[k]??null;},setItem(k,x){this.v[k]=x;}},mv=id=>L.instructionalMoves.find(x=>x.id===id);
  assert.equal(K.knownVerses(box)('Deuteronomy 6:4'),false);assert.equal(K.creditRecitation(box,mv('shema-recite'),{verdict:'strong'},{helped:true}),false);assert.equal(K.creditRecitation(box,mv('shema-recite'),{verdict:'weak'}),false);
  assert.equal(K.creditRecitation(box,mv('isaiah-recite'),{verdict:'strong'}),false,'half a verse is not the verse');assert.equal(K.creditRecitation(box,mv('shema-recite'),{verdict:'strong'}),true);assert.equal(K.knownVerses(box)('Deuteronomy 6:4'),true);}
 // The line on Lessons and Home, and last time's study kept while they start over.
 {const K=await import('../src/core/practice/lessonLink.js');const {restartTeaching}=await import('../src/core/classroom/teacherLedEngine.js');const none={getItem:()=>null};
  assert.equal(K.studyLine(make().state,none),'');const x=make({currentMoveId:'shema-try'});r=await x.step('here',0);x.verdict='partial';x.say('Listen.');await x.check(r.stop);await x.step('next',r.stop);
  assert.equal(K.studyLine(x.state,none),'Learn Deuteronomy 6:4. Go over “Explain the Shema”');const again=restartTeaching(L,x.state);assert.equal(K.chaptersDone(again),0);assert.equal(K.studyLine(again,none),K.studyLine(x.state,none));assert.deepEqual(K.lessonVerses(again),['Deuteronomy 6:4']);}
 // Practice from the lesson's mistakes, and answering one again.
 {const K=await import('../src/core/practice/lessonLink.js');const {answerAgain}=await import('../src/core/classroom/teacherLedEngine.js');const none={getItem:()=>null};
  const x=make({currentMoveId:'shema-try'});r=await x.step('here',0);x.verdict='partial';x.say('Listen.');await x.check(r.stop);await x.step('next',r.stop);
  assert.deepEqual(K.lessonRecall(x.state,none),[{reference:'Deuteronomy 6:4',why:'Chapter 1: The Shema'}]);assert.equal(K.missedQuestions(x.state),1);
  const y=make({currentMoveId:'devotion-live'});r=await y.step('here',0);y.verdict='partial';y.say('Hm.');await y.check(r.stop);await y.step('next',r.stop);assert.ok(K.lessonRecall(y.state,none).some(v=>v.reference==='James 2:19'||v.reference==='Ephesians 4:5-6'),'the verse behind the miss');
  const m=L.instructionalMoves.find(q=>q.id==='shema-try'),before=x.state.currentMoveId,done=answerAgain(x.state,L,m,{verdict:'strong',source:'openai',teacherMessage:'Yes.',evidenceObserved:m.evidenceIds||[],misconceptionIds:[]},{responseText:'One LORD.'});
  assert.equal(done.currentMoveId,before,'their place does not move');assert.ok(done.completedMoveIds.includes('shema-try'));assert.equal(K.missedQuestions(done),0);assert.equal(S.restingAfter(done),1,'still between chapters');}
 // Going back repeats without undoing anything.
 const k=make();await k.step('next',1);r=await k.step('back',2);assert.ok(r.again&&r.stop===2&&/four places/.test(r.teach[0]));assert.equal((await k.step('here',0)).stop,2);
 // The call.
 const conf=sessionConfig(ENV,{mode:'lesson',coached:'COACHED'});assert.equal(conf.audio.output.voice,'cedar');assert.ok(conf.instructions.startsWith(VOICE_INSTRUCTIONS)&&conf.instructions.endsWith(LESSON_VOICE));
 assert.ok(conf.delegation.responses.instructions.includes('COACHED')&&conf.delegation.responses.instructions.endsWith(LESSON_MIND));assert.deepEqual(conf.delegation.responses.tools.map(t=>t.name),['lesson_step','check_answer','read_standards','go_to']);
 // Lesson one only: no other standard, no other passage, and the rest of the course by name.
 {const mind=conf.delegation.responses.instructions,ids=[...new Set(mind.match(/\b(?:OG|NB|PS)\.\d+\.\d+\.\d+/g))];assert.deepEqual(ids.sort(),['OG.1.1.18','OG.1.2.18','OG.1.3.18','OG.1.4.18','OG.1.5.18']);
  const {LESSON_VERSES}=await import('../server/lessonAloud.mjs');for(const ref of ['Acts 19','Acts 10:4','John 14','Isaiah 9:6','Romans 6'])assert.ok(!mind.includes(ref),ref);assert.ok(LESSON_VERSES.some(x=>/^Isaiah 44:6: "Thus saith the LORD the King of Israel/.test(x))&&LESSON_VERSES.every(x=>!x.endsWith(': ""')));
  assert.match(mind,/Pentecost And The Opening/);assert.ok(sessionConfig(ENV).delegation.responses.instructions.includes('OG.9.3.18'),'a call still has them all');}assert.ok(!/[\u201c]/.test(LESSON_MIND+LESSON_VOICE),'no lines to say');
 const call=async(action,body,o={})=>{let out;const res={setHeader(){},writeHead(s){this.statusCode=s;},end(b){out=JSON.parse(b);}};await handleLiveTalk({method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x'},body},res,{...calls,env:ENV,store:{},isOwnerReq:()=>true,lessonReserve:async()=>{},service:async(_a,_b,_c,f)=>f(),coaching:{list:async()=>[]},fetcher:async()=>({ok:true,status:200,json:async()=>({session:{id:'s'},transport:{sdp:'v=0'}})}),...o});return {s:res.statusCode,out};};
 assert.equal((await call('talk-session',{sdp:SDP,mode:'lesson'})).out.maxMinutes,LESSON_MINUTES);
 for(const [ids,mode,n] of [[['OG.1.1.18','OG.9.3.18'],'lesson',1],[['OG.9.3.18'],'lesson',0],[['OG.1.1.18','OG.9.3.18'],'talk',2]])assert.equal(JSON.parse((await call('talk-tool',{name:'read_standards',arguments:JSON.stringify({ids}),mode})).out.output).standards.length,n);
 assert.equal((await call('talk-tool',{name:'read_passage',arguments:'{"reference":"Acts 19"}',mode:'lesson'})).s,400);
 let sent;const grade=b=>gradeSpoken(b,{grade:async p=>{sent=p;return {verdict:'strong'};}});
 let x=await call('talk-grade',{moveId:'shema-try',text:' One. ',state:{completedMoveIds:['learn',5]}},{grade});assert.equal(x.s,200);assert.equal(sent.standardId,L.standardId);assert.equal(sent.learnerResponse.text,'One.');assert.deepEqual(sent.learnerState.completedMoveIds,['learn']);
 for(const bad of [{moveId:'nope',text:'x'},{moveId:'shema-guide',text:'x'},{moveId:'shema-try',text:' '}])assert.equal((await call('talk-grade',bad,{grade})).s,400);
 assert.equal((await call('talk-grade',{moveId:'shema-try',text:'x'},{grade,isOwnerReq:()=>false})).s,403);
 console.log('ok - lesson one out loud is the written lesson: same steps, checker, credit and place');
}
// A lesson never spends his talking allowance, from the first minute to the last.
{
 const {createLiveBudget,LESSON_BUDGET}=await import('../server/liveTalkHandler.mjs');const spent=[];
 const go=async(action,mode)=>{const res={setHeader(){},writeHead(){},end(){}};await handleLiveTalk({method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x'},body:{sdp:SDP,mode}},res,{...calls,env:ENV,store:{},isOwnerReq:()=>true,reserve:async()=>{spent.push('talk');},lessonReserve:async()=>{spent.push('lesson');},service:async(_a,_b,_c,w)=>w(),coaching:{list:async()=>[]},fetcher:async()=>({ok:true,status:200,json:async()=>({transport:{sdp:'v=0'}})})});};
 for(const a of ['talk-session','talk-extend'])for(const m of ['lesson','talk','practice'])await go(a,m);
 assert.deepEqual(spent,['lesson','talk','talk','lesson','talk','talk']);
 let keys;await createLiveBudget({env:{},own:LESSON_BUDGET,evalFn:async(_s,k,a)=>{keys=[k,a];return 0;}})({costMicros:1});assert.ok(keys[0].every(k=>k.startsWith('{jeremiah-lesson-v1}')));assert.equal(keys[1][0],5_000_000);
 console.log('ok - spoken lessons have their own cap');
}

// What was said is kept: words only, on the device, newest first, and never at the cost of the call.
{
 const T=await import('../src/core/classroom/lessonTalks.js');const box={v:{},getItem(k){return this.v[k]??null;},setItem(k,x){if(x.length>this.room)throw new Error('full');this.v[k]=x;},room:1e6};
 const lines=[{who:'jeremiah',text:'Hi!'},{who:'jeremiah',text:'Hear, O Israel.'},{who:'you',text:'One God.'},{who:'jeremiah',text:'Yes.'}],marks=[{at:1,title:'The Shema: Explain',question:true},{at:3,found:{verdict:'strong',note:'Saw it.'}}];
 const t=T.buildTalk({id:'a',began:0,now:120000,lines,marks});assert.equal(t.minutes,2);assert.deepEqual(t.parts.map(p=>[p.title,p.lines.length]),[['Hello',1],['The Shema: Explain',3]]);
 const text=T.talkText(t);assert.match(text,/== The Shema: Explain \(lesson question\)\nJEREMIAH: Hear, O Israel\.\nME: One God\.\nJEREMIAH: Yes\.\n\[Checker: counted\. Saw it\.\]/);
 {const {tidyLines}=await import('../src/features/ask-jeremiah/conversation.js');const real=T.buildTalk({id:'b',began:0,now:1,lines:lines.map((l,i)=>({...l,began:i*5000,ended:i*5000+900})),marks,tidy:tidyLines});assert.deepEqual(real.parts[1].lines.map(l=>l.who),['jeremiah','you','jeremiah'],'their words are never put in his mouth');}
 {const {versesSaid}=await import('../src/core/classroom/versesSaid.js');const his='James puts it plainly: "Thou believest that there is one God; thou doest well: the devils also believe, and tremble." Now think back: “The LORD our God is one LORD” comes right before.';
  assert.deepEqual(versesSaid(his,['James 2:19']),[{ref:'James 2:19',all:true},{ref:'Deuteronomy 6:4',all:false}]);assert.deepEqual(versesSaid('We love God with everything, because the Lord is one.'),[]);
  assert.deepEqual(versesSaid('And Jesus answered him, The first of all the commandments is, Hear, O Israel; The Lord our God is one Lord:',['Mark 12:29']).map(v=>v.ref),['Mark 12:29']);
  const x=T.buildTalk({id:'v',began:0,now:1,lines:[{who:'jeremiah',text:his},{who:'you',text:'And thou shalt love the LORD thy God with all thine heart'}],marks:[{at:0,title:'Love',shown:'James 2:19',verses:['James 2:19']}]});
  assert.match(T.talkText(x),/\[On screen: James 2:19\. Read aloud: James 2:19, Deuteronomy 6:4 \(part\)\.\]/);assert.equal(T.versesLine({shown:'John 1:1'}),'On screen: John 1:1. Read aloud: none.');}
 {const x=T.buildTalk({id:'c',began:0,now:1,lines:[{who:'you',text:'One.'},{who:'jeremiah',text:'Next.'}],marks:[{at:0,title:'A'},{at:1,found:{verdict:'partial',note:'n',coached:true}},{at:1,title:'B'}]});assert.equal(x.parts[0].checks.length,1,'under its own question');assert.ok(!x.parts[1].checks);assert.match(T.talkText(x),/\[Coached: he helped them with this one\. Checker: partly there\. n\]/);}
 T.keepTalk(box,t);T.keepTalk(box,{...t,minutes:3});assert.equal(T.readTalks(box).length,1);assert.equal(T.readTalks(box)[0].minutes,3);T.keepTalk(box,{id:'e',parts:[]});assert.equal(T.readTalks(box).length,1,'an empty call is not kept');
 for(let i=0;i<20;i++)T.keepTalk(box,{...t,id:'n'+i});assert.equal(T.readTalks(box).length,T.MOST_TALKS);assert.equal(T.readTalks(box)[0].id,'n19');
 box.room=JSON.stringify([t]).length*2.5;T.keepTalk(box,{...t,id:'z'});assert.equal(T.readTalks(box)[0].id,'z');assert.ok(T.readTalks(box).length<4);T.dropTalk(box,'z');assert.ok(!T.readTalks(box).some(x=>x.id==='z'));
 console.log('ok - what was said in a spoken lesson is kept on the device');
}
