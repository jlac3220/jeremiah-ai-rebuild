import assert from 'node:assert/strict';
import fs from 'node:fs';
import {compareScriptureRecall,normalizeRecall} from '../src/core/classroom/scriptureRecall.js';
import {evaluateTeachingChoice} from '../src/core/classroom/teacherLedEngine.js';
import {detectSpeechMode,deviceOptedIn,joinDictation,probeOnDevice,setDeviceOptIn,testLinkRequested,transcriptFromResults} from '../src/features/classroom/useSpeechDictation.js';
import {limitWords} from '../src/features/classroom/useSpeechDictation.js';
import {findRepeatedRuns,removeRepeatedRun,removeTake,reviewFlags} from '../src/features/classroom/voiceTranscriptReview.js';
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
assert.equal(await detectSpeechMode(),'keyboard','Vendor speech service (iPhone Safari) stays off without owner approval');
assert.equal(await detectSpeechMode({allowBrowserService:true}),'browser-service');
let probes=0;
globalThis.window={SpeechRecognition:class{static async available(){probes++;return 'available';}}};
assert.equal(await detectSpeechMode(),'on-device-unknown','Page load never probes for an on-device model');
assert.equal(probes,0);
assert.equal(await detectSpeechMode({probe:true}),'on-device');
assert.equal(await probeOnDevice(),true);
globalThis.window={SpeechRecognition:class{static async available(){return 'downloadable';}}};
assert.equal(await detectSpeechMode({probe:true}),'keyboard','A model that is not installed is not used or downloaded silently');
globalThis.window={SpeechRecognition:class{static async available(){throw new Error('x');}}};
assert.equal(await probeOnDevice(),false);
// Owner test link only offers the opt-in; it never enables speech by itself.
assert.equal(testLinkRequested('?voice-test=browser'),true);
assert.equal(testLinkRequested('?voice-test=1'),false);
assert.equal(testLinkRequested(''),false);
const store=new Map();
globalThis.window={webkitSpeechRecognition:class{},localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)}};
assert.equal(deviceOptedIn(),false);assert.equal(await detectSpeechMode(),'keyboard');
setDeviceOptIn(true);assert.equal(deviceOptedIn(),true);assert.equal(await detectSpeechMode(),'browser-service','Owner opted this device in');
setDeviceOptIn(false);assert.equal(await detectSpeechMode(),'keyboard');
globalThis.window={get localStorage(){throw new Error('blocked');}};
assert.equal(deviceOptedIn(),false,'Blocked storage is treated as not opted in');
// iPhone Safari re-delivers earlier final results; the transcript is rebuilt, not appended.
const r=(t,f)=>Object.assign([{transcript:t}],{isFinal:f});
assert.deepEqual(transcriptFromResults([r('Hear O Israel',true),r(' the Lord',true),r('our',false)]),{finalText:'Hear O Israel the Lord',pending:'our'});
assert.deepEqual(transcriptFromResults([r('one',true),r('Lord',true)]),{finalText:'one Lord',pending:''});
assert.deepEqual(transcriptFromResults([]),{finalText:'',pending:''});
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

// Trailing speech: after Stop, late results may revise shown words but not add new ones.
assert.equal(limitWords('Hear O Israel the TV is loud',3),'Hear O Israel');
assert.equal(limitWords('a b',null),'a b');
// Review aids flag, never fix silently, and never see the expected answer.
const twice='Hear O Israel the Lord our God is one Lord Hear O Israel the Lord our God is one Lord';
assert.equal(findRepeatedRuns(twice).length,1,'A second recitation is flagged');
assert.equal(removeRepeatedRun(twice,findRepeatedRuns(twice)[0]),'Hear O Israel the Lord our God is one Lord');
assert.deepEqual(reviewFlags('Hear O Israel the Lord our God is one Lord'),[],'A clean answer has no flags');
assert.ok(reviewFlags('The the Lord is one').some(f=>f.type==='stutter'));
assert.ok(reviewFlags('Hear O Israel, sorry, let me start again. Hear O Israel').some(f=>f.type==='self-correction'));
assert.deepEqual(reviewFlags('one Lord one Lord').map(f=>f.type),[],'Two-word phrases are normal speech, not flagged');
const review=fs.readFileSync(new URL('../src/features/classroom/voiceTranscriptReview.js',import.meta.url),'utf8');
assert.ok(!/OG_1_LESSON|expectedText|scriptureRecall|fetch\(/.test(review),'Cleanup never uses the expected answer or the network');
// Removing a take restores exactly the earlier words; edits after it are not guessed at.
const take={before:'My first point.',after:'My first point. and the TV said hello'};
assert.equal(removeTake(take.after,take),'My first point.');
assert.equal(removeTake('Edited  and the TV said hello ',take),'Edited');
assert.equal(removeTake('Completely rewritten',take),null);

// UI contract: prominent voice control, single editable textbox, accessible status.
const ui=fs.readFileSync(new URL('../src/features/classroom/OG1VoiceResponse.jsx',import.meta.url),'utf8');
const workspace=fs.readFileSync(new URL('../src/features/classroom/OG1ResponseWorkspace.jsx',import.meta.url),'utf8');
assert.ok(ui.includes('Speak your answer')&&ui.includes('aria-live="polite"')&&ui.includes('aria-pressed'));
const reviewUi=fs.readFileSync(new URL('../src/features/classroom/OG1VoiceReview.jsx',import.meta.url),'utf8');
assert.ok(reviewUi.includes('Read my answer back to me'),'Read-back kept, under More options');
assert.ok(ui.includes('data-phase')&&ui.includes('Getting the microphone ready'),'Listening is shown only after the recognizer is ready');
assert.ok(workspace.includes('<OG1VoiceResponse')&&(workspace.match(/<textarea/g)||[]).length===1,'Transcript lands in the one editable textbox');
const hook=fs.readFileSync(new URL('../src/features/classroom/useSpeechDictation.js',import.meta.url),'utf8');
assert.ok(!/MediaRecorder|fetch\(|XMLHttpRequest|sendBeacon/.test(ui+workspace+hook),'No audio is recorded or uploaded by Jeremiah');
// getUserMedia appears twice, each releasing its tracks at once: (1) a diagnostic after a failure, only with
// permission already granted; (2) the explicit permission step on the learner's tap, before any recognizer exists,
// only when the microphone is not yet known to be granted on this page (owner iPhone report, Nov 30 2026).
assert.equal((hook.match(/getUserMedia\(/g)||[]).length,2);
assert.ok(/pageMicGranted\|\|!microphoneCapability\(\)\.media\)return false;[\s\S]{0,200}getUserMedia\(\{audio:true\}\);\s*stream\.getTracks\(\)\.forEach\(track=>track\.stop\(\)\)/.test(hook),'Permission step asks only when needed and never keeps the stream');
assert.ok(/microphonePermission\(\)!=='granted'[\s\S]{0,200}getUserMedia\(\{audio:true\}\);stream\.getTracks\(\)\.forEach\(track=>track\.stop\(\)\)/.test(hook),'Diagnostic never prompts and never keeps the stream');
assert.ok(!/enumerateDevices/.test(ui+workspace+hook),'Device lists are not used to decide (inconclusive before permission)');
// Voice-first, never voice-only.
assert.ok(ui.includes('I’d rather type')&&ui.includes('Use my voice instead')&&ui.includes('Try voice again'));
assert.ok(/stopAndFlush\(\);setInputMode\('type'\)/.test(workspace),'Switching to typing finishes the recording first, keeping words');

// Microphone failures are named and every one hands over to typing.
const v=await import('../src/features/classroom/useSpeechDictation.js');
assert.equal(v.classifyMediaError('NotAllowedError'),'denied');
assert.equal(v.classifyMediaError('SecurityError'),'denied');
assert.equal(v.classifyMediaError('NotFoundError'),'missing');
assert.equal(v.classifyMediaError('OverconstrainedError'),'missing');
assert.equal(v.classifyMediaError('NotReadableError'),'busy');
assert.equal(v.classifyMediaError('AbortError'),'busy');
assert.equal(v.classifyMediaError('TypeError'),'unsupported');
assert.equal(v.classifyMediaError('Weird'),'failed');
assert.equal(v.classifyRecognitionError('no-speech'),null);
assert.equal(v.classifyRecognitionError('aborted'),null);
assert.equal(v.classifyRecognitionError('not-allowed'),'denied');
assert.equal(v.classifyRecognitionError('service-not-allowed'),'denied');
assert.equal(v.classifyRecognitionError('audio-capture'),'missing');
assert.equal(v.classifyRecognitionError('language-not-supported'),'unsupported');
assert.equal(v.classifyRecognitionError('network'),'failed');
for(const kind of ['denied','missing','busy','unsupported','failed'])assert.match(v.MIC_ISSUE_MESSAGES[kind],/type/,kind+' message points to typing');
for(const kind of ['denied','missing','busy','failed'])assert.match(v.MIC_ISSUE_MESSAGES[kind],/kept/,kind+' message says words are kept');
console.log('OG.1 voice response tests passed');
