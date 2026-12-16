#!/usr/bin/env node
// One-time generator for the Practice with Jeremiah Ash clips.
//
//   node scripts/generate-practice-clips.mjs              # dry run (default): plan + estimate, no network
//   node scripts/generate-practice-clips.mjs --verify     # check existing clips and manifest, no network
//   OPENAI_API_KEY=... node scripts/generate-practice-clips.mjs --confirm-paid
//
// Paid mode generates ONLY the finite, allow-listed OG.1 practice lines that
// are missing or fail verification, with the same NARRATOR settings as the
// lesson narration. It stops on the first error, never retries a request
// that may have been billed, and never exceeds the planned count.
// The key is read from the environment only and is never written anywhere.
import {createHash} from 'node:crypto';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {NARRATOR} from '../server/narrationHandler.mjs';
import {OG1_PRACTICE_LINES} from '../src/core/practice/og1Practice.js';
import {PRACTICE_MANIFEST_SCHEMA,SAME_SOUND_CLIPS} from '../src/core/practice/practiceClips.js';

export const EXPECTED_LINE_COUNT=116;
export const HARD_REQUEST_CAP=150;
// Estimate only: about 15 characters per second of speech at speed 0.93, and
// an assumed $0.015 per audio minute for gpt-4o-mini-tts. Check current
// OpenAI pricing before running the paid step.
const CHARS_PER_SECOND=15,ASSUMED_USD_PER_MINUTE=0.015;

export const DEFAULT_OUT_DIR=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','public','practice-audio');
const sha256=data=>createHash('sha256').update(data).digest('hex');
export const isMp3=bytes=>bytes.length>1000&&((bytes[0]===73&&bytes[1]===68&&bytes[2]===51)||(bytes[0]===255&&(bytes[1]&224)===224));

// Same cache key as server/narrationHandler.mjs, so a clip is tied to the
// exact narrator settings and text.
export const clipKey=text=>sha256(JSON.stringify([NARRATOR.version,NARRATOR.model,NARRATOR.voice,NARRATOR.speed,NARRATOR.instructions,text]));

export function estimate(lines){
 const chars=lines.reduce((n,l)=>n+l.length,0);
 const minutes=chars/CHARS_PER_SECOND/60;
 return {count:lines.length,chars,minutes:Math.round(minutes*10)/10,usd:Math.round(minutes*ASSUMED_USD_PER_MINUTE*100)/100};
}

async function readJson(file){try{return JSON.parse(await readFile(file,'utf8'));}catch{return null;}}

// Verify one clip file on disk against an expected SHA-256 (or just MP3 shape).
async function clipOk(outDir,file,expectedSha){
 try{const bytes=await readFile(path.join(outDir,file));return isMp3(bytes)&&(!expectedSha||sha256(bytes)===expectedSha)?{bytes:bytes.length,sha256:sha256(bytes)}:null;}
 catch{return null;}
}

export async function plan({lines=OG1_PRACTICE_LINES,outDir=DEFAULT_OUT_DIR}={}){
 const manifest=await readJson(path.join(outDir,'manifest.json'));
 const recorded=new Map((manifest?.schema===PRACTICE_MANIFEST_SCHEMA&&Array.isArray(manifest.clips)?manifest.clips:[]).map(c=>[c.text,c]));
 const done=[],todo=[];
 for(const line of lines){
  // A same-sounding recorded spelling counts as done (SAME_SOUND_CLIPS): never regenerate it.
  const text=!recorded.has(line)&&recorded.has(SAME_SOUND_CLIPS[line])?SAME_SOUND_CLIPS[line]:line;
  const file=clipKey(text)+'.mp3';
  const prior=recorded.get(text);
  const ok=prior?.file===file?await clipOk(outDir,file,prior.sha256):null;
  (ok?done:todo).push({text,line,file,...(ok||{})});
 }
 return {done,todo};
}

export function buildManifest(entries){
 return {
  schema:PRACTICE_MANIFEST_SCHEMA,
  narrator:{model:NARRATOR.model,voice:NARRATOR.voice,speed:NARRATOR.speed,version:NARRATOR.version},
  count:entries.length,
  clips:entries.map(({text,file,sha256,bytes})=>({text,file,sha256,bytes})),
 };
}

// Full integrity check: exactly the allowed lines, one valid MP3 each, hashes match.
export async function verify({lines=OG1_PRACTICE_LINES,outDir=DEFAULT_OUT_DIR}={}){
 const problems=[];
 const manifest=await readJson(path.join(outDir,'manifest.json'));
 if(!manifest)return {ok:false,problems:['manifest.json is missing or unreadable']};
 if(manifest.schema!==PRACTICE_MANIFEST_SCHEMA)problems.push('wrong schema');
 const clips=Array.isArray(manifest.clips)?manifest.clips:[];
 const texts=clips.map(c=>c.text);
 if(new Set(texts).size!==texts.length)problems.push('duplicate lines in manifest');
 // A line may be served by a same-sounding recorded spelling (SAME_SOUND_CLIPS).
 const recordedAs=l=>texts.includes(l)?l:SAME_SOUND_CLIPS[l];
 const allowed=new Set(lines.map(recordedAs).filter(Boolean));
 for(const t of texts)if(!allowed.has(t))problems.push('line not in allowlist: '+JSON.stringify(t).slice(0,80));
 for(const l of lines)if(!texts.includes(recordedAs(l)))problems.push('missing clip: '+JSON.stringify(l).slice(0,80));
 if(manifest.count!==clips.length)problems.push('count does not match clips');
 for(const c of clips){
  if(c.file!==clipKey(c.text)+'.mp3'){problems.push('wrong file name for '+JSON.stringify(c.text).slice(0,60));continue;}
  if(!await clipOk(outDir,c.file,c.sha256))problems.push('clip missing, not MP3, or hash mismatch: '+c.file);
 }
 return {ok:problems.length===0,problems};
}

async function writeAtomic(file,data){const tmp=file+'.tmp';await writeFile(tmp,data);await rename(tmp,file);}

async function requestClip(text,{apiKey,fetcher}){
 const res=await fetcher('https://api.openai.com/v1/audio/speech',{
  method:'POST',
  headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
  body:JSON.stringify({model:NARRATOR.model,voice:NARRATOR.voice,input:text,instructions:NARRATOR.instructions,speed:NARRATOR.speed,response_format:'mp3'}),
  signal:AbortSignal.timeout(60000),
 });
 if(!res.ok)throw new Error('OpenAI returned HTTP '+res.status+'. Stopped; nothing retried.');
 const bytes=Buffer.from(await res.arrayBuffer());
 if(!isMp3(bytes)||bytes.length>10_000_000)throw new Error('OpenAI returned something that is not a valid MP3. Stopped.');
 return bytes;
}

export async function run(argv=process.argv.slice(2),{env=process.env,fetcher=globalThis.fetch,outDir=DEFAULT_OUT_DIR,lines=OG1_PRACTICE_LINES,log=console.log}={}){
 const known=new Set(['--confirm-paid','--verify']);
 const unknown=argv.filter(a=>!known.has(a));
 if(unknown.length)throw new Error('Unknown option: '+unknown.join(' '));
 if(lines.length!==EXPECTED_LINE_COUNT)throw new Error(`Expected ${EXPECTED_LINE_COUNT} practice lines, found ${lines.length}. The line list changed: review it before generating.`);
 if(argv.includes('--verify')){
  const r=await verify({lines,outDir});
  log(r.ok?`OK: ${lines.length} clips verified.`:'FAILED:\n- '+r.problems.join('\n- '));
  return {mode:'verify',...r};
 }
 const {done,todo}=await plan({lines,outDir});
 const est=estimate(todo.map(t=>t.text));
 log(`Practice clips: ${lines.length} lines, ${done.length} already verified, ${todo.length} to generate.`);
 log(`To generate: ${est.chars} characters, about ${est.minutes} minutes of audio, estimated $${est.usd.toFixed(2)} (assumed $${ASSUMED_USD_PER_MINUTE}/min; check current pricing).`);
 log(`Narrator: ${NARRATOR.model} / ${NARRATOR.voice} / speed ${NARRATOR.speed} / ${NARRATOR.version}. Output: ${outDir}`);
 if(!argv.includes('--confirm-paid')){
  log('Dry run only. No network calls were made. Re-run with --confirm-paid to generate.');
  return {mode:'dry-run',done:done.length,todo:todo.length,estimate:est};
 }
 const apiKey=env.OPENAI_API_KEY;
 if(!apiKey)throw new Error('OPENAI_API_KEY is not set. Nothing was generated.');
 if(todo.length>HARD_REQUEST_CAP)throw new Error('Refusing: more than '+HARD_REQUEST_CAP+' requests planned.');
 await mkdir(outDir,{recursive:true});
 const entries=new Map(done.map(d=>[d.line,d]));
 let made=0;
 const save=()=>writeAtomic(path.join(outDir,'manifest.json'),JSON.stringify(buildManifest(lines.filter(l=>entries.has(l)).map(l=>entries.get(l))),null,1)+'\n');
 try{
  for(const item of todo){
   const bytes=await requestClip(item.text,{apiKey,fetcher});
   made++;
   await writeAtomic(path.join(outDir,item.file),bytes);
   entries.set(item.line,{...item,bytes:bytes.length,sha256:sha256(bytes)});
   log(`[${made}/${todo.length}] ${item.file}`);
  }
 }finally{
  // Keep whatever was verified, so a re-run skips it.
  await save();
 }
 const r=await verify({lines,outDir});
 log(r.ok?`Done: ${made} generated, all ${lines.length} verified.`:'Generated '+made+', but verification FAILED:\n- '+r.problems.join('\n- '));
 return {mode:'paid',made,...r};
}

if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 run().then(r=>{if(r.mode!=='dry-run'&&!r.ok)process.exitCode=1;}).catch(e=>{console.error(e.message);process.exitCode=1;});
}
