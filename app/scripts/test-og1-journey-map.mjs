import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import content from '../src/core/classroom/content/OG_1_LESSON.js';
import {getOG1LessonLocation} from '../src/core/classroom/og1LessonLocation.js';
import {OG1_SCENE_NARRATION} from '../src/core/classroom/og1NarrationManifest.js';
import {isAllowedNarrationText} from '../server/narrationHandler.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const journey=read('../src/features/classroom/OG1JourneyMap.jsx');
const player=read('../src/features/classroom/OG1LessonPlayer.jsx');
const destinations=read('../src/features/classroom/JourneyDestinations.jsx');
const narrator=read('../server/narrationHandler.mjs');
assert.ok(narrator.includes('OG1_AUTHORED_NARRATION_TEXTS'),'Speech endpoint must use the shared authored manifest');
assert.ok(player.includes('OG1_SCENE_NARRATION.witnessCards'),'Automatic narrator must use the shared witness texts');
for(const phrase of ['Moses calls Israel to hear','The LORD declares that no other God','Jesus reaffirms the confession','Paul carries the confession']){
 assert.ok(destinations.includes(phrase),'Spoken witness lacks commentary: '+phrase);
 const lines=OG1_SCENE_NARRATION.witnessCards.filter(line=>line.includes(phrase));
 assert.equal(lines.length,1,'Every witness must have exactly one matching spoken script: '+phrase);
 assert.ok(isAllowedNarrationText(lines[0]),'Speech endpoint must authorize narrated commentary: '+phrase);
}

assert.equal((destinations.match(/commentary:'/g)||[]).length,4,'Every witness needs authored commentary');
assert.ok(destinations.includes('ogj-witness-commentary'),'Commentary displayed beneath Scripture and reference');
const css=read('../src/features/classroom/OG1JourneyMap.css');
const chapters=[
 ['shema','The Shema','DEUTERONOMY 6:4'],
 ['isaiah','Isaiah’s Witness','ISAIAH 43'],
 ['continuity','Jesus and the Apostles','MARK 12'],
 ['distinction','Understanding the Difference','JOHN 1'],
 ['devotion','Knowing Him. Loving Him.','DEUTERONOMY 6:4']
];
assert.equal(content.lessonChapters.length,5,'Roadmap must remain aligned with five OG.1 standards');
assert.ok(content.instructionalMoves.some(m=>m.id==='learn'));
for(const [id,title,ref] of chapters){
 assert.ok(journey.includes("id:'"+id+"'"),'Missing chapter '+id);
 assert.ok(journey.includes("title:'"+title+"'"),'Missing chapter title '+title);
 assert.ok(journey.includes(ref),'Missing source reference '+ref);
}
assert.ok(journey.includes("activeChapter>=6"),'Exam is a distinct final destination');
assert.ok(journey.includes("position<activeChapter?'COVERED'"),'Do not equate past chapters with mastery');
assert.ok(journey.includes("This is a focused investigation"),'Doctrinal comparison must not become narrative bridge');
assert.ok(journey.includes("Return to the Shema"),'Devotion must return to the Shema');
assert.ok(!player.includes("if(move.id==='learn')moments.push({kind:'roadmap'"),'Journey should be a notice, not a slide');
const encounter=player.indexOf("if(move.scripture?.length)moments.push({kind:'read'");
const roadmap=player.indexOf('const discovery=DISCOVERIES[move.id]');
const discovery=player.indexOf("const discovery=DISCOVERIES[move.id]");
assert.ok(encounter>0&&encounter<discovery,'Intro → witness sequence');
assert.ok(player.includes('ogp-mini-timeline'),'Slim five-stop timeline is rendered');
assert.ok(player.includes('YOUR JOURNEY'),'The numbers have a visible meaning');
assert.match(getOG1LessonLocation(content,content.instructionalMoves.find(m=>m.id==='learn')).next,/Chapter 1.*Shema/,'Opening directs to first chapter');
assert.match(getOG1LessonLocation(content,content.instructionalMoves.find(m=>m.id==='shema-defend')).next,/Chapter 2.*Isaiah/,'Next chapter derives from the authored graph');
assert.ok(player.includes('Chapter ${chapterNumber} · ${CHAPTER_NAMES[chapterNumber-1]}'),'Current chapter is named in title');
assert.ok(player.includes('aria-current={!finish&&chapterNumber===i+1'), 'Current chapter is accessible');
assert.ok(player.includes("!['identity','return','mission','roadmap','doctrine-summary'].includes(current.kind)&&!current.kind?.startsWith('shema-')"),'Special scenes own their headings; avoid duplicate chapter/scene titles');
assert.ok(!player.includes('aria-controls="og1-journey-recap"'),'No optional journey toggle is required');
for(const x of ['aria-current','UP NEXT','10-question exit exam']){
 assert.ok(journey.includes(x),'Map missing accessible signpost '+x);
}
assert.ok(player.includes('ogp-compact-header'),'Single compact title and timeline remain in lesson flow');
assert.ok(!player.includes('AI-generated narration · Ash on every device'),'No narrator disclaimer in the lesson header');
assert.ok(!player.includes('<OG1JourneyLocation'),'Large journey card should be removed');
assert.ok(journey.includes('og1-journey--minimal'),'Compact chapter map must render');
assert.ok(journey.includes('og1-journey-minimal-list'),'Five-stop list required');
assert.ok(!journey.includes('item.summary}'),'Avoid paragraphs inside chapter list');
assert.ok(css.includes('.og1-journey-minimal-item'),'Compact spacing required');
assert.ok(css.includes('@media(max-width:680px)'), 'Mobile roadmap required');
assert.ok(css.includes('prefers-reduced-motion'), 'Reduced motion required');
console.log('PASS OG.1 journey: intro-first roadmap, all chapters, context-aware current/next, exit exam and responsive layout.');
