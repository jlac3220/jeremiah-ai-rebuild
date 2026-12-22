// Practice keyword search: standards first, then the whole KJV, grouped
// Standard / Topic / None (owner, Dec 14 2026).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {searchPassages} from '../src/core/practice/standardsThemes.js';
import {groupedSearch,loadBibleText,searchBibleText} from '../src/core/practice/bibleSearch.js';

const root=new URL('../public',import.meta.url).pathname;
const fetcher=async u=>({ok:true,json:async()=>JSON.parse(fs.readFileSync(root+u,'utf8'))});
let n=0;const t=(name,fn)=>Promise.resolve(fn()).then(()=>{n++;console.log('ok - '+name);});

await t('standards search needs every word and keeps the standard ids',()=>{
 const r=searchPassages('one lord');
 assert.ok(r.some(p=>p.reference==='Deuteronomy 6:4'&&p.standards.includes('OG.1')));
 assert.equal(searchPassages('xyzzy').length,0);
 assert.equal(searchPassages('a').length,0);
});
const bible=await loadBibleText({fetcher});
await t('whole KJV loads with every book',()=>{assert.equal(bible.length,66);});
await t('water: John 3:5 is a topic verse, Genesis 1:6 is in None',()=>{
 const g=groupedSearch('water',searchBibleText(bible,'water'));
 assert.ok(g.topic.some(p=>p.reference==='John 3:5'));
 assert.ok(g.none.some(p=>p.reference==='Genesis 1:6'));
 assert.ok(!g.none.some(p=>p.standards.length||p.topics.length));
 const keys=[...g.standard,...g.topic,...g.none].map(p=>p.key);
 assert.equal(new Set(keys).size,keys.length,'each verse once');
});
await t('a verse with no standard lands in None only',()=>{
 const g=groupedSearch('mustard seed',searchBibleText(bible,'mustard seed'));
 assert.equal(g.standard.length+g.topic.length,0);
 assert.ok(g.none.some(p=>p.reference==='Matthew 17:20'));
});
await t('without the Bible loaded, standards results still come back',()=>{
 const g=groupedSearch('tongues');
 assert.ok(g.topic.length>0);
 assert.equal(g.none.length,0);
});
await t('tongues: Acts 10:44-47 names every standard that lists it',()=>{
 const g=groupedSearch('tongues',searchBibleText(bible,'tongues'));
 const acts=[...g.topic,...g.standard].find(p=>p.reference==='Acts 10:44-47');
 assert.deepEqual(acts.standards,['NB.6','NB.7','NB.8','NB.12']);
 assert.ok(!g.none.some(p=>p.standards.length),'nothing from the standards is listed as elsewhere');
});
console.log(`${n} search checks passed`);
