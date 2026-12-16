// Server-side duration of an MP4/M4A recording, read from the container (never
// from client headers). Handles plain MP4 (mvhd/mdhd) and fragmented MP4 as
// written by Safari's MediaRecorder (moof/traf/trun sample durations, with
// tfhd/trex defaults). Returns milliseconds, or null when the duration cannot
// be established, which callers must treat as a refusal (fail closed).
const CONTAINERS=new Set(['moov','trak','mdia','moof','traf','mvex','edts','minf','stbl']);
function* boxes(buf,start,end){
 let p=start;
 while(p+8<=end){
  let size=buf.readUInt32BE(p);const type=buf.toString('latin1',p+4,p+8);let header=8;
  if(size===1){if(p+16>end)return;const big=buf.readBigUInt64BE(p+8);if(big>BigInt(end-p))return;size=Number(big);header=16;}
  else if(size===0)size=end-p;
  if(size<header||p+size>end)return;
  yield {type,start:p+header,end:p+size};p+=size;
 }
}
const u64=(buf,p)=>Number(buf.readBigUInt64BE(p));
// mvhd and mdhd share layout: version(1) flags(3) then v0 32-bit / v1 64-bit times.
function header(buf,b){
 const v=buf[b.start];
 if(v===1){if(b.end-b.start<32)return null;return {timescale:buf.readUInt32BE(b.start+20),duration:u64(buf,b.start+24)};}
 if(b.end-b.start<20)return null;return {timescale:buf.readUInt32BE(b.start+12),duration:buf.readUInt32BE(b.start+16)};
}
export function mp4DurationMs(buf){
 if(!Buffer.isBuffer(buf)||buf.length<16)return null;
 const st={movieScale:0,movieDur:0,fragDur:0,mediaScale:0,mediaDur:0,trexDefault:0,tfhdDefault:0,samples:0,tracks:0,bad:false};
 const walk=(start,end)=>{
  for(const b of boxes(buf,start,end)){
   if(CONTAINERS.has(b.type)){if(b.type==='trak')st.tracks++;if(b.type==='traf')st.tfhdDefault=0;walk(b.start,b.end);continue;}
   try{
    if(b.type==='mvhd'){const h=header(buf,b);if(h){st.movieScale=h.timescale;st.movieDur=h.duration;}}
    else if(b.type==='mdhd'){const h=header(buf,b);if(h){st.mediaScale=h.timescale;st.mediaDur=Math.max(st.mediaDur,h.duration);}}
    else if(b.type==='mehd'){st.fragDur=buf[b.start]===1?u64(buf,b.start+4):buf.readUInt32BE(b.start+4);}
    else if(b.type==='trex'){st.trexDefault=buf.readUInt32BE(b.start+12);}
    else if(b.type==='tfhd'){
     const flags=buf.readUInt32BE(b.start)&0xffffff;let p=b.start+8;
     if(flags&0x1)p+=8;if(flags&0x2)p+=4;
     st.tfhdDefault=flags&0x8?buf.readUInt32BE(p):0;
    }
    else if(b.type==='trun'){
     const flags=buf.readUInt32BE(b.start)&0xffffff,count=buf.readUInt32BE(b.start+4);let p=b.start+8;
     if(flags&0x1)p+=4;if(flags&0x4)p+=4;
     const per=[0x100,0x200,0x400,0x800].filter(f=>flags&f).length*4;
     if(count>1_000_000||p+count*per>b.end){st.bad=true;continue;}
     const fallback=st.tfhdDefault||st.trexDefault;
     for(let i=0;i<count;i++){const d=flags&0x100?buf.readUInt32BE(p):fallback;if(!d&&!(flags&0x100)){st.bad=true;break;}st.samples+=d;p+=per;}
    }
   }catch{st.bad=true;}
  }
 };
 walk(0,buf.length);
 if(st.bad||st.tracks!==1||!st.mediaScale)return null;
 const ms=Math.max(
  st.mediaDur/st.mediaScale,
  st.samples/st.mediaScale,
  st.movieScale?Math.max(st.movieDur,st.fragDur)/st.movieScale:0)*1000;
 return Number.isFinite(ms)&&ms>0?Math.ceil(ms):null;
}
