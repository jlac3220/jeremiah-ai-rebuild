// The common answers: word for word KJV, tied to real standards, and nobody but the owner
// can approve one. Only approved ones are ever given out.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import DRAFTS from '../server/data/basicAnswers.mjs';
import {answersStore,handleBasicAnswers} from '../server/basicAnswers.mjs';
import {handleAskJeremiah} from '../server/askJeremiahHandler.mjs';
import {bibleWords,commonAnswer,notKjv,questionKey} from '../src/core/ask/commonAnswers.js';
import {STANDARD_FAMILIES,parseStandardReference} from '../src/core/practice/standardsPractice.js';
const dir=new URL('../public/bible/',import.meta.url),read=f=>JSON.parse(fs.readFileSync(new URL(f,dir),'utf8'));
const bible=bibleWords(read('manifest.json').chunks.flatMap(read));
assert.equal(DRAFTS.length,25);
const standards=new Set(STANDARD_FAMILIES.flatMap(f=>f.domains.map(d=>d.id))),keys=new Map();
for(const d of DRAFTS){
 assert.deepEqual(notKjv(d.answer,bible),[],d.id);
 assert.ok(d.answer.split(/\s+/).length<=100,d.id+' is short enough to say');
 for(const v of d.verses)assert.ok(parseStandardReference(v),`${d.id}: ${v}`);
 assert.ok(d.standards.length&&d.standards.every(s=>/^(OG|NB)\.\d+\.\d+$/.test(s)&&(standards.has(s)||standards.has(s.replace(/\.\d+$/,'')))),d.id+' '+d.standards);
 for(const q of [d.question,...d.ways]){const k=questionKey(q);assert.ok(!keys.has(k)||keys.get(k)===d.id,`“${q}” is in two answers`);keys.set(k,d.id);}
}
assert.deepEqual(notKjv('He said “the LORD our God is three LORDs” there.',bible),['the LORD our God is three LORDs']);
// A stand-in for Redis that answers the two scripts.
const db=new Map(),evalFn=async(s,[k],a)=>{if(s.startsWith('return'))return db.get(k)??null;const o=JSON.parse(db.get(k)||'{}');o[a[0]]=JSON.parse(a[1]);db.set(k,JSON.stringify(o));return 1;},store=answersStore(evalFn);
const hit=async(action,{method='POST',body={},owner=false}={})=>{const res={setHeader(){},end(x){this.body=JSON.parse(x);}};await handleBasicAnswers({method,body},res,action,{isOwner:async()=>owner,store});return res;};
assert.deepEqual((await hit('list',{method:'GET'})).body.answers,[],'nothing until he approves it');
const d=DRAFTS[0];
for(const a of ['all','save'])assert.equal((await hit(a,{body:{id:d.id,status:'approved',answer:d.answer}})).statusCode,403,a);
assert.equal(db.size,0);
assert.equal((await hit('all',{owner:true})).body.answers.length,25);
const mine='One God, just as Moses told Israel, and he came to us as Jesus.';
assert.equal((await hit('save',{owner:true,body:{id:d.id,status:'approved',answer:mine}})).statusCode,200);
const list=(await hit('list',{method:'GET'})).body.answers;
assert.deepEqual(list.map(a=>a.answer),[mine]);assert.ok(!('standards' in list[0]));
for(const body of [{id:'nope',status:'approved',answer:mine},{id:d.id,status:'live',answer:mine},{id:d.id,status:'approved',answer:'x'}])assert.equal((await hit('save',{owner:true,body})).statusCode,400);
// The same question, however it's typed; never a different one.
for(const q of ['Is there one God or three?','is there one god or three','Hi Jeremiah, is God one or three?','Is there one God or three? (Mark 12:29)'])assert.equal(commonAnswer(list,q)?.id,d.id,q);
for(const q of ['Is there one God or three in Isaiah 44?','Why is there one God?','','Do I have to be baptized?'])assert.equal(commonAnswer(list,q),null,q);
await hit('save',{owner:true,body:{id:d.id,status:'draft',answer:mine}});assert.deepEqual((await hit('list',{method:'GET'})).body.answers,[],'taken back');
// Through the real door, without a passkey.
{const res={setHeader(){},end(x){this.body=JSON.parse(x);}};await handleAskJeremiah({method:'POST',url:'/api/jeremiah/ask?answers=save',headers:{host:'x'},body:{id:d.id,status:'approved',answer:mine}},res,{env:{},store:{},answers:store});assert.equal(res.statusCode,403);}
console.log('Basic answers: ok');
