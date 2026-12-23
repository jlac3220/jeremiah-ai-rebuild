// Real-time Live Jeremiah (server/liveTalkHandler.mjs): offline checks.
// No network: the provider is a mock fetcher; nothing paid runs.
import assert from 'node:assert/strict';
import {handleLiveTalk,sessionConfig,readStandards,checkSpoken,brainInstructions,VOICE_INSTRUCTIONS,MIND_TOOLS,GO_TO_TOOL,TALK_DEFAULTS,talkCorpus} from '../server/liveTalkHandler.mjs';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';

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

test('session config: GPT-Live voice, Ash, Responses brain with the standards library and one read tool',()=>{
 const c=sessionConfig(ENV);
 assert.equal(c.model,'gpt-live-1.1');assert.equal(c.audio.output.voice,'ash');
 assert.equal(c.delegation.type,'responses');assert.equal(c.delegation.responses.model,'gpt-6-luna');
 assert.deepEqual(c.delegation.responses.tools,[...MIND_TOOLS,GO_TO_TOOL],'read standards and passages, and move around the app by voice');
 assert.match(c.delegation.responses.instructions,/OG\.9\.3\.18 \| The Holy Spirit/);
 assert.match(c.delegation.responses.instructions,/Matt\. 3:16/);
 assert.ok(c.delegation.acknowledgement_delay_ms===800,'within the provider limit');
 assert.match(VOICE_INSTRUCTIONS,/Never say "let me think"/);
 // Dec 12 iPhone run: evolution vs creation got a filler, then silence.
 assert.match(VOICE_INSTRUCTIONS,/NEVER GO SILENT/);
 // Dec 12 iPhone run: a rambling greeting that invented a day for Jeremiah.
 assert.match(VOICE_INSTRUCTIONS,/Never describe your own day/);
 assert.match(VOICE_INSTRUCTIONS,/NO RAMBLING/);
 // Dec 12 iPhone run: the voice answered a Trinity comparison itself, as an outsider.
 assert.match(VOICE_INSTRUCTIONS,/Never answer any of these from your own knowledge/);
 assert.match(VOICE_INSTRUCTIONS,/never as one view among others/);
 assert.match(c.delegation.responses.instructions,/convinced Apostolic teacher/);
 assert.doesNotMatch(c.delegation.responses.instructions,/NOT_COVERED/);
 assert.match(VOICE_INSTRUCTIONS,/friend/);assert.match(VOICE_INSTRUCTIONS,/coach/);assert.match(VOICE_INSTRUCTIONS,/filler/);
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
// Owner's call, Dec 22 2026: "Why is baptism necessary for salvation" got "not a
// meaningless ceremony or something that earns salvation" before any yes.
{
 const {mindInstructions}=await import('../server/jeremiahMind.mjs');
 const {readStandards,checkSpoken}=await import('../server/liveTalkHandler.mjs');
 const brain=mindInstructions('ask',{library:[]});
 assert.match(brain,/yes or no first when it is one/);assert.match(brain,/Never say again what you already said/);
 // The standards it is sent to exist and say so, and the example's Scripture is exact.
 const read=JSON.parse(readStandards({ids:['NB.5.5.18','NB.5.3.18','NB.9.2.18','NB.9.3.18']})).standards;
 assert.equal(read.length,4);assert.match(JSON.stringify(read[0]),/necessary part of new-birth doctrine/);
 // A rounded answer: the passages the example leans on are all in those standards, word for word.
 assert.match(brain,/A BIBLE STUDY FOR TWO/);assert.match(brain,/DRAW THEM IN/);assert.match(brain,/start with the first one, where it began/);assert.match(brain,/That is their place to come in and choose/);assert.match(brain,/START WITH THEM/);assert.match(brain,/it is not your opening move/);
 const refs=read[0].scripture.map(v=>v.reference).join(' ');
 for(const r of ['John 3:5','Acts 2:38','Acts 22:16','Rom. 6:3','I Pet. 3:21','Mark 16:16'])assert.ok(refs.includes(r),r);
 assert.equal(checkSpoken('Paul was told in Acts 22:16, "Arise, and be baptized, and wash away thy sins."').ok,true);
  // Owner's call, Dec 23 2026: "you sound a little bit robotic instead of friendly".
 assert.match(brain,/a warm friend who loves this Book/);assert.match(brain,/Never quiz them on a verse/);
 const voice=(await import('../server/liveTalkHandler.mjs')).VOICE_INSTRUCTIONS;
 assert.match(voice,/SOUND LIKE A FRIEND/);for(const x of [voice,brain]){assert.match(x,/PEOPLE DO NOT TALK LIKE THAT/);assert.doesNotMatch(x,/or "Yeah, I hear you/);}assert.match(voice,/WHEN THEY TELL YOU HOW YOU SOUND/);assert.match(voice,/THEIR SCREEN/);
 assert.doesNotMatch(voice,/words that react to what they said, like "(Good one|Fair question)/);
 // Owner's call, Dec 23 2026: "am I saved?" answered like a policy (5/10).
 assert.match(brain,/WHEN IT IS ABOUT THEIR OWN SOUL/);assert.match(brain,/never pronounce them saved or lost/);assert.match(brain,/never use it to avoid telling them what the Bible says/);assert.match(voice,/WHEN IT IS ABOUT THEM/);
 const hg=JSON.parse(readStandards({ids:['NB.6.2.18','NB.8.3.18','NB.12.3.18']})).standards;assert.equal(hg.length,3);
 const all=JSON.stringify(hg);assert.match(all,/The goal is not the sign/);assert.match(all,/still needed prayer to receive the Holy Ghost/);
 for(const q of ['unto you, and to your children, and to all that are afar off','For they heard them speak with tongues, and magnify God.'])assert.equal(checkSpoken(`"${q}"`).ok,true,q);
 // Owner, Dec 23 2026: "it's like his default is Acts 2:38". No verse may shout over the rest.
 {
  const {brainInstructions,talkCorpus}=await import('../server/liveTalkHandler.mjs');const {corpusLibrary}=await import('../prototypes/jeremiah-live/safety/conversation.mjs');
  const lib=corpusLibrary(talkCorpus(),'adult'),mind=brainInstructions(lib),list=mind.slice(mind.indexOf('LIBRARY (id'));
  assert.ok((list.match(/Acts 2:38/g)||[]).length<=3,'was 43');for(const e of lib)assert.ok(list.includes(e.id+' | '+e.title),e.id);
  const refs=JSON.parse(readStandards({ids:['NB.5.1.18','NB.5.3.18','NB.5.5.18']})).standards.flatMap(x=>x.scripture.map(v=>v.reference));
  assert.equal(new Set(refs).size,refs.length,'each passage once');assert.ok(refs.includes('Mark 16:16')&&refs.includes('Acts 2:38'));
 }
 // The passages themselves (owner, Dec 23 2026: "he didn't even explain any of them").
 {
  const {readPassage,sessionConfig:cfg}=await import('../server/liveTalkHandler.mjs');const say=x=>JSON.parse(readPassage({reference:x}));
  // Owner, Dec 23 2026: "just not sure why he jumped to Acts 2."
  assert.match(brain,/STAY WITH THE QUESTION AND DO NOT DODGE IT/);const about=brain.split('\n').find(l=>l.startsWith('DOES WHAT I BELIEVE ABOUT GOD MATTER'));assert.doesNotMatch(about,/Acts 2/);
  // The owner's doctrine, in Jesus' own words, exact and opened in its setting.
  const john8=say('John 8:21-30').verses.map(v=>v.kjv).join(' ');
  for(const words of ['if ye believe not that I am he, ye shall die in your sins','Who art thou?']){assert.ok(about.includes(words)&&john8.includes(words),words);assert.equal(checkSpoken(`"${words}"`).ok,true,words);}
  assert.match(john8,/spake to them of the Father/);assert.match(john8,/many believed on him/);assert.match(about,/never as a threat/);assert.match(about,/Do not tell them it makes no difference/);
  const mark=say('Mark 12:28-34').verses.map(v=>v.kjv).join(' ');
  assert.match(mark,/not far from the kingdom of God/);assert.match(say('John 17:3').verses[0].kjv,/the only true God/);
  assert.equal(JSON.parse(readStandards({ids:['OG.1.5.18','OG.10.1.18']})).standards.length,2);
  // Every quotation in the example is word for word, and the details are in the text.
  const ex=brain.split('\n').find(l=>l.startsWith('EXAMPLE.'));for(const m of ex.matchAll(/"((?:they were all|For they heard|as on us)[^"]*)"/g))assert.equal(checkSpoken('"'+m[1]+'"').ok,true,m[1]);
  assert.match(say('Acts 11:15').verses[0]?.kjv||'',/as on us at the beginning/);assert.match(say('Acts 1:4').verses[0]?.kjv||'',/wait for the promise of the Father/);
  for(const [where,words] of [['Acts 2:1-4','all filled with the Holy Ghost, and began to speak with other tongues'],['Acts 10:44–48','For they heard them speak with tongues, and magnify God.'],['Acts 19:1-7','they spake with tongues, and prophesied']]){
   const x=say(where);assert.ok(x.verses.map(v=>v.kjv).join(' ').includes(words),where);assert.equal(checkSpoken(`He read "${words}"`).ok,true,where);}
  assert.equal(say('Acts 10').verses.length,40);assert.match(say('Acts 10').more,/verse 48/);assert.equal(say('John 11:35').passage??null,say('John 11:35').verses.length?'John 11:35':null);
  for(const bad of ['Hezekiah 3','Acts 99','','Obadiah 1:3']){const x=say(bad);assert.ok(x.verses.length===0||bad==='Obadiah 1:3',bad);}
  assert.equal(checkSpoken('"Then Peter danced before them all with joy."').ok,false,'invented words are still caught');
  assert.deepEqual(cfg(ENV).delegation.responses.tools.map(x=>x.name),['read_standards','read_passage','go_to']);
  const {studyPassages}=await import('./build-study-passages.mjs');const file=(await import('../server/data/studyPassages.mjs')).default;
  assert.deepEqual(studyPassages(),{...file},'run node scripts/build-study-passages.mjs');
 }
 console.log('Plain answers: checked.');
}
