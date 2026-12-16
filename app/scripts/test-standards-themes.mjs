// Practice by topic (owner, Dec 14 2026): every verse a topic offers is one
// the standards themselves list, and keeps the standard it came from.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {THEME_INDEX} from '../src/core/practice/standardsThemes.js';
import {parseStandardReference} from '../src/core/practice/standardsPractice.js';

let passed=0;const test=(n,f)=>{f();passed++;console.log('ok -',n);};
const reg=f=>JSON.parse(fs.readFileSync(new URL(`../src/data/curriculum/${f}.json`,import.meta.url)));
const domains=[...reg('og').domains,...reg('nb').domains];
const byTheme=Object.fromEntries(THEME_INDEX.map(t=>[t.id,t]));
const refs=id=>byTheme[id].passages.map(p=>p.reference);

test('the owner’s topics exist: Shema, Baptism, Tongues',()=>{
 for(const id of ['shema','baptism','tongues'])assert.ok(byTheme[id]?.passages.length,id);
});
test('every topic verse is listed by the standard it names',()=>{
 for(const t of THEME_INDEX)for(const p of t.passages){
  assert.ok(p.standards.length,`${t.id} ${p.reference} has a standard`);
  for(const sid of p.standards){
   const d=domains.find(x=>x.id===sid);
   assert.ok(d.scripture.some(s=>{const q=parseStandardReference(s.reference);return q&&q.reference===p.reference;}),`${p.reference} is listed in ${sid}`);
  }
 }
});
test('Shema is Deuteronomy 6:4 and Mark 12:29',()=>assert.deepEqual(refs('shema'),['Deuteronomy 6:4','Mark 12:29']));
test('Tongues includes Acts 2:1-4 and not “every tongue should confess”',()=>{
 assert.ok(refs('tongues').includes('Acts 2:1-4'));
 assert.ok(!refs('tongues').includes('Philippians 2:9-11'));
});
test('Baptism includes Acts 2:38 and not “John the Baptist” alone',()=>{
 assert.ok(refs('baptism').includes('Acts 2:38'));
 assert.ok(!refs('baptism').includes('Matthew 3:7-8'));
});
console.log(`${passed} topic checks passed`);
