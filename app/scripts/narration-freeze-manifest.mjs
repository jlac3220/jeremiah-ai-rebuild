#!/usr/bin/env node
// Narration freeze manifest (assignment #81 7385780623, item 3; JP-08).
//
//   node scripts/narration-freeze-manifest.mjs            # offline report (default)
//   node scripts/narration-freeze-manifest.mjs --write    # also write docs/evidence/narration-freeze/manifest.json
//   node scripts/narration-freeze-manifest.mjs --blob     # OWNER-RUN ONLY: read-only existence check
//                                                         # of each key in private Vercel Blob
//
// Lists EVERY narration string the shipped app can request (the server
// allowlist) with its cache key, so the Ash narration can be frozen before
// gpt-4o-mini-tts retires (2027-01-06, documentation-cited, unverified by
// Claude). Default mode is offline: no network, no provider call, no Blob
// access, and nothing is generated or re-voiced.
//
// --blob needs BLOB_READ_WRITE_TOKEN in the environment and @vercel/blob
// installed. It only READS (no put, no delete, no overwrite) and prints
// present/missing per key. It was NOT run by Claude: the private store is
// outside the build sandbox. The 43 classroom objects in JP-08 are expected
// to match `lesson` keys present in Blob.
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {NARRATOR,authoredNarrationTexts,narrationCacheKey} from '../server/narrationHandler.mjs';
import {MODEL_RETIREMENTS} from '../server/modelRetirement.mjs';
import {SAME_SOUND_CLIPS} from '../src/core/practice/practiceClips.js';

const here=path.dirname(fileURLToPath(import.meta.url));
const APP=path.join(here,'..');
export const PRACTICE_DIR=path.join(APP,'public','practice-audio');
export const LOCAL_CACHE_DIR=path.join(APP,'.cache','narration');
export const OUT_FILE=path.join(APP,'..','docs','evidence','narration-freeze','manifest.json');
const sha256=s=>createHash('sha256').update(s).digest('hex');

export function practiceManifest(dir=PRACTICE_DIR){
 try{return JSON.parse(readFileSync(path.join(dir,'manifest.json'),'utf8'));}catch{return null;}
}

// Pure: build the manifest from texts and presence probes.
export function buildFreezeManifest({texts=authoredNarrationTexts(),practice=practiceManifest(),hasLocal=key=>existsSync(path.join(LOCAL_CACHE_DIR,key+'.mp3')),hasCommitted=key=>existsSync(path.join(PRACTICE_DIR,key+'.mp3'))}={}){
 const practiceFiles=new Set((practice?.clips||[]).map(c=>c.file));
 const entries=[];const seen=new Set();
 for(const [kind,list] of [['lesson',texts.lesson],['practice',texts.practice]]){
  for(const text of list){
   const key=narrationCacheKey(text);
   if(seen.has(key))continue;seen.add(key);
   // Practice plays a same-sounding recorded clip for spelling variants.
   const clipKey=kind==='practice'&&SAME_SOUND_CLIPS[text]?narrationCacheKey(SAME_SOUND_CLIPS[text]):key;
   entries.push({kind,key,blobPath:'jeremiah-audio/'+key+'.mp3',chars:text.length,textSha256:sha256(text),text,
    ...(clipKey!==key?{sameSoundClip:clipKey}:{}),
    committedClip:practiceFiles.has(clipKey+'.mp3')&&hasCommitted(clipKey),localCache:hasLocal(key)});
  }
 }
 entries.sort((a,b)=>a.kind.localeCompare(b.kind)||a.key.localeCompare(b.key));
 const retirement=MODEL_RETIREMENTS[NARRATOR.model]||null;
 return {
  schema:'jeremiah-narration-freeze-v1',
  narrator:{model:NARRATOR.model,voice:NARRATOR.voice,speed:NARRATOR.speed,version:NARRATOR.version,instructionsSha256:sha256(NARRATOR.instructions)},
  retirement,
  policy:'Freeze, do not re-voice. A cache miss after retirement or freeze serves captions only (narrationGenerationBlocker). Re-voicing in another voice or model is a separate owner decision with its own budget.',
  totals:{entries:entries.length,lesson:entries.filter(e=>e.kind==='lesson').length,practice:entries.filter(e=>e.kind==='practice').length,
   chars:entries.reduce((n,e)=>n+e.chars,0),committedClips:entries.filter(e=>e.committedClip).length,localCache:entries.filter(e=>e.localCache).length},
  entries,
 };
}

// Owner-run, read-only. `exists(blobPath)` -> boolean.
export async function blobInventory(manifest,exists){
 const out=[];
 for(const e of manifest.entries){let present=null;try{present=Boolean(await exists(e.blobPath));}catch{present=null;}out.push({kind:e.kind,key:e.key,present});}
 return {present:out.filter(x=>x.present===true).length,missing:out.filter(x=>x.present===false).map(x=>x.kind+':'+x.key),unknown:out.filter(x=>x.present===null).length};
}

const isMain=process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href;
if(isMain){
 const args=new Set(process.argv.slice(2));
 const m=buildFreezeManifest();
 console.log(JSON.stringify({narrator:m.narrator,retirement:m.retirement,totals:m.totals},null,1));
 const notCommitted=m.entries.filter(e=>!e.committedClip);
 console.log(`Entries without a committed clip (need cached audio in Blob or local cache to survive retirement): ${notCommitted.length}`);
 if(args.has('--write')){mkdirSync(path.dirname(OUT_FILE),{recursive:true});writeFileSync(OUT_FILE,JSON.stringify(m,null,1)+'\n');console.log('wrote '+path.relative(process.cwd(),OUT_FILE));}
 if(args.has('--blob')){
  if(!process.env.BLOB_READ_WRITE_TOKEN){console.error('BLOB_READ_WRITE_TOKEN not set; --blob is owner-run only.');process.exit(2);}
  const blob=await import('@vercel/blob');
  const exists=async p=>{const r=await blob.get(p,{access:'private',abortSignal:AbortSignal.timeout(8000)});if(r?.stream)await r.stream.cancel?.();return Boolean(r);};
  console.log(JSON.stringify(await blobInventory(m,exists),null,1));
 }
}
