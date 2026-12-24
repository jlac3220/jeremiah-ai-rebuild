// Every fixed line of the OG.1 lesson and Practice, recorded once more in Cedar
// (owner, Dec 24 2026: "Yes" to one button that records them all). This only hands
// the owner a recording. The lesson and Practice keep their present clips until he
// has heard the new ones and says so.
import {createHash} from 'node:crypto';
import {authoredNarrationTexts} from './narrationHandler.mjs';
import {saidItAll} from './saidItAll.mjs';
import {readAloud} from './cedarReader.mjs';

export const PER_PART=8,TRIES=3;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Out of money stops everything. Anything else is about one line, or a moment's rush.
const SPENT=/quota|spend|billing|api_key/;
export const LINES_HOLD_MICROS=120_000; // eight lines, about a minute at 8 cents, checked, with room for a few again

export const hisLines=()=>{const t=authoredNarrationTexts();return [...new Set([...t.lesson,...t.practice])];};
export const lineParts=(lines=hisLines())=>Array.from({length:Math.ceil(lines.length/PER_PART)},(_,i)=>lines.slice(i*PER_PART,(i+1)*PER_PART));
export const lineSet=()=>lineKey(hisLines().join('\n')).slice(0,16);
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
export async function recordLine(text,{fetcher,key,Socket,pause=wait}){
 let bytes=null,ok=false,cost=0,why=null;
 for(let go=0;go<TRIES&&!ok;go++){
  try{
   const said=await readAloud(text,{key,Socket,go});cost+=said.cost;bytes=said.bytes;
   const form=new FormData();form.append('model','gpt-transcribe');form.append('response_format','json');form.append('file',new Blob([bytes],{type:'audio/mpeg'}),'line.mp3');
   const c=await fetcher('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+key},body:form,signal:AbortSignal.timeout(30_000)});
   if(!c.ok)throw Object.assign(new Error('refused'),{code:String((await c.json().catch(()=>null))?.error?.code||c.status)});
   ok=saidTheLine(text,(await c.json())?.text||'');
  }catch(e){why=e;if(SPENT.test(e.code||''))throw e;if(/rate_limit/.test(e.code||''))await pause(4000*(go+1));}
 }
 // No sound at all: leave its place empty, with the reason, and carry on.
 if(!bytes)return {ok:false,cost,why,mp3:tagged(Buffer.alloc(0),{line:lineKey(text),ok:false,why:String(why?.code||why?.message||'').replace(/[^\w .-]/g,'').slice(0,60)})};
 return {ok,cost,mp3:tagged(bytes,{line:lineKey(text),ok})};
}
export async function recordLines(lines,o){
 const made=[];
 for(let i=0;i<lines.length;i+=4)made.push(...await Promise.all(lines.slice(i,i+4).map(l=>recordLine(l,o))));
 // One line can be missing. All of them missing means the service is down.
 if(made.every(m=>m.why))throw made[0].why;
 return made;
}
