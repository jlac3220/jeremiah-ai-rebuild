// Narration asset protection (assignment #81 7385780623, item 3). Offline:
// global fetch is replaced with a recorder that fails the test if called.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NARRATOR,handleNarrationApi,narrationGenerationBlocker,authoredNarrationTexts} from '../server/narrationHandler.mjs';
import {verify,gainFor} from './add-cedar-lines.mjs';
import {lessonClipUrl} from '../src/core/classroom/lessonClips.js';

const RETIRE=Date.parse('2027-01-06T00:00:00Z');

// 1. The older route is as it was. The lesson no longer asks it for anything.
assert.deepEqual([NARRATOR.model,NARRATOR.voice,NARRATOR.version,NARRATOR.speed],['gpt-4o-mini-tts','ash','jeremiah-ash-v1',0.93]);

// 2. Generation guard.
assert.equal(narrationGenerationBlocker({},RETIRE-1),null,'in service: unchanged behavior');
assert.equal(narrationGenerationBlocker({},RETIRE),'narrator_model_retired');
assert.equal(narrationGenerationBlocker({JEREMIAH_NARRATION_FROZEN:'true'},RETIRE-1),'narration_frozen');
assert.equal(narrationGenerationBlocker({JEREMIAH_NARRATION_FROZEN:'1'},RETIRE-1),null,'only the exact owner value freezes');

// 3. Handler: a cache miss while frozen serves no audio and calls no provider.
const realFetch=globalThis.fetch;const calls=[];
globalThis.fetch=async u=>{calls.push(String(u));throw new Error('provider must not be called');};
const saved={...process.env};
process.env.JEREMIAH_NARRATION_FROZEN='true';process.env.OPENAI_API_KEY='sk-test-not-real';delete process.env.VERCEL;
try{
 const res={status:null,headers:{},body:null,setHeader(k,v){this.headers[k]=v;},writeHead(s,h){this.status=s;Object.assign(this.headers,h||{});},end(b){this.body=b;}};
 const errors=[];const origErr=console.error;console.error=m=>errors.push(String(m));
 try{await handleNarrationApi({method:'GET',url:'/api/jeremiah/narration?text='+encodeURIComponent('Hear, O Israel.'),headers:{host:'localhost:5173'}},res);}
 finally{console.error=origErr;}
 assert.equal(res.status,503);
 assert.match(String(res.body),/keep reading/,'the learner keeps the on-screen text');
 assert.deepEqual(calls,[],'no provider call');
 assert.ok(errors.some(e=>e.includes('narration_frozen')),'logged with a fixed code, no text');
}finally{globalThis.fetch=realFetch;for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}

// 4. The client already degrades to captions on any narration error.
const hook=readFileSync(new URL('../src/features/classroom/useLessonNarration.js',import.meta.url),'utf8');
assert.match(hook,/audio\.onerror[\s\S]*Audio is unavailable right now/);

// 5. The lesson plays his recordings, never the older route, and never a second voice.
assert.doesNotMatch(hook,/api\/jeremiah\/narration/);
const m=JSON.parse(readFileSync(new URL('../public/practice-audio/manifest.json',import.meta.url),'utf8'));
const of=new Map(m.clips.map(c=>[c.text,'/practice-audio/'+c.file]));
const texts=authoredNarrationTexts();assert.equal(texts.lesson.length,43);
for(const t of texts.lesson)assert.equal(lessonClipUrl(t),of.get(t),t);
assert.equal(lessonClipUrl('Something nobody recorded.'),null);assert.equal(lessonClipUrl('toString'),null);
const r=verify();assert.ok(r.ok,r.problems.join('; '));

// 6. Volume: quiet lines come up, loud ones come down, and nothing clips.
const tone=a=>Int16Array.from({length:24000},(_,i)=>a*32767*Math.sin(i/9));
assert.ok(Math.abs(gainFor(tone(.05))-(gainFor(tone(.1))+6.02))<.1);assert.ok(gainFor(Int16Array.from({length:24000},(_,i)=>i===5?32000:600*Math.sin(i/9)))<0,'a peak holds it down');
assert.throws(()=>gainFor(new Int16Array(4800)),/silent/);

console.log('PASS: every lesson and Practice line plays his own recording, and nothing falls back to another voice.');
