import assert from 'node:assert/strict';
import { CURRICULUM_STUDIES } from '../src/core/classroom/content/curriculumContent.js';
import { getLearningDashboard } from '../src/core/classroom/learningDashboard.js';
import { practiceArt } from '../src/data/curriculum/dailyDiscovery.js';
import { courseOutline, lessonPassage, lessonTitle } from '../src/core/classroom/courseGuide.js';

const { standards } = getLearningDashboard();
const expected = 'One God: The Confession Through Scripture';
assert.equal(lessonTitle({domainId:'OG.1'}), expected);
assert.equal(lessonTitle({domainId:'OTHER', standardTitle:'Example'}), 'Example');
for (const study of CURRICULUM_STUDIES) {
  const domains = study.domains.map(domain=>({domain}));
  const titles = new Set();
  for (const {domain} of domains) {
    const entries = standards.filter(s=>s.content.domainId === domain.id);
    assert.ok(entries.length, domain.id);
    const title = lessonTitle({domainId:domain.id});
    assert.ok(title && !titles.has(title), domain.id);
    titles.add(title);
    assert.ok(entries.every(s=>lessonTitle(s.content) === title));
    assert.ok(practiceArt(lessonPassage(domain.id))?.src, domain.id);
    const rows = courseOutline(domains,domain.id).flatMap(group=>group.items);
    assert.deepEqual(rows, domains.slice(domain.number).concat(domains.slice(0,domain.number-1)));
  }
}
console.log('Course guide passed for every featured lesson, title, scene and outline.');
