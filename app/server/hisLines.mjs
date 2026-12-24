// Every fixed line of the OG.1 lesson and Practice, recorded once more in Cedar
// (owner, Dec 24 2026: "Yes" to one button that records them all). This only hands
// the owner a recording. The lesson and Practice keep their present clips until he
// has heard the new ones and says so.
import {createHash} from 'node:crypto';
import {authoredNarrationTexts} from './narrationHandler.mjs';
import {saidItAll} from './saidItAll.mjs';

export const LINE_READER=Object.freeze({model:'gpt-4o-mini-tts',voice:'cedar',instructions:[
 'You are Jeremiah, a warm, mature American man, sitting across a table from one friend and teaching from the King James Bible.',
 'Say every word exactly as written, in order. Add nothing and leave nothing out.',
 'Talk to your friend, do not announce. Relaxed and unhurried, one steady pace, the same easy volume every time.',
 'When the words are Scripture, be reverent but alive, and let the meaning carry the voice.',
 'Some lines stop in the middle of a verse. Leave the thought open there, as if more is coming; do not finish it.',
 'Say the old words as they are read in church: "unto" lightly, "believest" as be-leev-est, "doest" as doo-est.',
].join(' ')});
export const PER_PART=8,TRIES=3;
export const LINES_HOLD_MICROS=30_000; // eight short lines, spoken and checked, with room for a few again

export const hisLines=()=>{const t=authoredNarrationTexts();return [...new Set([...t.lesson,...t.practice])];};
export const lineParts=(lines=hisLines())=>Array.from({length:Math.ceil(lines.length/PER_PART)},(_,i)=>lines.slice(i*PER_PART,(i+1)*PER_PART));
export const lineKey=text=>createHash('sha256').update(text).digest('hex');

// What was heard comes back as "Isaiah 44:6" or "1 Corinthians"; the line spells it out.
const ONES='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS=' , ,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
const say=n=>n<20?ONES[n]:n<100?(TENS[Math.floor(n/10)]+(n%10?' '+ONES[n%10]:'')):String(n);
export const spelled=t=>String(t).toLowerCase().replace(/\b1(?:st)? (corinthians|timothy)/g,'first $1').replace(/(\d+):(\d+)/g,'chapter $1 verse $2').replace(/(\d)\s*[-\u2013]\s*(\d)/g,'$1 to $2')
 .replace(/\d+/g,d=>say(Number(d))).replace(/[\u2018\u2019']/g,'').replace(/\bverses\b/g,'verse').replace(/\boh\b/g,'o').match(/[a-z]+/g)||[];
// Short lines leave no room: one wrong word in "Is one Lord" matters.
export function saidTheLine(text,heard){
 const a=spelled(text),b=spelled(heard),row=new Uint16Array(b.length+1);
 for(const w of a){let diag=0;for(let j=1;j<=b.length;j++){const up=row[j];row[j]=w===b[j-1]?diag+1:Math.max(up,row[j-1]);diag=up;}}
 const same=row[b.length],room=a.length<5?0:a.length<12?1:Math.max(2,Math.round(a.length*.06));
 // Added talk comes before or after ("Sure!", "Thank you"), so more words there never pass.
 if(b.length>a.length&&(b[0]!==a[0]||b.at(-1)!==a.at(-1)))return false;
 return a.length-same<=room&&b.length-same<=room&&saidItAll(a.join(' '),b.join(' '));
}

// The clips travel as one MP3 he can play and send. A small ID3 note before each
// clip says which line it is; players pass over it.
const MARK='jeremiah-line';
const u32=n=>Buffer.from([n>>>24,n>>>16&255,n>>>8&255,n&255]);
export function tagged(bytes,note){
 const body=Buffer.concat([Buffer.from([0]),Buffer.from(MARK+'\0'+JSON.stringify(note),'latin1')]);
 const frame=Buffer.concat([Buffer.from('TXXX'),u32(body.length),Buffer.from([0,0]),body]),n=frame.length;
 return Buffer.concat([Buffer.from('ID3'),Buffer.from([3,0,0,n>>>21&127,n>>>14&127,n>>>7&127,n&127]),frame,bytes]);
}
export function untagged(file){
 const clips=[],mark=Buffer.from('\0'+MARK+'\0{'),starts=[];
 for(let i=file.indexOf(mark);i>=0;i=file.indexOf(mark,i+1))starts.push(i-20);
 starts.forEach((s,i)=>{
  const n=file[s+6]<<21|file[s+7]<<14|file[s+8]<<7|file[s+9],end=s+10+n;
  clips.push({...JSON.parse(file.subarray(s+20+mark.length-1,end).toString('latin1')),bytes:file.subarray(end,starts[i+1]??file.length)});
 });
 return clips;
}

// One line: say it, listen back, and say it again if a word is off. If it is still
// off the last take is kept and marked, so one line never stops the rest.
export async function recordLine(text,{fetcher,auth}){
 let bytes,ok=false;
 for(let go=0;go<TRIES&&!ok;go++){
  const r=await fetcher('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{...auth,'Content-Type':'application/json'},signal:AbortSignal.timeout(60_000),body:JSON.stringify({...LINE_READER,input:text,response_format:'mp3'})});
  if(!r.ok)throw Object.assign(new Error('refused'),{response:r});
  bytes=Buffer.from(await r.arrayBuffer());
  const form=new FormData();form.append('model','gpt-transcribe');form.append('response_format','json');form.append('file',new Blob([bytes],{type:'audio/mpeg'}),'line.mp3');
  const c=await fetcher('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:auth,body:form,signal:AbortSignal.timeout(30_000)});
  if(!c.ok)throw Object.assign(new Error('refused'),{response:c});
  ok=saidTheLine(text,(await c.json())?.text||'');
 }
 return {ok,mp3:tagged(bytes,{line:lineKey(text),ok})};
}
export async function recordLines(lines,o){
 const out=[];
 // Four at a time: quick enough for a phone to wait, gentle on the voice service.
 for(let i=0;i<lines.length;i+=4)out.push(...await Promise.all(lines.slice(i,i+4).map(l=>recordLine(l,o))));
 return out;
}
