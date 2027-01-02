// A long podcast file, a few minutes at a time, without an audio program on the
// server. An mp3 is cut by bytes. An m4a is cut by time: its index is read, and a
// small, complete m4a is written for just those minutes.
import {readRange} from './safeFetch.mjs';
const bad=reason=>Object.assign(new Error(reason),{reason,status:422});
export const PART=Object.freeze({mp3Bytes:5_000_000,overlap:24_000,seconds:600,maxBytes:400_000_000});
const KBPS={1:[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],2:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]};
// The first real mp3 frame at or after i: {at, kbps} or null.
export function mp3Frame(b,i=0){
 for(;i<b.length-4;i++){
  if(b[i]!==0xff||(b[i+1]&0xe0)!==0xe0)continue;
  const ver=(b[i+1]>>3)&3,layer=(b[i+1]>>1)&3,br=b[i+2]>>4,sr=(b[i+2]>>2)&3;
  if(ver===1||layer!==1||!br||br===15||sr===3)continue;
  const v1=ver===3,kbps=KBPS[v1?1:2][br],hz=[44100,48000,32000][sr]/(v1?1:ver===2?2:4),len=Math.floor((v1?144:72)*kbps*1000/hz)+((b[i+2]>>1)&1);
  const j=i+len;if(j+1<b.length&&!(b[j]===0xff&&(b[j+1]&0xe0)===0xe0))continue;
  return {at:i,kbps};
 }
 return null;
}
const u32=(b,o)=>b.readUInt32BE(o);
function boxes(b,from=0,to=b.length){const out=[];for(let o=from;o+8<=to;){let n=u32(b,o),h=8;const type=b.toString('latin1',o+4,o+8);if(n===1){n=Number(b.readBigUInt64BE(o+8));h=16;}if(n===0)n=to-o;if(n<h)break;out.push({type,start:o,body:o+h,end:o+n});o+=n;}return out;}
const find=(b,box,...path)=>{let at=box;for(const p of path){at=boxes(b,at.body,at.end).find(x=>x.type===p);if(!at)return null;}return at;};
const box=(type,...parts)=>{const d=Buffer.concat(parts),h=Buffer.alloc(8);h.writeUInt32BE(d.length+8,0);h.write(type,4,'latin1');return Buffer.concat([h,d]);};
const ints=(...n)=>{const b=Buffer.alloc(n.length*4);n.forEach((x,i)=>b.writeUInt32BE(x>>>0,i*4));return b;};
async function moovOf(url,size,read){
 let o=0;
 for(let i=0;i<40&&o<size;i++){
  const {data:h}=await read(url,o,o+15);if(h.length<16)break;
  let n=u32(h,0);const type=h.toString('latin1',4,8);if(n===1)n=Number(h.readBigUInt64BE(8));if(n===0)n=size-o;if(n<8)break;
  if(type==='moov'){if(n>40_000_000)break;return (await read(url,o,o+n-1)).data;}
  o+=n;
 }
 throw bad('audio-kind');
}
export function m4aIndex(moov){
 for(const trak of boxes(moov,8).filter(x=>x.type==='trak')){
  const hdlr=find(moov,trak,'mdia','hdlr');if(!hdlr||moov.toString('latin1',hdlr.body+8,hdlr.body+12)!=='soun')continue;
  const mdhd=find(moov,trak,'mdia','mdhd'),stbl=find(moov,trak,'mdia','minf','stbl');if(!mdhd||!stbl)break;
  const get=t=>find(moov,stbl,t),stsd=get('stsd'),stsz=get('stsz'),stsc=get('stsc'),stts=get('stts'),co=get('stco')||get('co64');
  if(!stsd||!stsz||!stsc||!stts||!co)break;
  const scale=u32(moov,mdhd.body+(moov[mdhd.body]===1?20:12)),same=u32(moov,stsz.body+4),count=u32(moov,stsz.body+8);
  if(!count||!scale)break; // a file written in fragments has no index here
  const sizeAt=i=>same||u32(moov,stsz.body+12+i*4),delta=u32(moov,stts.body+12),wide=co.type==='co64',chunks=u32(moov,co.body+4);
  const runs=Array.from({length:u32(moov,stsc.body+4)},(_,i)=>[u32(moov,stsc.body+8+i*12),u32(moov,stsc.body+12+i*12)]);
  const offs=new Float64Array(count);let s=0,r=0;
  for(let c=1;c<=chunks&&s<count;c++){while(r+1<runs.length&&runs[r+1][0]<=c)r++;let at=wide?Number(moov.readBigUInt64BE(co.body+8+(c-1)*8)):u32(moov,co.body+8+(c-1)*4);for(let k=0;k<runs[r][1]&&s<count;k++){offs[s]=at;at+=sizeAt(s);s++;}}
  return {scale,count,delta,sizeAt,offs,stsd:moov.subarray(stsd.start,stsd.end),seconds:count*delta/scale};
 }
 throw bad('audio-kind');
}
// A complete m4a holding samples a..b-1.
export function writeM4a(ix,sizes,data){
 const n=sizes.length,dur=n*ix.delta,matrix=ints(0x10000,0,0,0,0x10000,0,0,0,0x40000000);
 const moov=off=>box('moov',
  box('mvhd',ints(0,0,0,ix.scale,dur,0x10000,0x01000000,0,0),matrix,ints(0,0,0,0,0,0,2)),
  box('trak',box('tkhd',ints(7,0,0,1,0,dur,0,0,0,0x01000000),matrix,ints(0,0)),
   box('mdia',box('mdhd',ints(0,0,0,ix.scale,dur,0x55c40000)),box('hdlr',ints(0,0),Buffer.from('soun'),ints(0,0,0),Buffer.from([0])),
    box('minf',box('smhd',ints(0,0)),box('dinf',box('dref',ints(0,1),box('url ',ints(1)))),
     box('stbl',ix.stsd,box('stts',ints(0,1,n,ix.delta)),box('stsc',ints(0,1,1,n,1)),box('stsz',ints(0,0,n,...sizes)),box('stco',ints(0,1,off)))))));
 const ftyp=box('ftyp',Buffer.from('M4A '),ints(0),Buffer.from('M4A mp42isom'));
 const off=ftyp.length+moov(0).length+8;
 return Buffer.concat([ftyp,moov(off),box('mdat',data)]);
}
// Part n of the file at url -> {audio, type, parts, seconds}
export async function audioPart(url,part,{read=readRange}={}){
 const {data:head,size}=await read(url,0,65_535);
 if(!size||size>PART.maxBytes)throw bad(size?'too-long':'audio-kind');
 if(head.toString('latin1',4,8)==='ftyp'){
  const ix=m4aIndex(await moovOf(url,size,read)),per=Math.ceil(PART.seconds*ix.scale/ix.delta),parts=Math.ceil(ix.count/per);
  if(part>=parts)throw bad('part');
  const a=part*per,b=Math.min(ix.count,a+per),sizes=[];let from=Infinity,to=0;
  for(let i=a;i<b;i++){const n=ix.sizeAt(i);sizes.push(n);from=Math.min(from,ix.offs[i]);to=Math.max(to,ix.offs[i]+n);}
  if(to-from>60_000_000)throw bad('audio-kind');
  const {data}=await read(url,from,to-1);
  return {audio:writeM4a(ix,sizes,Buffer.concat(sizes.map((n,k)=>data.subarray(ix.offs[a+k]-from,ix.offs[a+k]-from+n)))),type:'audio/mp4',parts,seconds:(b-a)*ix.delta/ix.scale};
 }
 const tag=head.toString('latin1',0,3)==='ID3'?10+((head[6]&127)<<21|(head[7]&127)<<14|(head[8]&127)<<7|head[9]&127):0;
 const first=tag?(await read(url,tag,tag+65_535)).data:head,frame=mp3Frame(first);
 if(!frame)throw bad('audio-kind');
 const body=size-tag,parts=Math.max(1,Math.ceil((body-PART.overlap)/PART.mp3Bytes));
 if(part>=parts)throw bad('part');
 const from=tag+part*PART.mp3Bytes,{data}=await read(url,from,Math.min(size,from+PART.mp3Bytes+PART.overlap)-1),at=mp3Frame(data)?.at??0;
 // The first frame can be a label giving the whole file's length. It isn't sound, and this is only part of it.
 const start=/Xing|Info|VBRI/.test(data.toString('latin1',at,at+200))?mp3Frame(data,at+4)?.at??at:at;
 return {audio:data.subarray(start),type:'audio/mpeg',parts,seconds:data.length*8/(frame.kbps*1000)};
}
