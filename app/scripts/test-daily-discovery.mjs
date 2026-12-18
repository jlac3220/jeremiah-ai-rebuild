import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {discoveryForDay} from '../src/data/curriculum/dailyDiscovery.js';
import {classroomContentRegistry as registry} from '../src/core/classroom/content/classroomContentRegistry.js';
import {parseStandardReference} from '../src/core/practice/standardsPractice.js';
import {parseBibleReference} from '../src/core/bible/bibleReaderIntent.js';
import {findBibleBook} from '../src/core/bible/bibleCatalog.js';

const start=Date.UTC(2026,11,18)/86400000;
const rows=Array.from({length:180},(_,i)=>discoveryForDay(start+i));
assert.equal(new Set(rows.map(d=>d.question)).size,180);
assert.equal(new Set(rows.slice(0,60).map(d=>d.art.src)).size,60);
assert.deepEqual(discoveryForDay(start+180),rows[0]);
const grouped=registry['OG.1.LESSON.18'].coveredStandards.map(s=>s.id);
for(const [i,{id,question,art,passage}] of rows.entries()){
 assert.ok(registry[id]&&!grouped.includes(id),id);
 assert.ok(art.alt&&question.includes('?')&&existsSync('public'+art.src),art.src);
 assert.equal(art.src,rows[i%60].art.src);
 const read=parseBibleReference(art.reference),practice=parseStandardReference(passage);
 assert.ok(read&&practice,passage);
 assert.equal(findBibleBook(read.book).osis,practice.book.osis);
 assert.equal(read.chapter,practice.chapter);
 assert.ok(practice.from>=read.verse&&practice.to<=read.endVerse&&practice.from===practice.to,passage);
}
console.log('All 180 questions, 60 scenes, classroom links and verse ranges passed.');
