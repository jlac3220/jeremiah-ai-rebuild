import assert from 'node:assert/strict';
import fs from 'node:fs';
import {compareScriptureRecall,normalizeRecall} from '../src/core/classroom/scriptureRecall.js';
import {evaluateTeachingChoice} from '../src/core/classroom/teacherLedEngine.js';
import {detectSpeechMode,joinDictation} from '../src/features/classroom/useSpeechDictation.js';
import {rateOG1Lesson} from '../src/core/classroom/og1LessonRating.js';
import OG_1_LESSON from '../src/core/classroom/content/OG_1_LESSON.js';
const ratingContent={standardId:'OG.1.LESSON.18',coveredStandards:[{id:'OG.1.1.18'}],instructionalMoves:[{id:'shema-try',type:'free_response',standardIds:['OG.1.1.18']}]};

const recallMove=OG_1_LESSON.instructionalMoves.find(m=>m.interaction?.type==='scripture_recall');
assert.ok(recallMove,'OG.1 has a KJV recall move');
const kjv=recallMove.interaction.expectedText;
const check=text=>evaluateTeachingChoice(recallMove,{text});

// Exact KJV and formatting differences still pass.
assert.equal(check(kjv).verdict,'strong');
assert.equal(check('hear o israel the lord our god is one lord').verdict,'strong');
// Dictation sound-alikes are not recall failures.
assert.equal(check('Here, oh Israel, the Lord our God is one Lord.').verdict,'strong','here/oh dictation slips must not fail a correct recall');
assert.equal(check('Hear O Isreal the Lord our God is 1 Lord').verdict,'strong','Isreal and the numeral 1 are transcription spellings');
assert.deepEqual(normalizeRecall("Lord’s"),['lords']);
// Changed meaning still fails, even by one word.
for(const wrong of ['Hear O Israel the Lord our God is a Lord','Hear O Israel the Lord our God is Lord','Hear O Israel the Lord our Gods are one Lord']){
 const result=check(wrong);
 assert.equal(result.verdict,'weak',wrong);
 assert.deepEqual(result.evidenceObserved,[],'Failed recall grants no evidence');
}
// A one-word near miss is labelled close with a visible difference, but is not verified recall.
const close=check('Hear Israel the Lord our God is one Lord');
assert.equal(close.verdict,'weak');
assert.equal(close.recallStatus,'close');
assert.deepEqual(close.recallDifferences,[{type:'missing',expected:'o'}]);
assert.match(close.teacherMessage,/check the transcript/);
assert.equal(check('').recallStatus,'empty');
assert.equal(compareScriptureRecall(kjv,'The Lord is my shepherd').status,'different');

// Dictated text appends to an existing draft so learners can pause and resume.
assert.equal(joinDictation('','one god'),'One god');
assert.equal(joinDictation('First thought.  ','second thought'),'First thought. second thought');
assert.equal(joinDictation('Kept','   '),'Kept');

// Without on-device recognition or owner opt-in, voice falls back to keyboard dictation (no new audio transfer).
assert.equal(await detectSpeechMode(),'keyboard');
globalThis.window={webkitSpeechRecognition:class{}};
assert.equal(await detectSpeechMode(),'keyboard','Vendor speech service stays off without owner approval');
assert.equal(await detectSpeechMode({allowBrowserService:true}),'browser-service');
globalThis.window={SpeechRecognition:class{static async available(){return 'available';}}};
assert.equal(await detectSpeechMode(),'on-device');
globalThis.window={SpeechRecognition:class{static async available(){return 'downloadable';}}};
assert.equal(await detectSpeechMode(),'keyboard','A model that is not installed is not used or downloaded silently');
delete globalThis.window;

// A grader outage is "not yet determined", never a low level.
const outage=rateOG1Lesson(ratingContent,{teacherHistory:[{moveId:'shema-try',verdict:'unscored',source:'service-unavailable'}],experience:{}});
assert.equal(outage.standards[0].levelDetermined,false);
assert.equal(outage.standards[0].displayLabel,'Level not yet determined');
assert.equal(outage.levelDetermined,false);
assert.match(outage.pendingMessage,/not a judgement/);
const assessed=rateOG1Lesson(ratingContent,{teacherHistory:[{moveId:'shema-try',verdict:'strong',source:'openai'}],experience:{}});
assert.equal(assessed.standards[0].levelDetermined,true);
assert.match(assessed.standards[0].displayLabel,/^Level \d · /);
const empty=rateOG1Lesson(ratingContent,{teacherHistory:[],experience:{}});
assert.equal(empty.levelDetermined,true,'No attempt is limited evidence, not a pending assessment');

// UI contract: prominent voice control, single editable textbox, accessible status.
const ui=fs.readFileSync(new URL('../src/features/classroom/OG1VoiceResponse.jsx',import.meta.url),'utf8');
const workspace=fs.readFileSync(new URL('../src/features/classroom/OG1ResponseWorkspace.jsx',import.meta.url),'utf8');
assert.ok(ui.includes('Speak your answer')&&ui.includes('aria-live="polite"')&&ui.includes('aria-pressed'));
assert.ok(ui.includes('Read my answer back to me'));
assert.ok(workspace.includes('<OG1VoiceResponse')&&(workspace.match(/<textarea/g)||[]).length===1,'Transcript lands in the one editable textbox');
assert.ok(!/MediaRecorder|getUserMedia|fetch\(/.test(ui+fs.readFileSync(new URL('../src/features/classroom/useSpeechDictation.js',import.meta.url),'utf8')),'No audio is recorded or uploaded by Jeremiah');
console.log('OG.1 voice response tests passed');
