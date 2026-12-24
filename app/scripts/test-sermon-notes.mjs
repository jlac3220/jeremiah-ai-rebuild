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
async function call(action,{body=Buffer.alloc(5000,1),type='audio/webm',env=ENV,owner=true,method='POST',answer,reserve}={}){
 const sent=[],held=[];
 const res={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};
 const req={method,url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app','content-type':type},body};
 await handleSermon(req,res,{env,store:{},isOwnerReq:()=>owner,service:async(_q,_s,_n,w)=>w(),reserve:reserve||(async x=>{held.push(x.costMicros);}),
  fetcher:async(url,o)=>{sent.push({url,o});return answer||new Response(JSON.stringify(url.includes('transcriptions')?{text:' Turn with me  to John three. '}:{output:[{content:[{type:'output_text',text:JSON.stringify(NOTES)}]}]}),{status:200});}});
 return {status:res.statusCode,json:JSON.parse(res.body),sent,held};
}
const words=JSON.stringify({transcript:'Jesus told Nicodemus he had to be born of water and of the Spirit. '.repeat(4)});
let r=await call('sermon-transcribe');
assert.deepEqual([r.status,r.json.text],[200,'Turn with me to John three.']);assert.deepEqual(r.held,[SERMON_COST.transcribeMicros]);assert.equal(r.sent.length,1);
assert.equal(r.sent[0].o.body.get('model'),'gpt-transcribe');
assert.match(r.sent[0].o.body.get('prompt'),/^A sermon/);r=await call('sermon-transcribe&for=coaching');assert.match(r.sent[0].o.body.get('prompt'),/^Someone coaching/);assert.deepEqual(r.held,[SERMON_COST.transcribeMicros]);
assert.equal((await call('sermon-transcribe&for=coaching',{owner:false})).status,403);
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
 const H=await import('../server/hisLines.mjs');const {authoredNarrationTexts,NARRATOR}=await import('../server/narrationHandler.mjs');
 const lines=H.hisLines(),parts=H.lineParts(),t=authoredNarrationTexts();
 assert.deepEqual(parts.flat(),lines);assert.ok([...t.lesson,...t.practice].every(l=>lines.includes(l)));assert.ok(parts.length<=30,'well inside the hourly request limit');
 assert.equal(NARRATOR.voice,'ash','nothing the learner hears has changed');
 for(const l of lines)assert.ok(H.saidTheLine(l,l),l);
 for(const [l,h,ok] of [['Say Isaiah chapter forty five, verse twenty two.','Say Isaiah 45:22.',true],['From First Corinthians chapter eight, verses four to six, say the words we learned.','From 1 Corinthians 8:4-6, say the words we learned.',true],['Is one Lord.','Is one word.',false],['It begins: Repent,','It begins, repent.',true],['Hear, O Israel.','Hear, oh Israel.',true],['Listen: One Lord, one faith, one baptism,','Listen, one Lord, one baptism.',false],['Now you say it.','Now you say it. Thank you.',false]])assert.equal(H.saidTheLine(l,h),ok,h);
 const go=async(part,{owner=true,bad='',answer,now=Date.parse('2026-12-24')}={})=>{let said=0;const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}},heard=new Map();
  await handleBibleRead({method:'POST',url:`/api/jeremiah/live-voice?action=lines-read&part=${part}`,headers:{host:'x.vercel.app'}},res,{env:ENV,now,store:{},isOwnerReq:()=>owner,service:async(_q,_s,_n,w)=>w(),reserve:async()=>{},fetcher:async(u,o)=>{
   if(answer)return answer();
   if(u.includes('transcriptions')){const x=heard.get(Buffer.from(await o.body.get('file').arrayBuffer()).toString());return Response.json({text:x===bad?'something else':x});}
   const b=JSON.parse(o.body);assert.equal(b.voice,'cedar');said++;const bytes='\xff\xfb'+said+':'+b.input;heard.set(Buffer.from(bytes).toString(),b.input);return new Response(Buffer.from(bytes));}});return {res,said};};
 const all=[];for(let p=1;p<=parts.length;p++){const {res}=await go(p);assert.equal(res.statusCode,200);assert.equal(res.headers['X-Unsure'],'0');all.push(res.body);}
 const back=H.untagged(Buffer.concat(all));assert.equal(back.length,lines.length);back.forEach((c,i)=>{assert.equal(c.line,H.lineKey(lines[i]));assert.ok(c.ok&&c.bytes.toString().endsWith(':'+lines[i]));});
 const r=await go(1,{bad:lines[0]});assert.equal(r.said,parts[0].length+H.TRIES-1,'only the doubtful line is said again');assert.equal(r.res.headers['X-Unsure'],'1');assert.equal(H.untagged(r.res.body)[0].ok,false);
 assert.equal((await go(1,{owner:false})).res.statusCode,403);assert.equal((await go(99)).res.statusCode,400);assert.equal((await go(1,{now:Date.parse('2027-01-07')})).res.statusCode,503);
 assert.equal(JSON.parse((await go(1,{answer:()=>new Response('{"error":{"code":"project_spend_limit_exceeded"}}',{status:429})})).res.body).reason,'provider-limit');
}

// Side by side with the models that come after Jan 6. The new ones speak over a live
// connection: the script goes in once the session is set, and the sound comes back as WAV.
{
 const {handleBibleRead}=await import('../server/bibleReadHandler.mjs');const V=await import('../server/voiceCompare.mjs');
 assert.equal(V.PIECES.length,3);assert.match(V.PIECES[1],/^Jesus answered, Verily, verily.*canst not tell.*born of the Spirit\.$/);
 const go=async(q,{owner=true,heard,done={status:'completed',usage:{input_tokens:300,output_token_details:{audio_tokens:600,text_tokens:50}}},now=Date.parse('2026-12-24')}={})=>{
  const sent=[],res={headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};
  class Socket{constructor(url,o){this.url=url;assert.match(o.headers.Authorization,/^Bearer /);assert.ok(!url.includes('sk-'));sent.push(url);setTimeout(()=>this.onopen());}
   send(x){const e=JSON.parse(x);sent.push(e);const say=o=>setTimeout(()=>this.onmessage({data:JSON.stringify(o)}));
    if(e.type==='session.update')say({type:'session.updated'});
    if(e.type==='response.create'){say({type:'response.output_audio.delta',delta:Buffer.alloc(4800).toString('base64')});say({type:'response.done',response:done});}}
   close(){}}
  const piece=V.PIECES[Number(/part=(\d)/.exec(q)?.[1])-1];
  await handleBibleRead({method:'POST',url:'/api/jeremiah/live-voice?action=voice-compare&'+q,headers:{host:'x.vercel.app'}},res,{env:ENV,now,store:{},Socket,isOwnerReq:()=>owner,service:async(_q,_s,_n,w)=>w(),reserve:async()=>{},
   fetcher:async(u,o)=>u.includes('transcriptions')?Response.json({text:heard??piece}):(assert.equal(JSON.parse(o.body).input,piece),new Response(Buffer.alloc(3000,1)))});return {res,sent};};
 let r=await go('with=new&part=2');assert.equal(r.res.statusCode,200);assert.equal(r.res.headers['Content-Type'],'audio/wav');assert.equal(r.res.body.length,4844);assert.equal(r.res.headers['X-Said'],'yes');assert.equal(r.res.headers['X-Cost'],String(300*.6+600*20+50*2.4));
 assert.ok(r.sent[0].endsWith('?model=gpt-realtime-2.1-mini'));assert.equal(r.sent[1].session.audio.output.voice,'cedar');assert.ok(r.sent[2].item.content[0].text.includes(V.PIECES[1]));
 assert.ok((await go('with=full&part=1')).sent[0].endsWith('?model=gpt-realtime-2.1'));
 assert.equal((await go('with=new&part=3',{heard:'Sure! Very close. Listen, then try again.'})).res.headers['X-Said'],'no','an added word is reported');
 r=await go('with=now&part=1');assert.equal(r.res.headers['Content-Type'],'audio/mpeg');assert.equal(r.sent.length,0);
 r=await go('with=new&part=1',{done:{status:'failed',status_details:{error:{code:'insufficient_quota'}}}});assert.equal(JSON.parse(r.res.body).reason,'provider-limit');
 assert.equal((await go('with=new&part=1',{now:Date.parse('2027-01-07')})).res.statusCode,200,'still works after Jan 6');assert.equal((await go('with=now&part=1',{now:Date.parse('2027-01-07')})).res.statusCode,503);
 for(const [q,o,s] of [['with=evil&part=1',{},400],['with=new&part=9',{},400],['with=new&part=1',{owner:false},403]])assert.equal((await go(q,o)).res.statusCode,s);
}
