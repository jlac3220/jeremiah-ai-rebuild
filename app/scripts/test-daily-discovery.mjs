import {CHARACTER_ART} from '../src/data/curriculum/characterArt.js';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {discoveryForDay,practiceArt} from '../src/data/curriculum/dailyDiscovery.js';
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
 assert.equal(practiceArt(passage)?.src,art.src,passage);
 const read=parseBibleReference(art.reference),practice=parseStandardReference(passage);
 assert.ok(read&&practice,passage);
 assert.equal(findBibleBook(read.book).osis,practice.book.osis);
 assert.equal(read.chapter,practice.chapter);
 assert.ok(practice.from>=read.verse&&practice.to<=read.endVerse&&practice.from===practice.to,passage);
}
console.log('All 180 questions, 60 scenes, classroom links and verse ranges passed.');

// The stage determines the portrait. A repeated name alone is insufficient.
const byScene = new Map(rows.map(({art}) => [art.src.split('/').pop(), art]));
const stages = {
  jesusTemple: ['temple'],
  jesusMinistry: ['og1-jesus-scribe','well','nicodemus','philip-father','garden','porch',
    'galilee','cup','thirsty','olives','risen','prayer','mount','caesarea','truth'],
  saul: ['saul'],
  paul: ['og1-paul-writing','ephesus','athens','agrippa','miletus','jailer'],
  mosesHoreb: ['bush'],
  moses: ['og1-moses-shema'],
  peter: ['pentecost','gate','council','samaria'],
  peterCaesarea: ['cornelius','report'],
  abram: ['haran','abram'],
  isaiah: ['og1-isaiah-declaration'],
};
for (const [stage, names] of Object.entries(stages)) {
  const model = CHARACTER_ART[stage];
  assert.ok(model && existsSync('public' + model.referenceImage), stage);
  for (const name of names) {
    assert.equal(byScene.get(name + '.webp')?.portrait, model, name + ' should use ' + stage);
  }
}
assert.equal(byScene.get('craftsman.webp').portrait, null);
assert.equal(CHARACTER_ART.jesusTemple.lifeStage, 'child');
assert.equal(CHARACTER_ART.jesusMinistry.lifeStage, 'adult');
assert.notEqual(CHARACTER_ART.saul.referenceImage, CHARACTER_ART.paul.referenceImage);
console.log('Character references match the expected life stages.');

assert.equal(practiceArt('Luke 22:42').src,practiceArt('Matthew 26:39').src);
assert.equal(practiceArt('Romans 8:1'),null);
assert.equal(practiceArt('John 3:15'),null);
console.log('Practice scenes match their selected passages, with a text-only fallback.');
