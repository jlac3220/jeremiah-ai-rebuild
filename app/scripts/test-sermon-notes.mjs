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
 assert.equal(parts.join(' '),P['John 3'].join(' '),'every word, in order');assert.ok(parts.every(p=>p.length<1500&&/[.?!]$/.test(p)));assert.ok(parts.length>=4&&parts.length<=9);
 const go=async(part,{owner=true,env=ENV,answer,reserve,heard,now=Date.parse('2026-12-24')}={})=>{const sent=[],held=[],res={headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};
  await handleBibleRead({method:'POST',url:'/api/jeremiah/live-voice?action=bible-read&text=evil&part='+part,headers:{host:'x.vercel.app'}},res,{env,now,store:{},isOwnerReq:()=>owner,service:async(_q,_s,_n,w)=>w(),reserve:reserve||(async x=>{held.push(x.costMicros);}),fetcher:async(u,o)=>{if(u.includes('transcriptions')){assert.equal(o.body.get('prompt'),null);return Response.json({text:heard??parts[part-1]});}sent.push(JSON.parse(o.body));return answer||new Response(Buffer.alloc(5000,1),{status:200});}});return {res,sent,held};};
 const {saidItAll}=await import('../server/bibleReadHandler.mjs');
 for(const p of parts){assert.ok(saidItAll(p,p));assert.ok(saidItAll(p,p.toUpperCase().replace(/JUDAEA/g,'Judea').replace(/SAITH/g,'says').replace(/UNTO/g,'on to')));}
 assert.equal(saidItAll(parts[1],parts[1].replace(': so is every one that is born of the Spirit.','.')),false,'what he really dropped');
 assert.equal(saidItAll(parts[1],parts[1]+' Thank you for listening'),false);assert.equal(saidItAll(parts[3],parts[3].replace('his only begotten Son','his Son')),true,'two words are for the ear; the page check catches runs');
 let r=await go(1);assert.equal(r.res.statusCode,200);assert.equal(r.res.headers['Content-Type'],'audio/mpeg');assert.equal(r.res.headers['X-Parts'],String(parts.length));assert.equal(r.sent[0].input,parts[0]);assert.equal(r.sent[0].voice,'cedar');assert.equal(r.sent[0].model,READER.model);assert.deepEqual(r.held,[READ_HOLD_MICROS]);
 for(const [part,o,status] of [[1,{owner:false},403],[99,{},400],['x',{},400],[1,{env:{...ENV,VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main'}},404],[1,{now:Date.parse('2027-01-07')},503]]){r=await go(part,o);assert.equal(r.res.statusCode,status);assert.equal(r.sent.length+r.held.length,0);}
 assert.equal((await go(1)).res.headers['X-Checked'],'yes');r=await go(2,{heard:'The wind bloweth where it listeth.'});assert.equal(r.res.statusCode,422);assert.equal(JSON.parse(r.res.body).reason,'words');
 r=await go(1,{answer:new Response('{"error":{"code":"project_spend_limit_exceeded"}}',{status:429})});assert.equal(JSON.parse(r.res.body).reason,'provider-limit');
}
