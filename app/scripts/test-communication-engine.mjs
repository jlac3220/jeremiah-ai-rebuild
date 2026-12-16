// Jeremiah Communication Engine + Classroom discussion-voice prototype
// (#70 7351593099, #81 7351073609). Offline: no browser, network or paid call.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as shared from '../src/shared/voice/index.js';
import {DISCUSSION_TURN,shouldResumeAfterEnd} from '../src/shared/voice/turnTaking.js';
import {createSetupMemory,needsMicSetup} from '../src/shared/voice/micPermission.js';
import * as practiceSession from '../src/features/practice/micSession.js';
import * as practiceSetup from '../src/features/practice/micSetup.js';
import {CLASSROOM_MIC_SETUP_KEY,DISCUSSION_VOICE_SESSION_KEY,classroomMicSetup,classroomMicSetupCopy,discussionVoiceEnabled,usesDiscussionVoice} from '../src/features/classroom/classroomVoicePolicy.js';
import OG_1_LESSON from '../src/core/classroom/content/OG_1_LESSON.js';

let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('ok -',name);};
const memStore=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m};};
const src=p=>fs.readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
const base={policy:DISCUSSION_TURN,stopped:false,failed:false,ready:true,quietMs:3000,resumes:0,recordingMs:10_000,maxRecordingMs:180_000};

test('a long pause does not cut a discussion answer short: the browser ending recognition resumes it',()=>{
 assert.equal(shouldResumeAfterEnd({...base,quietMs:8000}),true);
 assert.equal(shouldResumeAfterEnd({...base,quietMs:DISCUSSION_TURN.quietLimitMs-1}),true);
 assert.ok(DISCUSSION_TURN.quietLimitMs>=15_000,'pause allowance is far longer than Practice SILENCE_END_MS (1.8 s)');
 assert.equal(DISCUSSION_TURN.manualDone,true);
});
test('the turn ends on Done/Stop, an error or denial, interruption, disable, or past its limits',()=>{
 assert.equal(shouldResumeAfterEnd({...base,stopped:true}),false,'Done/Stop ends the turn');
 assert.equal(shouldResumeAfterEnd({...base,failed:true}),false,'errors (including not-allowed) never auto-retry');
 assert.equal(shouldResumeAfterEnd({...base,ready:false}),false,'never resumes a recognizer that never captured');
 assert.equal(shouldResumeAfterEnd({...base,hidden:true}),false);
 assert.equal(shouldResumeAfterEnd({...base,disabled:true}),false);
 assert.equal(shouldResumeAfterEnd({...base,quietMs:DISCUSSION_TURN.quietLimitMs}),false,'a long silence ends the turn for review');
 assert.equal(shouldResumeAfterEnd({...base,resumes:DISCUSSION_TURN.maxResumes}),false,'bounded: cannot loop');
 assert.equal(shouldResumeAfterEnd({...base,recordingMs:180_000}),false);
});
test('without a turn policy (default, Practice, recall) nothing changes',()=>{
 assert.equal(shouldResumeAfterEnd({...base,policy:null}),false);
 assert.equal(shouldResumeAfterEnd({...base,policy:{...DISCUSSION_TURN,manualDone:false}}),false);
});

test('flag: off in production builds whatever the URL says',()=>{
 const session=memStore();
 assert.equal(discussionVoiceEnabled({search:'?discussionVoice=1',session,previewBuild:false}),false);
 assert.equal(session.m.size,0);
});
test('flag: preview needs ?discussionVoice=1; kept for the tab; =0 clears; off by default',()=>{
 const session=memStore();
 assert.equal(discussionVoiceEnabled({search:'',session,previewBuild:true}),false,'off by default in preview');
 assert.equal(discussionVoiceEnabled({search:'?discussionVoice=1',session,previewBuild:true}),true);
 assert.equal(session.getItem(DISCUSSION_VOICE_SESSION_KEY),'1');
 assert.equal(discussionVoiceEnabled({search:'',session,previewBuild:true}),true,'kept after in-app navigation');
 assert.equal(discussionVoiceEnabled({search:'?discussionVoice=0',session,previewBuild:true}),false);
 assert.equal(discussionVoiceEnabled({search:'',session,previewBuild:true}),false);
 const throwing={getItem(){throw new Error('x');},setItem(){throw new Error('x');},removeItem(){throw new Error('x');}};
 assert.equal(discussionVoiceEnabled({search:'?discussionVoice=1',session:throwing,previewBuild:true}),true);
 assert.equal(discussionVoiceEnabled({search:'',session:throwing,previewBuild:true}),false);
});
test('flag: discussion moves only; exact KJV recall keeps its existing path',()=>{
 const recall=OG_1_LESSON.instructionalMoves.filter(m=>m.assessmentRole==='memory_recall'||m.interaction?.type==='scripture_recall');
 assert.ok(recall.length>0);
 for(const m of recall)assert.equal(usesDiscussionVoice(m,true),false,m.id);
 for(const id of ['isaiah-try','shema-try']){const m=OG_1_LESSON.instructionalMoves.find(x=>x.id===id);assert.ok(m,id);assert.equal(usesDiscussionVoice(m,true),true,id);assert.equal(usesDiscussionVoice(m,false),false,id);}
});

test('setup memory: Classroom and Practice keys are separate; only completion and preference are stored',()=>{
 assert.notEqual(CLASSROOM_MIC_SETUP_KEY,practiceSetup.MIC_SETUP_KEY);
 const st=memStore();
 assert.equal(needsMicSetup({setup:classroomMicSetup.read(st)}),true);
 practiceSetup.saveMicSetup(st,'voice');
 assert.equal(needsMicSetup({setup:classroomMicSetup.read(st)}),true,'Practice setup does not skip the Classroom card');
 classroomMicSetup.save(st,'typing',new Date('2026-12-02T00:00:00Z'));
 assert.deepEqual(classroomMicSetup.read(st),{done:true,prefer:'typing',at:'2026-12-02T00:00:00.000Z'});
 assert.doesNotMatch(st.m.get(CLASSROOM_MIC_SETUP_KEY),/grant|allow|permission/i);
 assert.equal(needsMicSetup({setup:null,permission:'granted'}),false);
 assert.equal(createSetupMemory('k').read({getItem(){throw new Error('x');}}),null);
});
test('Classroom copy is about own-words explanation, not word-for-word recall; denial never invites a re-prompt',()=>{
 const c=classroomMicSetupCopy();
 assert.doesNotMatch(c.why+c.pause,/word for word|verse/i);
 assert.match(c.why,/nothing is checked until you submit it/);
 assert.match(c.pause,/Pausing to think will not end your answer/);
 assert.equal(c.blocked,null);
 assert.match(classroomMicSetupCopy({permission:'denied'}).blocked,/will not ask/);
 assert.doesNotMatch(JSON.stringify(c),/always remember|permanent/i,'no persistent-permission claim without device evidence');
});

test('Practice keeps the same helpers (moved, not changed)',()=>{
 assert.equal(practiceSession.micHelp,shared.micHelp);
 assert.equal(practiceSession.watchMicPermission,shared.watchMicPermission);
 assert.equal(practiceSetup.micPlatform,shared.micPlatform);
 assert.equal(practiceSetup.embeddedBrowser,shared.embeddedBrowser);
 assert.equal(practiceSetup.needsMicSetup,shared.needsMicSetup);
 assert.deepEqual(practiceSetup.micSetupCopy({platform:'ios-safari'}).steps,shared.MIC_SETTINGS_STEPS['ios-safari']);
 assert.match(practiceSetup.micSetupCopy({platform:'desktop'}).why,/word for word/,'Practice wording unchanged');
});

test('engine holds no doctrine, grading, recall scoring or curriculum',()=>{
 const engine=['shared/voice/index.js','shared/voice/micPermission.js','shared/voice/turnTaking.js'].map(src).join('\n').replace(/^\s*\/\/.*$/gm,'');
 assert.doesNotMatch(engine,/teacherCore|scriptureRecall|OG_1_LESSON|mastery|spacedRepetition|evaluate|fetch\(|\/api\//);
});
test('Classroom never calls /api/practice/*, records or uploads audio',()=>{
 const files=['features/classroom/OG1ResponseWorkspace.jsx','features/classroom/OG1VoiceResponse.jsx','features/classroom/useSpeechDictation.js','features/classroom/OG1MicSetupCard.jsx','features/classroom/classroomVoicePolicy.js'].map(src).join('\n').replace(/^\s*\/\/.*$/gm,'');
 assert.doesNotMatch(files,/api\/practice|persistentVoice|createWebVoiceCapture|MediaRecorder|fetch\(|XMLHttpRequest|sendBeacon/);
 assert.equal((src('features/classroom/useSpeechDictation.js').match(/getUserMedia\(/g)||[]).length,2,'no new microphone request path');
});
test('UI contract: setup card only after a tap, Done is manual, Check still submits, grading untouched',()=>{
 const ws=src('features/classroom/OG1ResponseWorkspace.jsx'),ui=src('features/classroom/OG1VoiceResponse.jsx');
 assert.match(ws,/const \[setupOpen,setSetupOpen\]=useState\(false\)/,'never shown on load');
 assert.match(ui,/if\(beforeSpeak\?\.\(\)\)return;\s*stopReadAloud\(\);/,'setup check runs inside the Speak tap, before anything starts');
 assert.match(ws,/onVoice=\{\(\)=>\{classroomMicSetup\.save\(localStore\(\),'voice'\);setSetupOpen\(false\);speech\.start\(\);\}\}/,'browser prompt only from Enable microphone');
 assert.match(ui,/discussion&&\['listening','resuming'\]\.includes\(state\)&&<button type="button" className="og2-voice-done" onClick=\{\(\)=>speech\.stop\(\)\}>Done<\/button>/,'Done stays available while a paused answer reconnects');
 assert.match(ws,/function intercept\(event\)/,'Check interception (confirm exact words) retained');
 assert.match(ws,/turn:discussion\?DISCUSSION_TURN:null/);
 assert.doesNotMatch(ws+ui,/teacherCore|evaluateTeachingChoice/,'workspace never grades');
});

console.log(`Communication Engine tests passed (${passed})`);
