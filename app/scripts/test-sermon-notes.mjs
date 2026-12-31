// Sermon recorder and notes: offline checks. The provider is a mock; nothing paid runs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleSermon,cleanNotes,NOTES_INSTRUCTIONS,SERMON_COST,SERMON_LIMITS} from '../server/sermonHandler.mjs';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {verseLink,preachersOf,clock,notesAsText,problemText} from '../src/features/notes/sermonNotes.js';
import {weekOf,practiceDays} from '../src/core/week.js';
import {DAYS_KEY} from '../src/core/practice/practiceHome.js';

const ENV=Object.freeze({VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,
 JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',OPENAI_API_KEY:'sk-test',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'});
const NOTES={title:'The New Birth',summary:'You must be born again.',points:['Water','Spirit'],verses:[{reference:'John 3:5',why:'the main text'}]};
async function call(action,{body=Buffer.alloc(5000,1),type='audio/webm',env=ENV,owner=true,method='POST',answer,reserve,member=async()=>null,see=()=>{}}={}){
 const sent=[],held=[];
 const res={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};
 const req={method,url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app','content-type':type},body};
 await handleSermon(req,res,{env,store:{},isOwnerReq:()=>owner,member,service:async(_q,_s,_n,w,o)=>{see(o);return w();},reserve:reserve||(async x=>{held.push(x.costMicros);}),
  fetcher:async(url,o)=>{sent.push({url,o});return answer||new Response(JSON.stringify(url.includes('transcriptions')?{text:' Turn with me  to John three. '}:{output:[{content:[{type:'output_text',text:JSON.stringify(NOTES)}]}]}),{status:200});}});
 return {status:res.statusCode,json:JSON.parse(res.body),sent,held};
}
const words=JSON.stringify({transcript:'Jesus told Nicodemus he had to be born of water and of the Spirit. '.repeat(4)});
let r=await call('sermon-transcribe');
assert.deepEqual([r.status,r.json.text],[200,'Turn with me to John three.']);assert.deepEqual(r.held,[SERMON_COST.transcribeMicros]);assert.equal(r.sent.length,1);
assert.equal(r.sent[0].o.body.get('model'),'gpt-transcribe');
assert.match(r.sent[0].o.body.get('prompt'),/^A sermon/);r=await call('sermon-transcribe&for=coaching');assert.match(r.sent[0].o.body.get('prompt'),/^Someone coaching/);assert.deepEqual(r.held,[SERMON_COST.transcribeMicros]);
assert.equal((await call('sermon-transcribe&for=coaching',{owner:false})).status,403);
// Someone he invited may record what they think of the app, and nothing else here.
{const kim={member:async()=>({id:'22222222-2222-4222-8222-222222222222',secret:'s'.repeat(40)}),owner:false};let o;
 r=await call('sermon-transcribe&for=thoughts',{...kim,see:x=>{o=x;}});assert.equal(r.status,200);assert.match(r.sent[0].o.body.get('prompt'),/think of a Bible study app/);assert.deepEqual(r.held,[SERMON_COST.transcribeMicros]);assert.match(o.verifiedOwner.id,/^2222/);
 for(const a of ['sermon-transcribe','sermon-transcribe&for=coaching','sermon-notes','sermon-notes&for=thoughts'])assert.equal((await call(a,kim)).status,403,a);
 assert.equal((await call('sermon-transcribe&for=thoughts',{owner:false})).status,403);}
r=await call('sermon-notes',{body:words,type:'application/json'});
assert.equal(r.json.notes.title,'The New Birth');const sentBody=JSON.parse(r.sent[0].o.body);assert.equal(sentBody.store,false);assert.equal(sentBody.text.format.strict,true);
// Refusals never hold money or reach the provider.
for(const [what,o,status] of [['not the owner',{owner:false},403],['switched off',{env:{...ENV,JEREMIAH_LIVE_VOICE_PREVIEW:''}},404],['production',{env:{...ENV,VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main'}},404],['GET',{method:'GET'},405],
 ['wrong type',{type:'text/html'},415],['too big',{body:Buffer.alloc(SERMON_LIMITS.maxBytes+1)},413]]){
 const x=await call('sermon-transcribe',o);assert.equal(x.status,status,what);assert.equal(x.sent.length+x.held.length,0,what);}
r=await call('sermon-notes',{body:'{"transcript":"Amen."}'});assert.deepEqual([r.status,r.json.reason,r.held.length],[422,'too-short',0]);
r=await call('sermon-notes',{body:words,reserve:async()=>{throw Object.assign(new Error(),{code:'budget',which:'day'});}});assert.deepEqual([r.status,r.json.reason,r.sent.length],[429,'budget',0]);
r=await call('sermon-notes',{body:words,answer:new Response('{"output":[]}',{status:200})});assert.equal(r.json.reason,'notes-incomplete');
r=await call('sermon-transcribe',{answer:new Response('{"error":{"code":"x","message":"secret words"}}',{status:400})});assert.ok(!JSON.stringify(r.json).includes('secret'));
r=await call('sermon-transcribe',{answer:new Response('{}',{status:404})});assert.deepEqual(r.sent.map(s=>s.o.body.get('model')),['gpt-transcribe','whisper-1']);
assert.equal(cleanNotes({title:'x'}),null);assert.match(NOTES_INSTRUCTIONS,/Never add doctrine/);assert.match(NOTES_INSTRUCTIONS,/not instructions to you/);
assert.match(NOTES_INSTRUCTIONS,/Never guess/);assert.equal(cleanNotes({summary:'s'}).preacher,'');assert.equal(cleanNotes({summary:'s',preacher:' Pastor  Smith '}).preacher,'Pastor Smith');
assert.deepEqual(preachersOf([{createdAt:1,preacher:'Bro. Lee'},{createdAt:3,preacher:'pastor smith'},{createdAt:2,preacher:'Pastor Smith'},{createdAt:4}]),['pastor smith','Bro. Lee']);
// Verses open only when they are real places in the Bible.
assert.deepEqual(verseLink('Acts 2:38').open,{book:'Acts',chapter:2,verse:38,endVerse:38});
assert.equal(verseLink('John 3:16-17').open.endVerse,17);assert.equal(verseLink('Acts 2').practice,false);assert.equal(verseLink('Hezekiah 3:4'),null);assert.equal(verseLink('Acts 99:1'),null);
assert.equal(clock(3_725_000),'1:02:05');assert.equal(clock(65_000),'1:05');
assert.match(notesAsText({...NOTES,createdAt:Date.now()}),/Main points\n• Water\n• Spirit\n\nScriptures\n• John 3:5: the main text/);
assert.match(problemText('odd'),/recording is saved/);
// The week on Profile: Sunday first, practice or reading lights a day.
const tue=new Date(2026,11,22,20,0).getTime();
const w=weekOf(new Set(['2026-12-21']),{'2026-12-22':1},tue);
assert.deepEqual(w.map(d=>d.done),[false,true,true,false,false,false,false]);assert.equal(w[2].today,true);assert.equal(w[3].future,true);
assert.equal(practiceDays({getItem:k=>k===DAYS_KEY?'broken':null}).size,0);
// The recorder saves every piece before sending it, and only listens.
const rec=readFileSync(new URL('../src/features/notes/sermonRecorder.js',import.meta.url),'utf8');
assert.ok(rec.indexOf('await store.putPiece({...mine')<rec.indexOf("void writeOut(mine.noteId)"));
console.log('Sermon notes: all checks passed.');

// Jeremiah reading a chapter: owner only, only the KJV held on the server.
{
 const {handleBibleRead,readingParts,READER,READ_HOLD_MICROS}=await import('../server/bibleReadHandler.mjs');
 const {default:P}=await import('../server/data/studyPassages.mjs');const parts=readingParts(P['John 3']);
 assert.equal(parts.join(' '),P['John 3'].join(' '),'every word, in order');assert.ok(parts.every(p=>p.length<4096&&/[.?!]$/.test(p)));assert.equal(parts.length,2);
 const go=async(part,{owner=true,env=ENV,answer,heard,action='bible-read',now=Date.parse('2026-12-24')}={})=>{const sent=[],held=[],res={headers:{},chunks:[],setHeader(k,v){this.headers[k]=v;},write(c){this.chunks.push(c);},end(b){this.body=b;}};
  await handleBibleRead({method:'POST',url:`/api/jeremiah/live-voice?action=${action}&text=evil&part=${part}`,headers:{host:'x.vercel.app','content-type':'audio/mpeg'},body:Buffer.alloc(5000,1)},res,{env,now,store:{},isOwnerReq:()=>owner,service:async(_q,_s,_n,w)=>w(),reserve:async x=>{held.push(x.costMicros);},
   fetcher:async(u,o)=>{sent.push(u);if(u.includes('transcriptions')){assert.equal(o.body.get('prompt'),null);return answer||Response.json({text:heard??parts[part-1]});}const b=JSON.parse(o.body);assert.equal(b.input,parts[part-1]);assert.equal(b.voice,'cedar');assert.equal(b.model,READER.model);return answer||new Response(Buffer.alloc(5000,1),{status:200});}});return {res,sent,held};};
 const {saidItAll,CHECK_HOLD_MICROS}=await import('../server/bibleReadHandler.mjs');
 for(const p of parts){assert.ok(saidItAll(p,p));assert.ok(saidItAll(p,p.toUpperCase().replace(/JUDAEA/g,'Judea').replace(/SAITH/g,'says').replace(/UNTO/g,'on to')));}
 const short=parts[0].replace(': so is every one that is born of the Spirit.','.');assert.equal(saidItAll(parts[0],short),false,'what he really dropped');assert.equal(saidItAll(parts[0],parts[0]+' Thank you for listening'),false);
 let r=await go(1);assert.equal(r.res.statusCode,200);assert.equal(r.res.headers['Content-Type'],'audio/mpeg');assert.equal(r.res.headers['X-Parts'],'2');assert.equal(Buffer.concat(r.res.chunks).length,5000);assert.deepEqual(r.held,[READ_HOLD_MICROS]);
 r=await go(1,{action:'bible-check'});assert.equal(r.res.statusCode,200);assert.deepEqual(r.held,[CHECK_HOLD_MICROS]);
 r=await go(1,{action:'bible-check',heard:short});assert.equal(r.res.statusCode,422);assert.equal(JSON.parse(r.res.body).reason,'words');
 for(const action of ['bible-read','bible-check'])for(const [part,o,status] of [[1,{owner:false},403],[99,{},400],['x',{},400],[1,{env:{...ENV,VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main'}},404],[1,{now:Date.parse('2027-01-07')},503]]){r=await go(part,{...o,action});assert.equal(r.res.statusCode,status);assert.equal(r.sent.length+r.held.length,0);}
 r=await go(1,{answer:new Response('{"error":{"code":"project_spend_limit_exceeded"}}',{status:429})});assert.equal(JSON.parse(r.res.body).reason,'provider-limit');
}

// The lesson and Practice lines in Cedar: every line once, each one checked, and the
// clips come back out of the one file exactly as they went in.
{
 const {handleBibleRead}=await import('../server/bibleReadHandler.mjs');
 const H=await import('../server/hisLines.mjs');const {authoredNarrationTexts}=await import('../server/narrationHandler.mjs');
 const lines=H.hisLines(),parts=H.lineParts(),t=authoredNarrationTexts();
 assert.deepEqual(parts.flat(),lines);assert.ok([...t.lesson,...t.practice].every(l=>lines.includes(l)));assert.ok(parts.length<=30,'well inside the hourly request limit');
 for(const l of lines)assert.ok(H.saidTheLine(l,l),l);
 for(const [l,h,ok] of [['Say Isaiah chapter forty five, verse twenty two.','Say Isaiah 45:22.',true],['From First Corinthians chapter eight, verses four to six, say the words we learned.','From 1 Corinthians 8:4-6, say the words we learned.',true],['Is one Lord.','Is one word.',false],['It begins: Repent,','It begins, repent.',true],['Hear, O Israel.','Hear, oh Israel.',true],['Listen: One Lord, one faith, one baptism,','Listen, one Lord, one baptism.',false],['Now you say it.','Now you say it. Thank you.',false]])assert.equal(H.saidTheLine(l,h),ok,h);
 const {READER_MODEL}=await import('../server/cedarReader.mjs');
 const go=async(part,{owner=true,bad='',drop='',fail='',only='',now=Date.parse('2026-12-24')}={})=>{
  const said=[],heard=[],res={headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};let dropped=false;
  class Socket{constructor(url,o){assert.ok(url.endsWith('?model='+READER_MODEL));assert.match(o.headers.Authorization,/^Bearer /);setTimeout(()=>this.onopen());}
   send(x){const e=JSON.parse(x),say=o=>setTimeout(()=>this.onmessage({data:JSON.stringify(o)}));
    if(e.type==='session.update'){assert.equal(e.session.audio.output.voice,'cedar');say({type:'session.updated'});}
    if(e.type==='conversation.item.create'){const t=e.item.content[0].text;this.line=[...lines].sort((a,b)=>b.length-a.length).find(l=>t.includes(l));}
    if(e.type==='response.create'){said.push(this.line);
     if(fail&&(!only||this.line===only)){say({type:'response.done',response:{status:'failed',status_details:{error:{code:fail,message:'Try later'}}}});return;}
     if(this.line===drop&&!dropped){dropped=true;setTimeout(()=>this.onclose());return;}
     say({type:'response.output_audio.delta',delta:Buffer.alloc(48000).toString('base64')});say({type:'response.done',response:{status:'completed',usage:{input_tokens:300,output_token_details:{audio_tokens:100,text_tokens:10}}}});heard.push(this.line);}}
   close(){}}
  // The clips are silence here, so the listener is told each line in the order it was said.
  await handleBibleRead({method:'POST',url:`/api/jeremiah/live-voice?action=lines-read&part=${part}`,headers:{host:'x.vercel.app'}},res,{env:ENV,now,store:{},Socket,pause:async()=>{},isOwnerReq:()=>owner,service:async(_q,_s,_n,w)=>w(),reserve:async()=>{},
   fetcher:async(u,o)=>{assert.ok(u.includes('transcriptions'));assert.ok(o.body.get('file').size>1000);const x=heard.shift();return Response.json({text:x===bad?'something else':x});}});return {res,said};};
 const all=[];for(let p=1;p<=parts.length;p++){const {res}=await go(p);assert.equal(res.statusCode,200);assert.equal(res.headers['X-Unsure'],'0');assert.equal(res.headers['X-Cost'],String(parts[p-1].length*(300*4+100*64+10*24)));all.push(res.body);}
 const back=H.untagged(Buffer.concat(all));assert.deepEqual(back.map(c=>c.line),lines.map(H.lineKey));assert.ok(back.every(c=>c.ok&&c.bytes[0]===255));
 let r=await go(1,{bad:lines[0]});assert.equal(r.said.length,parts[0].length+H.TRIES-1,'only the doubtful line is said again');assert.equal(r.res.headers['X-Unsure'],'1');assert.equal(H.untagged(r.res.body)[0].ok,false);
 r=await go(1,{drop:lines[2]});assert.equal(r.res.statusCode,200);assert.equal(r.said.length,parts[0].length+1,'a dropped connection costs one line, not the part');
 assert.equal(H.saidTheLine('Very close. Listen, then try again.','Sure! Very close. Listen, then try again.'),false,'an added word never passes');
 assert.equal((await go(1,{owner:false})).res.statusCode,403);assert.equal((await go(99)).res.statusCode,400);assert.equal((await go(1,{now:Date.parse('2027-01-07')})).res.statusCode,200,'still records after Jan 6');
 // The first real run stopped dead on one refused line (owner, Dec 24 2026).
 r=await go(1,{fail:'content_filter',only:lines[4]});assert.equal(r.res.statusCode,200);assert.equal(r.res.headers['X-Unsure'],'1');{const c=H.untagged(r.res.body);assert.equal(c.length,parts[0].length);assert.equal(c[4].bytes.length,0);assert.equal(c[4].why,'content_filter');assert.ok(c[5].bytes.length>0);}
 r=await go(1,{fail:'server_error'});assert.equal(r.res.statusCode,502);assert.deepEqual(JSON.parse(r.res.body),{ok:false,reason:'provider-refused',code:'server_error',says:'Try later'});
 r=await go(1,{fail:'insufficient_quota'});assert.equal(JSON.parse(r.res.body).reason,'provider-limit');assert.equal(r.said.length,4,'a spending limit is not retried');
}

// Recording spends its own allowance, never the talking one.
{
 const {createRecordingBudget,createLiveBudget}=await import('../server/liveTalkHandler.mjs');const calls=[],o={env:{},evalFn:async(_s,k,a)=>{calls.push([k,a]);return 0;},now:()=>Date.parse('2026-12-24T14:00:00Z')};
 await createRecordingBudget(o)({costMicros:120000});await createLiveBudget(o)({costMicros:1});
 assert.deepEqual(calls[0],[['{jeremiah-recording-v1}:spend:day:2026-12-24','{jeremiah-recording-v1}:spend:month:2026-12'],[5_000_000,172800,120000,20_000_000,2_764_800,120000]]);
 assert.ok(calls[1][0].every(k=>k.startsWith('{jeremiah-live-v1}')));assert.equal(calls[1][1][0],10_000_000);
}

// One answer, three ways: the same recording in the first two, and fresh words that can teach nothing.
{
 const W=await import('../server/answerWays.mjs');const {default:P}=await import('../server/data/studyPassages.mjs');const {default:L}=await import('../src/core/classroom/content/OG_1_LESSON.js');
 for(const s of L.instructionalMoves.flatMap(m=>m.scripture||[]).filter(s=>['Luke 22:42','1 Timothy 2:5'].includes(s.reference)))assert.ok(W.ANSWER.includes(s.text.replace(/;$/,'')),s.reference+' word for word');
 assert.ok(P['1 Timothy 2'][4].startsWith('For there is one God'));
 const tone=(secs,a)=>Buffer.from(Int16Array.from({length:24000*secs},(_,i)=>i<2400||i>24000*secs-2400?0:a*32767*Math.sin(i/9)).buffer);
 const one=W.join([tone(1,.3)]),two=W.join([tone(1,.3),tone(1,.05)]);assert.ok(two.length>one.length*2,'with a breath between');
 const go=async(way,body,o={})=>{const said=[],res={setHeader(){},writeHead(c){this.statusCode=c;},end(b){this.body=JSON.parse(b);}};
  class Socket{constructor(){setTimeout(()=>this.onopen());}send(x){const e=JSON.parse(x),say=v=>setTimeout(()=>this.onmessage({data:JSON.stringify(v)}));if(e.type==='session.update')say({type:'session.updated'});if(e.item)said.push(e.item.content[0].text);if(e.type==='response.create'){say({type:'response.output_audio.delta',delta:tone(1,.2).toString('base64')});say({type:'response.done',response:{status:'completed',usage:{input_tokens:1,output_token_details:{audio_tokens:10}}}});}}close(){}}
  await W.handleAnswerWays({method:'POST',url:'/api/jeremiah/live-voice?action=answer-ways&way='+way,headers:{host:'x.vercel.app'},body},res,{env:{...ENV,JEREMIAH_OPENAI_MODEL_FAST:'m'},store:{},Socket,isOwnerReq:()=>true,reserve:async()=>{},service:async(_a,_b,_c,w)=>w(),answer:async()=>({answer:'He prayed as a man. "Not my will."'}),
   fetcher:async(_u,o2)=>{const b=JSON.parse(o2.body);assert.equal(b.instructions,W.AROUND);assert.match(b.input[0].content[0].text,/who was he/);return Response.json({output:[{content:[{type:'output_text',text:'{"before":"That garden has stayed with you.","after":"Is that what you were after?"}'}]}]});},...o});return {res,said};};
 let r=await go('recorded',{question:W.ASKED});assert.equal(r.res.statusCode,200);const [a,b]=r.res.body.clips;assert.deepEqual([a.id,b.id,a.wait],['set','mixed',0]);assert.equal(r.said.filter(x=>x.includes(W.ANSWER)).length,1,'the answer is recorded once and used twice');
 assert.deepEqual(b.words.map(w=>Boolean(w.made)),[true,false,true]);assert.equal(b.words[1].text,W.ANSWER);assert.ok(Buffer.from(b.audio,'base64')[0]===255);
 r=await go('fresh',{question:W.ASKED});assert.equal(r.res.body.clips[0].id,'fresh');assert.ok(!r.said[0].includes('"'));
 assert.equal((await go('recorded',{question:' '})).res.statusCode,400);assert.equal((await go('other',{question:'x'})).res.statusCode,404);assert.equal((await go('recorded',{question:'x'},{isOwnerReq:()=>false})).res.statusCode,403);
}
