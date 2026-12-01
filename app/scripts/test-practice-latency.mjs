// Practice with Jeremiah: "speaking" indicator timing and clip preloading.
// Owner report on 4aac5a0: "Jeremiah is speaking" showed for ~2-3 s of
// silence before the voice began. Offline tests, mocked audio, no network,
// no paid calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createAshSpeaker} from '../src/features/practice/practiceVoice.js';
import {createClipCache,CLIP_CACHE_MAX,clipUrlsFromManifest,SAME_SOUND_CLIPS} from '../src/core/practice/practiceClips.js';
import {OG1_PRACTICE_LINES} from '../src/core/practice/og1Practice.js';
import {run as runClipGenerator} from './generate-practice-clips.mjs';
import {FIXED_LINES} from '../src/core/practice/practiceLines.js';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const STATIC='/practice-audio/'+'a'.repeat(64)+'.mp3';
const STATIC2='/practice-audio/'+'b'.repeat(64)+'.mp3';

// A fake <audio> whose sound starts `delayMs` after play(): 'playing' fires
// early (as iOS can), the media clock only moves later.
function delayedAudio({delayMs=0,playingAt=0,durationMs=30,fail=false,reject=null}={}){
 const log=[];
 const a={currentTime:0,src:'',log,
  play(){
   log.push('play '+this.src);
   if(reject)return Promise.reject(Object.assign(new Error('x'),{name:reject}));
   const src=this.src;
   setTimeout(()=>{if(this.src===src)this.onplaying?.();},playingAt);
   setTimeout(()=>{
    if(this.src!==src)return;
    if(fail){this.onerror?.();return;}
    this.currentTime=0.05;this.ontimeupdate?.();
    setTimeout(()=>{if(this.src===src)this.onended?.();},durationMs);
   },delayMs);
   return Promise.resolve();
  },
  pause(){log.push('pause');},removeAttribute(){this.src='';this.currentTime=0;},load(){},
 };
 return a;
}
const clipUrls=new Map([[FIXED_LINES.exact,STATIC],[FIXED_LINES.done,STATIC2]]);

await test('indicator: "preparing" until sound begins; "speaking" only when the media clock moves (delayed playback)',async()=>{
 const shown=[];const diag=[];
 const player=delayedAudio({delayMs:120,playingAt:5});
 const p=createAshSpeaker({player,clipUrls,onPlayback:x=>shown.push(x),onDiag:x=>diag.push(x)})(FIXED_LINES.exact);
 await sleep(60);
 assert.deepEqual(shown,['preparing'],'no "speaking" while the clip is still silent, even after "playing"');
 assert.ok(diag.some(d=>d.startsWith('clip playing')),'early "playing" is logged');
 assert.equal(await p,'ended');
 assert.deepEqual(shown,['preparing','speaking','idle']);
 const audible=diag.find(d=>d.startsWith('clip audible'));
 assert.match(audible,/^clip audible \+\d+ms$/);
 assert.ok(Number(audible.match(/\+(\d+)ms/)[1])>=100,'audible onset is measured from speak()');
});

await test('failure: a clip error never shows "speaking"; the line falls back to text after a pause',async()=>{
 const shown=[];const status=[];const diag=[];
 const ac=new AbortController();
 const p=createAshSpeaker({player:delayedAudio({delayMs:10,fail:true}),clipUrls,onPlayback:x=>shown.push(x),onStatus:x=>status.push(x),onDiag:x=>diag.push(x)})(FIXED_LINES.exact,{signal:ac.signal});
 await sleep(40);ac.abort();
 assert.equal(await p,'failed');
 assert.ok(!shown.includes('speaking'));assert.equal(shown.at(-1),'idle');
 assert.deepEqual(status,['ok','unavailable'].filter(s=>status.includes(s)));
 assert.ok(diag.some(d=>d.startsWith('clip error +')));
 const blocked=[];const ac2=new AbortController();
 const p2=createAshSpeaker({player:delayedAudio({reject:'NotAllowedError'}),clipUrls,onStatus:x=>blocked.push(x),onPlayback:x=>shown.push(x)})(FIXED_LINES.exact,{signal:ac2.signal});
 await sleep(10);ac2.abort();assert.equal(await p2,'failed');assert.deepEqual(blocked,['blocked']);
});

await test('pause while preparing: stops cleanly, resolves, never shows "speaking"',async()=>{
 const shown=[];const player=delayedAudio({delayMs:200});
 const ac=new AbortController();
 const p=createAshSpeaker({player,clipUrls,onPlayback:x=>shown.push(x)})(FIXED_LINES.exact,{signal:ac.signal});
 await sleep(30);ac.abort();
 assert.equal(await p,'ended');
 await sleep(220);
 assert.deepEqual(shown,['preparing','idle']);assert.equal(player.src,'');
 // Paused while the clip is still loading into memory: play() is never called.
 const slow=createClipCache({fetcher:async()=>{await sleep(80);return {ok:true,blob:async()=>new Blob([new Uint8Array(8)],{type:'audio/mpeg'})};},makeUrl:()=>'blob:x',revokeUrl:()=>{}});
 const p2=delayedAudio();const ac2=new AbortController();
 const r=createAshSpeaker({player:p2,clipUrls,cache:slow})(FIXED_LINES.exact,{signal:ac2.signal});
 await sleep(10);ac2.abort();assert.equal(await r,'ended');await sleep(100);
 assert.deepEqual(p2.log.filter(x=>x.startsWith('play')),[]);
});

await test('text-only and muted-style lines show "text", never "speaking", and ask no server',async()=>{
 const shown=[];const player=delayedAudio();
 const ac=new AbortController();
 const p=createAshSpeaker({player,onPlayback:x=>shown.push(x),textOnly:()=>true})('Romans chapter six, verse twenty three.',{signal:ac.signal});
 await sleep(5);ac.abort();await p;
 assert.deepEqual(shown,['text','idle']);assert.deepEqual(player.log,[]);
});

await test('preload: a warmed clip plays from memory (src=mem) on the same unlocked element',async()=>{
 const fetched=[];
 const cache=createClipCache({fetcher:async u=>{fetched.push(u);return {ok:true,blob:async()=>new Blob([new Uint8Array(16)],{type:'audio/mpeg'})};},makeUrl:()=>'blob:mem-1',revokeUrl:()=>{}});
 await cache.warm([STATIC]);
 const player=delayedAudio();const diag=[];
 assert.equal(await createAshSpeaker({player,clipUrls,cache,onDiag:x=>diag.push(x)})(FIXED_LINES.exact),'ended');
 assert.deepEqual(player.log.filter(x=>x.startsWith('play')),['play blob:mem-1']);
 assert.ok(diag[0].startsWith('clip play src=mem'));
 assert.deepEqual(fetched,[STATIC],'fetched once');
});

await test('preload: an in-flight clip is awaited (not requested twice); a failed load falls back to the static URL',async()=>{
 const fetched=[];
 const cache=createClipCache({fetcher:async u=>{fetched.push(u);await sleep(30);return u===STATIC?{ok:true,blob:async()=>new Blob([new Uint8Array(4)],{type:'audio/mpeg'})}:{ok:false};},makeUrl:()=>'blob:a',revokeUrl:()=>{}});
 void cache.warm([STATIC,STATIC2]);
 const player=delayedAudio();const speak=createAshSpeaker({player,clipUrls,cache});
 await speak(FIXED_LINES.exact);await speak(FIXED_LINES.done);
 assert.deepEqual(fetched,[STATIC,STATIC2]);
 assert.deepEqual(player.log.filter(x=>x.startsWith('play')),['play blob:a','play '+STATIC2]);
});

await test('preload safety: only static content-addressed clips are ever fetched, never the narration endpoint',async()=>{
 const fetched=[];
 const cache=createClipCache({fetcher:async u=>{fetched.push(u);return {ok:true,blob:async()=>new Blob([new Uint8Array(4)])};},makeUrl:()=>'blob:z',revokeUrl:()=>{}});
 await cache.warm(['/api/jeremiah/narration?text=Hello','https://evil.example/x.mp3','/practice-audio/manifest.json','/practice-audio/../api.mp3',STATIC]);
 assert.equal(await cache.load('/api/jeremiah/narration?text=Hello'),null);
 assert.deepEqual(fetched,[STATIC]);
 // A line without a static clip goes straight to its URL; the cache is not consulted.
 const player=delayedAudio();
 await createAshSpeaker({player,clipUrls:new Map(),cache})(FIXED_LINES.exact);
 assert.equal(fetched.length,1);
});

await test('preload: warm() loads in order, one at a time; memory is bounded and evicted URLs are revoked',async()=>{
 let active=0,maxActive=0;const order=[];const revoked=[];let n=0;
 const urls=Array.from({length:CLIP_CACHE_MAX+3},(_,i)=>'/practice-audio/'+String(i).padStart(64,'0')+'.mp3');
 const cache=createClipCache({fetcher:async u=>{active++;maxActive=Math.max(maxActive,active);order.push(u);await sleep(1);active--;return {ok:true,blob:async()=>new Blob([new Uint8Array(2)],{type:'audio/mpeg'})};},makeUrl:()=>'blob:'+(n++),revokeUrl:u=>revoked.push(u)});
 await cache.warm(urls.slice(0,CLIP_CACHE_MAX));
 assert.equal(maxActive,1);assert.deepEqual(order,urls.slice(0,CLIP_CACHE_MAX));
 await cache.warm(urls.slice(CLIP_CACHE_MAX));
 assert.equal(revoked.length,3,'oldest entries released');
 assert.equal(cache.peek(urls[0]),null);assert.ok(cache.peek(urls.at(-1)));
 cache.clear();assert.equal(revoked.length,3+CLIP_CACHE_MAX);
});

await test('timing trace carries event names and ms only, never words',async()=>{
 const diag=[];
 await createAshSpeaker({player:delayedAudio({delayMs:5}),clipUrls,onDiag:x=>diag.push(x)})(FIXED_LINES.exact);
 for(const d of diag)assert.match(d,/^clip (play src=(mem|net)|playing|audible|ended|error) \+\d+ms$/);
});

await test('Vercel: authored clips are cached as immutable (content-addressed names); the manifest is not',()=>{
 const v=JSON.parse(fs.readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const rule=v.headers.find(h=>h.source==='/practice-audio/(.*).mp3');
 assert.ok(rule);assert.equal(rule.headers[0].value,'public, max-age=31536000, immutable');
 assert.equal(v.headers.length,1,'nothing else changes caching');
 const page=fs.readFileSync(new URL('../src/features/practice/PracticeWithJeremiah.jsx',import.meta.url),'utf8');
 assert.ok(page.includes("playback==='speaking'?'speaking':'preparing'"),'the stage says "speaking" only once sound has begun');
});

await test('every OG.1 practice line, including the welcome, has a static Ash clip (no narration round trip, no paid call)',async()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('../public/practice-audio/manifest.json',import.meta.url),'utf8'));
 const urls=clipUrlsFromManifest(manifest,OG1_PRACTICE_LINES);
 assert.equal(urls.size,OG1_PRACTICE_LINES.length);
 assert.ok(urls.get(FIXED_LINES.welcome),'welcome is served from /practice-audio/');
 // Only the one documented spelling alias, and both spellings differ only in practice/practise.
 assert.deepEqual(Object.keys(SAME_SOUND_CLIPS),[FIXED_LINES.welcome]);
 assert.equal(SAME_SOUND_CLIPS[FIXED_LINES.welcome],FIXED_LINES.welcome.replace('practice','practise'));
 // An alias never serves a line outside the allow list.
 assert.equal(clipUrlsFromManifest(manifest,[]).size,0);
 const quiet=()=>{};
 const dry=await runClipGenerator([],{log:quiet});
 assert.equal(dry.todo,0,'nothing to generate: the dry run plans no paid call');
 assert.equal((await runClipGenerator(['--verify'],{log:quiet})).ok,true);
});

console.log(`\n${passed} practice latency tests passed (offline, mocked audio, no paid calls).`);
