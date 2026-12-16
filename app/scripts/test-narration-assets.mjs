// Narration asset protection (assignment #81 7385780623, item 3). Offline:
// global fetch is replaced with a recorder that fails the test if called.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NARRATOR,handleNarrationApi,narrationGenerationBlocker,narrationCacheKey,authoredNarrationTexts} from '../server/narrationHandler.mjs';
import {clipKey} from './generate-practice-clips.mjs';
import {buildFreezeManifest,blobInventory,OUT_FILE} from './narration-freeze-manifest.mjs';

const RETIRE=Date.parse('2027-01-06T00:00:00Z');

// 1. No forced re-voice: the narrator identity is unchanged.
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

// 5. Freeze manifest: complete, keyed exactly like the cache and the committed clips.
const texts=authoredNarrationTexts();
const m=buildFreezeManifest({hasLocal:()=>false});
assert.equal(m.totals.lesson,43,'43 classroom lines (JP-08 reports 43 classroom Blob objects)');
assert.equal(m.totals.practice,116);
assert.equal(m.totals.committedClips,116,'every Practice line has a committed clip');
for(const t of [...texts.lesson,...texts.practice])assert.ok(m.entries.some(e=>e.key===narrationCacheKey(t)),'manifest covers '+t.slice(0,40));
for(const e of m.entries)assert.equal(e.key,clipKey(e.text),'same key as generate-practice-clips');
assert.equal(new Set(m.entries.map(e=>e.key)).size,m.entries.length);

// 6. The committed manifest matches the current allowlist (drift check).
const committed=JSON.parse(readFileSync(OUT_FILE,'utf8'));
const strip=x=>x.entries.map(({localCache,...e})=>e);
assert.deepEqual(strip(committed),strip(m),'docs/evidence/narration-freeze/manifest.json is stale: run node scripts/narration-freeze-manifest.mjs --write');
assert.deepEqual(committed.narrator,m.narrator);

// 7. Blob inventory is read-only and tolerant of errors (owner-run).
const inv=await blobInventory({entries:m.entries.slice(0,3)},async p=>{if(p.endsWith(m.entries[1].key+'.mp3'))return false;if(p.endsWith(m.entries[2].key+'.mp3'))throw new Error('x');return true;});
assert.deepEqual([inv.present,inv.missing.length,inv.unknown],[1,1,1]);

console.log('PASS: narration assets are frozen-safe: no re-voice, cache-miss captions-only fallback, complete freeze manifest.');
