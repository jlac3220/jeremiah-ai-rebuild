// The Jeremiah flame in the bottom menu (owner, Dec 13 2026): offline checks
// for moving around the whole app by voice and the Profile on/off switch.
import assert from 'node:assert/strict';
import {parseGoTo,parseReadingReference,markAutostart,takeAutostart,GO_TO_TARGETS,AUTOSTART_KEY} from '../src/features/live/liveNavigation.js';
import {GO_TO_TOOL,GO_TO_TARGETS as SERVER_TARGETS,VOICE_INSTRUCTIONS,brainInstructions} from '../server/liveTalkHandler.mjs';
import {voiceFlameOn,VOICE_FLAME_KEY} from '../src/features/live/liveVoiceStore.js';
import {CORE,FOCUS_NAMES,voiceInstructions,mindInstructions} from '../server/jeremiahMind.mjs';
import {PRACTICE_VOICE_INSTRUCTIONS,practiceBrainInstructions} from '../server/liveTalkHandler.mjs';

const mem=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const args=(target,reference='',question='')=>JSON.stringify({target,reference,question});
let passed=0;const ok=(n,f)=>{f();passed++;console.log('ok - '+n);};

ok('the app places are on both sides of the go_to tool, in the strict schema',()=>{
 for(const t of ['home','lessons','my_lesson','read_bible','progress','profile'])assert.ok(GO_TO_TARGETS.includes(t),t);
 assert.deepEqual([...GO_TO_TARGETS],[...SERVER_TARGETS]);
 assert.deepEqual(GO_TO_TOOL.parameters.properties.target.enum,[...GO_TO_TARGETS]);
});
ok('the voice delegates moving around; the brain knows the new places',()=>{
 assert.match(VOICE_INSTRUCTIONS,/MOVING AROUND THE APP/);
 const b=brainInstructions([]);
 assert.match(b,/read_bible/);assert.match(b,/start or continue their lesson/);
});
ok('reading a chapter: spoken references, ordinals, number words; unknown books and chapters refused',()=>{
 assert.deepEqual(parseReadingReference('acts chapter two'),{book:'Acts',chapter:2,verse:null,reference:'Acts 2'});
 assert.equal(parseReadingReference('First John 3').reference,'1 John 3');
 assert.equal(parseReadingReference('John 3:16').reference,'John 3:16');
 assert.equal(parseReadingReference('psalm 23').reference,'Psalms 23');
 assert.equal(parseReadingReference('Hezekiah 2'),null);
 assert.equal(parseReadingReference('Acts 99'),null);
});
ok('go_to: app places carry a hash and a confirmation; a lesson ends the call',()=>{
 const r=parseGoTo(args('read_bible','acts 2'));
 assert.equal(r.hash,'bibleSupport');assert.equal(r.say,'Opening Acts 2.');assert.equal(r.reading.chapter,2);
 const l=parseGoTo(args('my_lesson'));
 assert.equal(l.hash,'lesson');assert.equal(l.endsCall,true);
 assert.equal(parseGoTo(args('home')).hash,'home');
 assert.equal(parseGoTo(args('read_bible','nowhere 5')),null);
 // One Practice (owner, Dec 22 2026): every Practice place opens the Practice
 // page, never the older Live screen, and ends the call to free the microphone.
 for(const t of ['practice_home','review','keep_learning','learn_new','todays_verse','lesson_verses','my_verses']){const g=parseGoTo(args(t));assert.deepEqual([g.hash,g.endsCall,g.route],['practice',true,undefined],t);}
 const p=parseGoTo(args('passage','Acts 2:38'));
 assert.equal(p.hash,'practice');assert.equal(p.endsCall,true);assert.equal(p.passage.chapter,2);
});
ok('handing a call to Practice: autostart only right after the move, once',()=>{
 const s=mem(),t=Date.parse('2026-12-13T20:00:00Z');
 markAutostart(s,t);assert.equal(takeAutostart(s,t+3000),true);assert.equal(takeAutostart(s,t+3000),false);
 markAutostart(s,t);assert.equal(takeAutostart(s,t+60000),false,'stale');
 assert.equal(s.getItem(AUTOSTART_KEY),null);
});
ok('the flame: preview builds only; on unless switched off in Profile',()=>{
 const s=mem();
 assert.equal(voiceFlameOn(s,false),false,'never in production');
 assert.equal(voiceFlameOn(s,true),true);
 s.setItem(VOICE_FLAME_KEY,'off');assert.equal(voiceFlameOn(s,true),false);
});
ok('a standard teaches its claim; its passages and events are evidence, not subjects (owner, Dec 13: creation vs evolution)',()=>{
 const b=brainInstructions([]);
 assert.match(b,/WHAT A STANDARD TEACHES/);
 assert.match(b,/passages = evidence it uses, not subjects it teaches/);
 assert.doesNotMatch(b,/Creation and evolution aren/);
});
ok('one Jeremiah (owner, Dec 13): every area starts from the same core; only the focus differs',()=>{
 for(const f of FOCUS_NAMES){
  assert.ok(voiceInstructions(f).startsWith(CORE.voice.join('\n')),'voice core first: '+f);
  assert.ok(mindInstructions(f).startsWith(CORE.brain.join('\n')),'mind core first: '+f);
  assert.match(mindInstructions(f),/FOCUS: /);
 }
 // A core rule reaches every area at once, Practice included.
 for(const text of [VOICE_INSTRUCTIONS,PRACTICE_VOICE_INSTRUCTIONS])for(const rule of [/SCRIPTURE ONLY FROM YOUR BACKEND/,/BACKGROUND VOICES/,/SAFETY:/,/ONE JEREMIAH/])assert.match(text,rule);
 for(const text of [brainInstructions([]),practiceBrainInstructions()])for(const rule of [/WHAT A STANDARD TEACHES/,/PARTLY COVERED/,/Apostolic Oneness Pentecostal/,/MOVING AROUND/])assert.match(text,rule);
});
console.log(`Live voice checks passed (${passed})`);
