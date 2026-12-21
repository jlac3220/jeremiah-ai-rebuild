// OG.2 draft lesson: every teaching move must trace to the approved standards,
// every quotation must match the app's KJV text, and no learner can open it yet.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import content, { OG2_STANDARD_IDS, OG2_VERSE_SUPPORT, OG2_WRITTEN_FROM } from '../src/core/classroom/content/OG_2_LESSON.js';
import { classroomContentRegistry } from '../src/core/classroom/content/classroomContentRegistry.js';
import { standardSignature } from '../src/core/classroom/content/standardsDrivenLesson.js';
import { validateGroupedLessonBlueprint } from '../src/core/classroom/lessonBlueprint.js';
import { evaluateTeachingChoice } from '../src/core/classroom/teacherLedEngine.js';

const og = JSON.parse(readFileSync(new URL('../src/data/curriculum/og.json', import.meta.url)));
const moves = content.instructionalMoves;

// 1. Draft only.
assert.equal(content.draft, true);
assert.equal(classroomContentRegistry[content.standardId], undefined, 'The draft must stay unregistered until it is approved');

// 2. Structure, and the standards it was written from.
const audit = validateGroupedLessonBlueprint(content);
assert.equal(audit.valid, true, audit.issues.join('; '));
assert.deepEqual(content.lessonChapters.map(c => c.standardId), [...OG2_STANDARD_IDS]);
const domain = og.domains.find(d => d.id === 'OG.2');
for (const id of OG2_STANDARD_IDS) {
 assert.equal(standardSignature(og.standards.find(s => s.id === id), domain), OG2_WRITTEN_FROM[id], `${id} changed: review its chapter, then update OG2_WRITTEN_FROM`);
}

// 3. Every trace and misconception quotes the standards verbatim.
const strings = value => typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
const nb = JSON.parse(readFileSync(new URL('../src/data/curriculum/nb.json', import.meta.url)));
const sourceText = id => [og, nb].flatMap(c => strings(c.standards.find(s => s.id === id) || c.domains.find(d => d.id === id)));
for (const move of moves) {
 if (move.type === 'teach' || move.interaction?.type === 'match' || move.interaction?.type === 'reasoning') assert.ok(move.trace?.length, `${move.id} has no trace`);
 for (const { source, text } of move.trace || []) assert.ok(sourceText(source).some(s => s.includes(text)), `${move.id}: not in ${source}: ${text}`);
}
for (const { id, source } of content.brain.misconceptions) assert.ok(sourceText(source.standardId).some(s => s.includes(source.text)), id);

// 4. Every criterion is assessed once, in the standard's own words.
for (const standard of content.coveredStandards) {
 const asked = moves.filter(m => m.standardIds?.includes(standard.id)).flatMap(m => m.evidenceIds || []);
 assert.deepEqual(asked.sort(), standard.evidence.map(e => `${standard.id}:evidence-${e.level}`), `${standard.id} coverage`);
 for (const move of moves.filter(m => m.evidenceIds?.length && m.standardIds.includes(standard.id))) {
  move.assessmentCriteria.forEach((c, i) => assert.ok(c.startsWith(standard.evidence[Number(move.evidenceIds[i].at(-1)) - 1].text), move.id));
 }
}

// 5. Scripture matches the KJV the app ships.
const bibleDir = new URL('../public/bible/', import.meta.url);
const books = readdirSync(bibleDir).filter(f => f.startsWith('chunk')).sort().flatMap(f => JSON.parse(readFileSync(new URL(f, bibleDir))));
const abbrev = { Genesis: 'gn', Ezekiel: 'ez', Acts: 'atos', Ephesians: 'ef', '1 Timothy': '1tm', Exodus: 'ex', Deuteronomy: 'dt', Psalm: 'sl', Isaiah: 'is', Jeremiah: 'jr', Malachi: 'ml', Matthew: 'mt', Mark: 'mc', John: 'jo', Colossians: 'cl', Revelation: 'ap' };
const tidy = s => s.replace(/[’‘]/g, "'").replace(/\s+([,.;:?!])/g, '$1').replace(/\s+/g, ' ').trim();
const kjv = ref => {
 const [, book, chapter, number] = ref.match(/^(.+) (\d+):(\d+)$/);
 return tidy(books.find(b => b.abbrev === abbrev[book]).chapters[chapter - 1][number - 1]);
};
let checked = 0;
for (const v of [...moves.flatMap(m => m.scripture || []), ...content.brain.requiredScripture]) {
 assert.ok(kjv(v.reference).includes(tidy(v.text)), `${v.reference} differs from the KJV: ${v.text}`);
 checked++;
}
// Quotations inside explanations that name their reference: “words” (Book 1:2).
for (const s of moves.flatMap(strings)) for (const [, quote, ref] of s.matchAll(/“([^”]+)” \(((?:\d )?[A-Z][a-z]+ \d+:\d+)\)/g)) {
 assert.ok(kjv(ref).includes(tidy(quote)), `${ref}: ${quote}`);
 checked++;
}
const recall = moves.find(m => m.assessmentRole === 'memory_recall');
assert.equal(tidy(recall.interaction.expectedText), kjv(recall.interaction.reference));

// 5b. Every unreferenced quotation in a teaching step comes from a verse shown with it.
const quoted = t => [...t.matchAll(/“([^”]+)”/g)].map(m => tidy(m[1]).replace(/[.,?!;:]+$/, '').toLowerCase());
const notScripture = new Set(['nothing. god has already decided', 'god']);
for (const move of moves.filter(m => m.type === 'teach')) {
 const shown = move.scripture.map(v => tidy(v.text).toLowerCase());
 for (const q of move.teaching.flatMap(quoted)) assert.ok(notScripture.has(q) || shown.some(v => v.includes(q)), `${move.id}: quotation not in its verses: ${q}`);
}

// 5c. Every verse in the OG.2.4 and OG.2.5 chapters maps to a standard, and
// supplementary verses are never required evidence.
const used = new Set(moves.filter(m => m.standardIds?.some(id => ['OG.2.4.18', 'OG.2.5.18'].includes(id))).flatMap(m => (m.scripture || []).map(v => v.reference)));
assert.deepEqual([...used].sort(), Object.keys(OG2_VERSE_SUPPORT).sort());
const requiredRefs = new Set(content.brain.requiredScripture.map(v => v.reference));
for (const [ref, { role, source, text }] of Object.entries(OG2_VERSE_SUPPORT)) {
 assert.ok(sourceText(source).some(s => s.includes(text)), `${ref}: not in ${source}: ${text}`);
 assert.equal(requiredRefs.has(ref), role === 'cited', `${ref} is ${role}`);
}

// 6. Activities: the right answers pass, one wrong answer does not, and
// practice never counts as independent evidence.
for (const move of moves.filter(m => m.interaction?.type === 'match')) {
 const placements = Object.fromEntries(move.interaction.items.map(i => [i.id, i.answer]));
 assert.equal(evaluateTeachingChoice(move, { placements }).verdict, 'strong', move.id);
 for (const item of move.interaction.items) {
  const other = move.interaction.options.find(o => o.id !== item.answer).id;
  assert.equal(evaluateTeachingChoice(move, { placements: { ...placements, [item.id]: other } }).verdict, 'weak', move.id);
 }
 assert.deepEqual(move.evidenceIds, []);
}
for (const move of moves.filter(m => m.interaction?.type === 'reasoning')) {
 const { claims, reasons, answer } = move.interaction;
 for (const c of claims) for (const r of reasons) {
  assert.equal(evaluateTeachingChoice(move, { claimId: c.id, reasonId: r.id }).verdict, c.id === answer.claim && r.id === answer.reason ? 'strong' : 'weak');
 }
 assert.deepEqual(move.evidenceIds, []);
}
assert.equal(evaluateTeachingChoice(recall, { text: 'god is a spirit and they that worship him must worship him in spirit and in truth' }).verdict, 'strong');
assert.equal(evaluateTeachingChoice(recall, { text: 'God is a Spirit' }).verdict, 'weak');
// A missed recall sends the learner back to the verse they were asked for.
const og1Recalls = classroomContentRegistry['OG.1.LESSON.18'].instructionalMoves.filter(m => m.interaction?.type === 'scripture_recall');
assert.deepEqual([...og1Recalls, recall].map(m => m.interaction.reference), ['Deuteronomy 6:4', 'Isaiah 44:6', 'John 4:24']);
for (const move of [...og1Recalls, recall]) {
 const { reference, expectedText } = move.interaction;
 const missed = evaluateTeachingChoice(move, { text: 'I do not remember' });
 const close = evaluateTeachingChoice(move, { text: expectedText.replace(/\b(LORD|last|Spirit)\b/, 'banana') });
 assert.equal(close.recallStatus, 'close', reference);
 for (const { verdict, teacherMessage } of [missed, close]) {
  assert.equal(verdict, 'weak');
  assert.deepEqual(teacherMessage.match(/[A-Z][a-z]+ \d+:\d+/g), [reference]);
 }
}

console.log(`OG.2 draft: ${moves.length} moves, ${checked} KJV quotations, all traced to the standards.`);
