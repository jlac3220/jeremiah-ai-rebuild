// Name the reference: real choices, fair checking, and a miss starts that verse over.
import assert from 'node:assert/strict';
import {checkPlace,choicesFor,loadWhere,notePlace,saveWhere,typedPlace,whereRound} from '../src/core/practice/whereIsIt.js';
import {TODAY_POOL,parseStandardReference} from '../src/core/practice/standardsPractice.js';
for(const t of ['1 tim 2:5','First Timothy 2:5','first timothy chapter 2 verse 5','1 Timothy 2 5'])assert.equal(typedPlace(t)?.reference,'1 Timothy 2:5',t);
for(const t of ['acts 2 38','Acts 2:38','Acts chapter 2, verse 38'])assert.equal(checkPlace('Acts 2:38',t),'right',t);
assert.equal(checkPlace('Acts 2:38','acts 2:4'),'near');assert.equal(checkPlace('Acts 2:38','john 3:5'),'wrong');assert.equal(checkPlace('Acts 2:38','peter said it'),'unclear');
assert.equal(checkPlace('Acts 19:5-6','Acts 19:5'),'right');
const at=r=>parseStandardReference(r);
for(let i=0;i<60;i++)for(const r of ['Deuteronomy 6:4','Acts 2:38',TODAY_POOL[0].reference]){
 const c=choicesFor(r,['Deuteronomy 6:4-5','Acts 2:38-39']);assert.equal(c.length,4);assert.equal(new Set(c).size,4);assert.ok(c.includes(r));
 for(const x of c)if(x!==r){const a=at(r),b=at(x);assert.ok(a.book.osis!==b.book.osis||a.chapter!==b.chapter||b.from>a.to||b.to<a.from,`${x} would also be right for ${r}`);}
}
let w={version:1,items:{}};const ref=TODAY_POOL[0].reference;
assert.equal(whereRound(TODAY_POOL,w).length,5);
w=notePlace(notePlace(w,ref,true),ref,true);assert.equal(whereRound([TODAY_POOL[0]],w)[0].type,true,'placed twice: type it');
assert.notEqual(whereRound(TODAY_POOL,w)[0].item.reference,ref,'the ones not placed yet come first');
w=notePlace(w,ref,false);assert.equal(whereRound([TODAY_POOL[0]],w)[0].type,false);
const m=new Map(),s={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};saveWhere(s,w);assert.deepEqual(loadWhere(s),w);m.set('jeremiah.practice.where.v1','{bad');assert.deepEqual(loadWhere(s).items,{});
console.log('Name the reference: ok');
