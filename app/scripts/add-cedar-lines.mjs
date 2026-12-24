#!/usr/bin/env node
// Jeremiah's recorded lines (owner, Dec 24 2026: Cedar on gpt-realtime-2.1, chosen by
// ear). The owner records them from his Answer check page and sends one MP3; this
// splits it, evens out the volume and puts the clips in the app. No network, no keys.
//
//   node scripts/add-cedar-lines.mjs RECORDING.mp3   # needs ffmpeg
//   node scripts/add-cedar-lines.mjs --verify
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,rmSync,writeFileSync,mkdtempSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {hisLines,lineKey,untagged} from '../server/hisLines.mjs';
import {READER_MODEL,READER_VOICE} from '../server/cedarReader.mjs';
import {authoredNarrationTexts} from '../server/narrationHandler.mjs';
import {PRACTICE_MANIFEST_SCHEMA} from '../src/core/practice/practiceClips.js';

const APP=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
export const CLIP_DIR=path.join(APP,'public','practice-audio');
export const LESSON_FILE=path.join(APP,'src','core','classroom','lessonClips.js');
const sha256=b=>createHash('sha256').update(b).digest('hex');
const LEVEL=-20.5,PEAK=.89; // speech level and highest peak, in dBFS and full scale

// One gain for the whole clip. His pace and pauses are never touched.
export function gainFor(pcm){
 const n=240,on=[];let peak=0;
 for(let i=0;i+n<=pcm.length;i+=n){let s=0;for(let j=i;j<i+n;j++){const v=pcm[j]/32768;s+=v*v;peak=Math.max(peak,Math.abs(v));}if(s/n>1e-4)on.push(s/n);}
 if(!on.length)throw new Error('a clip is silent');
 return Math.min(LEVEL-10*Math.log10(on.reduce((a,b)=>a+b)/on.length),20*Math.log10(PEAK/peak));
}
export function add(file){
 const byLine=new Map(untagged(readFileSync(file)).map(c=>[c.line,c.bytes])),lines=hisLines();
 const missing=lines.filter(l=>!byLine.get(lineKey(l))?.length);
 if(missing.length)throw new Error('Not in this recording:\n- '+missing.join('\n- '));
 const tmp=mkdtempSync(path.join(os.tmpdir(),'cedar-')),ff=(...a)=>execFileSync('ffmpeg',['-v','error','-y',...a],{maxBuffer:1e8});
 const clips=lines.map((text,i)=>{
  const a=path.join(tmp,i+'.mp3'),b=path.join(tmp,i+'.out.mp3');writeFileSync(a,byLine.get(lineKey(text)));
  const raw=ff('-i',a,'-ar','24000','-ac','1','-f','s16le','-'),g=gainFor(new Int16Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)));
  ff('-i',a,'-af',`volume=${g.toFixed(2)}dB`,'-ar','24000','-ac','1','-c:a','libmp3lame','-b:a','112k','-map_metadata','-1',b);
  const bytes=readFileSync(b);return {text,file:sha256(bytes)+'.mp3',bytes:bytes.length,data:bytes};
 });
 for(const f of readdirSync(CLIP_DIR))if(f.endsWith('.mp3'))rmSync(path.join(CLIP_DIR,f));
 for(const c of clips)writeFileSync(path.join(CLIP_DIR,c.file),c.data);
 rmSync(tmp,{recursive:true});
 const list=clips.map(({text,file:f,bytes})=>({text,file:f,bytes}));
 writeFileSync(path.join(CLIP_DIR,'manifest.json'),JSON.stringify({schema:PRACTICE_MANIFEST_SCHEMA,narrator:{model:READER_MODEL,voice:READER_VOICE},count:list.length,clips:list},null,1)+'\n');
 const of=new Map(list.map(c=>[c.text,c.file]));
 writeFileSync(LESSON_FILE,`// Written by scripts/add-cedar-lines.mjs. The lesson's lines and their recordings, held
// in the app so a tap can start the sound at once.
const FILES=${JSON.stringify(Object.fromEntries(authoredNarrationTexts().lesson.map(t=>[t,of.get(t)])),null,1)};
export const lessonClipUrl=words=>Object.hasOwn(FILES,words)?'/practice-audio/'+FILES[words]:null;
`);
}
// Every line has its own recording, in one voice, and nothing else is lying around.
export function verify(){
 const m=JSON.parse(readFileSync(path.join(CLIP_DIR,'manifest.json'),'utf8')),problems=[],lines=hisLines();
 if(m.schema!==PRACTICE_MANIFEST_SCHEMA||m.narrator?.voice!==READER_VOICE||m.narrator?.model!==READER_MODEL)problems.push('not his voice');
 const have=new Map(m.clips.map(c=>[c.text,c.file]));
 if(have.size!==m.clips.length||m.count!==m.clips.length)problems.push('count');
 for(const l of lines)if(!have.has(l))problems.push('no recording: '+l);
 for(const c of m.clips){if(!lines.includes(c.text))problems.push('not one of his lines: '+c.text);try{if(sha256(readFileSync(path.join(CLIP_DIR,c.file)))+'.mp3'!==c.file)problems.push('changed: '+c.file);}catch{problems.push('missing file: '+c.file);}}
 for(const f of readdirSync(CLIP_DIR))if(f.endsWith('.mp3')&&![...have.values()].includes(f))problems.push('stray: '+f);
 return {ok:!problems.length,problems};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 if(process.argv[2]!=='--verify')add(process.argv[2]);
 const r=verify();console.log(r.ok?`${hisLines().length} lines, all in his voice.`:r.problems.join('\n'));if(!r.ok)process.exitCode=1;
}
