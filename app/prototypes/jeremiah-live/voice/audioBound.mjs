// Independent upper bound on the BILLABLE duration of an uploaded MP4/M4A
// turn (Codex #99 7386152850 finding 6). The declared movie/media durations
// (mvhd/mdhd/mehd) are metadata a client can set to anything; the
// transcription provider decodes the audio SAMPLES. So the bound here comes
// from the samples the decoder will actually decode:
//
//   bound = (number of AAC access units) x 1024 / (AAC core sample rate)
//
//  - access units are counted from the sample tables themselves: stsz
//    sample_count (plain MP4) plus every trun sample_count (fragmented MP4,
//    as written by Safari's MediaRecorder);
//  - the core sample rate comes from the AudioSpecificConfig in esds, not
//    from the mp4a sample entry (with implicit SBR the entry can show twice
//    the core rate, which would halve the bound);
//  - every AAC access unit decodes to at most 1024 core-rate frames (960 for
//    the short-frame variant), so the bound can only OVER-estimate.
// The result is max(sample bound, stts/trun timing, declared durations), so
// it is never below the existing check (server/audioDuration.mjs).
//
// FAIL CLOSED: null (refuse the upload) unless the file has exactly one
// track, exactly one sample entry, that entry is mp4a with an esds whose
// DecoderConfigDescriptor declares MPEG-4 Audio (objectTypeIndication 0x40,
// streamType audio), an AudioSpecificConfig whose object type is AAC LC, SBR
// (HE-AAC) or PS (HE-AAC v2) over an AAC LC core, a known core rate,
// and at least one sample. Any other codec, an extra track, a second sample
// description or an unparseable table is refused.
import {mp4DurationMs} from '../../../server/audioDuration.mjs';

const CONTAINERS=new Set(['moov','trak','mdia','moof','traf','mvex','edts','minf','stbl']);
const SF=[96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000,7350];
const AAC_OBJECT_TYPES=new Set([2,5,29]);

function* boxes(buf,start,end){
 let p=start;
 while(p+8<=end){
  let size=buf.readUInt32BE(p);const type=buf.toString('latin1',p+4,p+8);let header=8;
  if(size===1){if(p+16>end)throw new Error('box');const big=buf.readBigUInt64BE(p+8);if(big>BigInt(end-p))throw new Error('box');size=Number(big);header=16;}
  else if(size===0)size=end-p;
  if(size<header||p+size>end)throw new Error('box');
  yield {type,start:p+header,end:p+size};p+=size;
 }
}
// MPEG-4 descriptor: tag, 1-4 byte length.
function descriptor(buf,p,end){
 if(p+2>end)throw new Error('desc');
 const tag=buf[p++];let len=0;
 for(let i=0;i<4;i++){if(p>=end)throw new Error('desc');const b=buf[p++];len=(len<<7)|(b&0x7f);if(!(b&0x80))break;}
 if(p+len>end)throw new Error('desc');
 return {tag,start:p,end:p+len};
}
// AudioSpecificConfig -> {objectType, coreObjectType, coreRate}
// With explicit SBR/PS signalling (AOT 5 or 29) the config carries the
// extension sampling rate and then the UNDERLYING object type, which must be
// AAC LC for the 1024-frame bound to hold (Codex #104 7387216202 finding 2).
function audioSpecificConfig(buf,start,end){
 let bit=0;const total=(end-start)*8;
 const read=n=>{if(bit+n>total)throw new Error('asc');let v=0;for(let i=0;i<n;i++){const by=buf[start+((bit+i)>>3)];v=(v<<1)|((by>>(7-((bit+i)&7)))&1);}bit+=n;return v;};
 const aot=()=>{const t=read(5);return t===31?32+read(6):t;};
 const rate=()=>{const i=read(4);return i===15?read(24):SF[i];};
 const objectType=aot();const coreRate=rate();
 read(4); // channelConfiguration
 let coreObjectType=objectType;
 if(objectType===5||objectType===29){rate();coreObjectType=aot();}
 return {objectType,coreObjectType,coreRate};
}
// MPEG-4 Audio (ISO/IEC 14496-3) in the DecoderConfigDescriptor. The mp4a
// sample entry is also used for MPEG-1/2 audio (MP3, 0x69/0x6B) and MPEG-2
// AAC (0x66-0x68); for those the provider would pick a different decoder and
// the 1024-frames-per-sample bound does not hold, so only 0x40 is admitted.
const OTI_MPEG4_AUDIO=0x40,STREAM_TYPE_AUDIO=0x05;
function esdsConfig(buf,b){
 // FullBox: version+flags (4 bytes), then ES_Descriptor (tag 3).
 if(buf.readUInt32BE(b.start)!==0)throw new Error('esds');
 let es=descriptor(buf,b.start+4,b.end);if(es.tag!==3)throw new Error('esds');
 let p=es.start+2;if(p>=es.end)throw new Error('esds');const flags=buf[p++];
 if(flags&0x80)p+=2;if(flags&0x40){if(p>=es.end)throw new Error('esds');p+=1+buf[p];}if(flags&0x20)p+=2;
 const dc=descriptor(buf,p,es.end);if(dc.tag!==4||dc.end-dc.start<13)throw new Error('esds');
 const objectTypeIndication=buf[dc.start],streamType=buf[dc.start+1]>>2;
 if(objectTypeIndication!==OTI_MPEG4_AUDIO||streamType!==STREAM_TYPE_AUDIO)throw new Error('esds-codec');
 const dsi=descriptor(buf,dc.start+13,dc.end);if(dsi.tag!==5)throw new Error('esds');
 return {...audioSpecificConfig(buf,dsi.start,dsi.end),objectTypeIndication,streamType};
}

export function mp4AudioBound(buf){
 if(!Buffer.isBuffer(buf)||buf.length<16)return null;
 const st={tracks:0,entries:0,codec:null,asc:null,units:0,timed:0,mediaScale:0,tfhdDefault:0,trexDefault:0};
 try{
  const walk=(start,end)=>{
   for(const b of boxes(buf,start,end)){
    if(CONTAINERS.has(b.type)){if(b.type==='trak')st.tracks++;if(b.type==='traf')st.tfhdDefault=0;walk(b.start,b.end);continue;}
    if(b.type==='mdhd'){const v=buf[b.start];st.mediaScale=buf.readUInt32BE(b.start+(v===1?20:12));}
    else if(b.type==='stsd'){
     const count=buf.readUInt32BE(b.start+4);st.entries+=count;
     let p=b.start+8,seen=0;
     for(const e of boxes(buf,p,b.end)){
      if(++seen>1)throw new Error('stsd');
      st.codec=e.type;
      if(e.type!=='mp4a')continue;
      // AudioSampleEntry v0: 8 (SampleEntry) + 20 (audio fields) = 28 bytes
      // before child boxes. QuickTime v1/v2 entries lay out differently:
      // refuse rather than guess. Exactly one esds: two would be ambiguous.
      if(e.end-e.start<28||buf.readUInt16BE(e.start+8)!==0)throw new Error('mp4a-version');
      for(const c of boxes(buf,e.start+28,e.end))if(c.type==='esds'){if(st.asc)throw new Error('esds-dup');st.asc=esdsConfig(buf,c);}
     }
    }
    else if(b.type==='stsz'){
     const uniform=buf.readUInt32BE(b.start+4),count=buf.readUInt32BE(b.start+8);
     if(count>1_000_000||(uniform===0&&b.start+12+count*4>b.end))throw new Error('stsz');
     st.units+=count;
    }
    else if(b.type==='stts'){
     const n=buf.readUInt32BE(b.start+4);if(b.start+8+n*8>b.end)throw new Error('stts');
     for(let i=0;i<n;i++)st.timed+=buf.readUInt32BE(b.start+8+i*8)*buf.readUInt32BE(b.start+12+i*8);
    }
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
     if(count>1_000_000||p+count*per>b.end)throw new Error('trun');
     st.units+=count;
     const fallback=st.tfhdDefault||st.trexDefault;
     for(let i=0;i<count;i++){st.timed+=flags&0x100?buf.readUInt32BE(p):fallback;p+=per;}
    }
   }
  };
  walk(0,buf.length);
 }catch{return null;}
 if(st.tracks!==1||st.entries!==1||st.codec!=='mp4a'||!st.asc)return null;
 if(!AAC_OBJECT_TYPES.has(st.asc.objectType)||st.asc.coreObjectType!==2||!(st.asc.coreRate>=7350&&st.asc.coreRate<=96000))return null;
 if(!(st.units>0))return null;
 const sampleMs=Math.ceil(st.units*1024/st.asc.coreRate*1000);
 const timedMs=st.mediaScale?Math.ceil(st.timed/st.mediaScale*1000):0;
 const declared=mp4DurationMs(buf)||0;
 return {ms:Math.max(sampleMs,timedMs,declared),sampleMs,timedMs,declaredMs:declared,units:st.units,coreRate:st.asc.coreRate,objectType:st.asc.objectType};
}
