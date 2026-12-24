// Practice with Jeremiah home: Today's Verse and standards-driven topics.
// Offline only: no network, no paid calls (the Bible fetch is mocked).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LESSON_DOMAINS,STANDARD_FAMILIES,STANDARD_TOPICS,TODAY_POOL,parseStandardReference,todaysVerse,topicOfItem,verifiedItemFor} from '../src/core/practice/standardsPractice.js';
import {MAX_PASSAGE_VERSES} from '../src/core/practice/passageSource.js';
import {OG1_PRACTICE_ITEMS,OG1_PRACTICE_LINES} from '../src/core/practice/og1Practice.js';
import {handleBibleApi} from '../server/bibleHandler.mjs';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};
const registry=f=>JSON.parse(fs.readFileSync(new URL(`../src/data/curriculum/${f}.json`,import.meta.url)));

await test('topics come only from the standards registry files that exist (OG, NB); no invented topics',()=>{
 assert.deepEqual(STANDARD_FAMILIES.map(f=>f.id),['OG','NB']);
 assert.deepEqual(STANDARD_TOPICS.map(f=>f.id),['OG','NB']);
 assert.ok(!fs.existsSync(new URL('../src/data/curriculum/ps.json',import.meta.url)),'PS appears only once its registry file exists');
 for(const fam of STANDARD_TOPICS){
  const src=registry(fam.id.toLowerCase());
  assert.equal(fam.title,src.title);
  for(const t of fam.topics){
   const d=src.domains.find(x=>x.id===t.id);
   assert.ok(d,t.id+' is a registry domain');
   assert.equal(t.title,d.title);
   const refs=d.scripture.map(s=>s.reference);
   for(const p of t.passages){
    assert.ok(refs.includes(p.sourceReference),`${p.sourceReference} is listed under ${t.id}`);
    assert.ok(p.to-p.from+1<=MAX_PASSAGE_VERSES);
   }
  }
 }
 assert.equal(STANDARD_TOPICS[0].topics.length,15);assert.equal(STANDARD_TOPICS[1].topics.length,16);
});

await test('only built lessons are labelled as lessons',()=>{
 assert.deepEqual([...LESSON_DOMAINS],['OG.1']);
 const lessons=STANDARD_TOPICS.flatMap(f=>f.topics).filter(t=>t.lesson).map(t=>t.id);
 assert.deepEqual(lessons,['OG.1']);
});

await test('standard references parse to real KJV books, chapters and ranges',()=>{
 const cases={'Deut. 6:4':'Deuteronomy 6:4','1 Cor. 8:4–6':'1 Corinthians 8:4-6','II Cor. 3:17':'2 Corinthians 3:17','I Pet. 1:10–12':'1 Peter 1:10-12','Ps. 90:2':'Psalms 90:2','Matthew 28:19 — singular "name"':'Matthew 28:19','Exod. 34:6–7':'Exodus 34:6-7'};
 for(const [raw,ref] of Object.entries(cases))assert.equal(parseStandardReference(raw)?.reference,ref,raw);
 for(const bad of ['','Nowhere 1:1','Deut. 99:1','John 3:16–2','Acts'])assert.equal(parseStandardReference(bad),null,bad);
 // Every registry reference either parses or is a range longer than one answer.
 for(const f of ['og','nb'])for(const d of registry(f).domains)for(const s of d.scripture)assert.ok(parseStandardReference(s.reference),s.reference);
});

await test('lesson-verified passages reuse the lesson item (its text and Ash lines)',()=>{
 const og1=STANDARD_TOPICS[0].topics.find(t=>t.id==='OG.1');
 const deut=og1.passages.find(p=>p.reference==='Deuteronomy 6:4');
 assert.equal(deut.verified,OG1_PRACTICE_ITEMS.find(i=>i.reference==='Deuteronomy 6:4'));
 // Excerpt items are never treated as the full verse.
 assert.equal(og1.passages.find(p=>p.reference==='Isaiah 43:10').verified,null);
 assert.equal(verifiedItemFor(parseStandardReference('John 3:16')),null);
});

await test("Today's Verse: from the verified pool, full verses only, stable for a day, changes across days",()=>{
 assert.ok(TODAY_POOL.length>=5);
 for(const i of TODAY_POOL){assert.equal(i.excerpt,false);assert.ok(OG1_PRACTICE_ITEMS.includes(i));assert.ok(OG1_PRACTICE_LINES.length>0);}
 const morning=new Date(2026,11,1,6),night=new Date(2026,11,1,23,59);
 assert.equal(todaysVerse(morning),todaysVerse(night));
 const week=new Set(Array.from({length:TODAY_POOL.length},(_,d)=>todaysVerse(new Date(2026,11,1+d))));
 assert.equal(week.size,TODAY_POOL.length,'each verse in the pool comes round');
 assert.equal(todaysVerse(morning,[]),null);
 const t=topicOfItem(todaysVerse(morning));
 assert.ok(t===null||t.family.id==='OG');
 assert.equal(topicOfItem(OG1_PRACTICE_ITEMS.find(i=>i.reference==='Deuteronomy 6:4')).topic.id,'OG.1');
});

await test('Bible route: lesson scope still applies everywhere except the configured password-free preview',async()=>{
 const saved={...process.env};const realFetch=globalThis.fetch;let fetches=0;
 globalThis.fetch=async()=>{fetches++;return new Response('<p>no verses</p>',{status:200});};
 const res=()=>{const r={statusCode:0,headers:{},setHeader(k,v){this.headers[k]=v;},writeHead(c,h){this.statusCode=c;Object.assign(this.headers,h||{});},end(b){this.body=String(b||'');}};return r;};
 const get=async host=>{const r=res();await handleBibleApi({method:'GET',url:'/api/bible/chapter?translation=kjv&book=Rev&chapter=22',headers:{host}},r);return r.statusCode;};
 // Refused by the lesson scope (403) or by the shared pilot gate in front of it (503).
 const refused=c=>c===403||c===503;
 try{
  const E={PILOT_DEPLOYMENT_SCOPE:'og1',PRACTICE_TRANSCRIBE_PREVIEW_NO_LOGIN:'true',PRACTICE_TRANSCRIBE_PREVIEW_BRANCH:'claude/x',VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'claude/x',VERCEL_URL:'app-abc123.vercel.app'};
  Object.assign(process.env,E,{PILOT_ACCESS_MODE:'verify'});
  assert.equal(refused(await get('pilot.jeremiah.app')),true,'live pilot host stays lesson-scoped');
  assert.equal(refused(await get('other-alias.vercel.app')),true,'other aliases stay lesson-scoped');
  process.env.VERCEL_ENV='production';
  assert.equal(refused(await get('app-abc123.vercel.app')),true,'production stays lesson-scoped');
  process.env.VERCEL_ENV='preview';process.env.PRACTICE_TRANSCRIBE_PREVIEW_NO_LOGIN='false';
  assert.equal(refused(await get('app-abc123.vercel.app')),true,'flag off: lesson-scoped');
  assert.equal(fetches,0,'nothing fetched while refused');
  process.env.PRACTICE_TRANSCRIBE_PREVIEW_NO_LOGIN='true';
  assert.equal(refused(await get('app-abc123.vercel.app')),false,'configured preview may read any chapter');
  assert.equal(fetches,1);
 }finally{globalThis.fetch=realFetch;for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});

await test('the big ones: everyone sees the owner’s list, only he changes it, and progress is each person’s own',async()=>{
 const M=await import('../src/core/practice/mainVerses.js');const {handleMainVerses}=await import('../server/mainVerses.mjs');
 assert.deepEqual(M.cleanList(M.STARTING_LIST),[...M.STARTING_LIST],'every starting verse can be practiced');
 assert.equal(M.mainReference(' acts 2:38 '),'Acts 2:38');assert.equal(M.mainReference('Acts 19:5\u20136'),'Acts 19:5-6');for(const bad of ['Acts','Hezekiah 3:4','Acts 2:1-40','',null,'Acts 99:1'])assert.equal(M.mainReference(bad),null);
 const deut={reference:'Deuteronomy 6:4'},rows=M.mainRows(['Deuteronomy 6:4','Acts 2:38'],[{item:deut,status:'mastered',checks:3},{item:{reference:'Acts 2:38',excerpt:true},status:'learned',checks:1}]);
 assert.equal(rows[0].item,deut);assert.equal(rows[1].status,'new','part of a verse is not the verse');
 assert.equal((await M.openMain('Deuteronomy 6:4',()=>{throw new Error('not needed');})).reference,'Deuteronomy 6:4');
 assert.equal((await M.openMain('John 11:35',async()=>({verses:[{verse:35,text:'Jesus wept.'}]}))).kjvText,'Jesus wept.');assert.equal(await M.openMain('John 11:35',async()=>({error:'source'})),null);
 let saved=null;const store={read:async()=>saved,write:async l=>{saved=l;}};
 const go=async(action,body,{owner=true,method='POST',s=store}={})=>{const res={setHeader(){},writeHead(c){this.statusCode=c;},end(b){this.body=JSON.parse(b);}};await handleMainVerses({method,headers:{},body},res,action,{isOwner:async()=>owner,store:s});return res;};
 assert.deepEqual((await go('list',null,{method:'GET',owner:false})).body,{verses:null});
 assert.equal((await go('add',{reference:'John 1:1'},{owner:false})).statusCode,403);assert.equal(saved,null);
 let r=await go('add',{reference:'john 1:1'});assert.deepEqual(r.body.verses,[...M.STARTING_LIST,'John 1:1']);
 r=await go('add',{reference:'John 1:1'});assert.equal(r.body.verses.length,M.STARTING_LIST.length+1,'never twice');
 r=await go('remove',{reference:'Acts 2:4'});assert.ok(!r.body.verses.includes('Acts 2:4'));assert.deepEqual((await go('list',null,{method:'GET',owner:false})).body.verses,saved);
 assert.equal((await go('add',{reference:'nonsense'})).statusCode,400);assert.equal((await go('wipe',{})).statusCode,404);
 assert.equal((await go('list',null,{method:'GET',s:{read:async()=>{throw new Error('down');}}})).statusCode,503);
 saved=Array.from({length:M.MOST},(_,i)=>`John 1:${i+1}`);assert.equal((await go('add',{reference:'Acts 2:38'})).statusCode,409);
 const {handleAskJeremiah}=await import('../server/askJeremiahHandler.mjs');const res={setHeader(){},writeHead(c){this.statusCode=c;},end(b){this.body=JSON.parse(b);}};
 saved=['Acts 2:38'];await handleAskJeremiah({method:'GET',url:'/api/jeremiah/ask?main=list',headers:{host:'x'}},res,{env:{},store:{},main:store,service:()=>{throw new Error('not a question');}});assert.deepEqual(res.body,{verses:['Acts 2:38']});
});

console.log(`\n${passed} practice home tests passed`);
