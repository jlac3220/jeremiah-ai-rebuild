// Static Ash clips for Practice with Jeremiah.
// The clips are generated ONCE, offline, by scripts/generate-practice-clips.mjs
// and served as plain static files from /practice-audio/. Playing them needs
// no server keys, no pilot services and makes no paid calls.
// The manifest maps each allow-listed line to its file and SHA-256, so the
// client never builds a URL from free text.

export const PRACTICE_AUDIO_DIR='practice-audio';
export const PRACTICE_MANIFEST_URL='/'+PRACTICE_AUDIO_DIR+'/manifest.json';
export const PRACTICE_MANIFEST_SCHEMA='jeremiah-practice-clips-v1';
const FILE_RE=/^[0-9a-f]{64}\.mp3$/;

// A line whose authored clip was recorded under another spelling that sounds
// exactly the same. The welcome was respelled "practice" (American) after its
// Ash clip was made as "practise" (dbb7bad); both are pronounced /ˈpræktɪs/.
// Without this, the very first line of every session had no static clip and
// went to the narration endpoint instead (a server round trip, and a paid
// generation wherever practice narration is enabled).
export const SAME_SOUND_CLIPS=Object.freeze({
 'Let us practice Scripture together. I will say a reference. When I stop, say the verse.':'Let us practise Scripture together. I will say a reference. When I stop, say the verse.',
});

// Returns a Map line -> static URL, using only well-formed entries whose text
// is in the allowed line list. Anything else is ignored (the line then falls
// back to on-screen text).
export function clipUrlsFromManifest(manifest,allowedLines){
 const urls=new Map();
 if(!manifest||manifest.schema!==PRACTICE_MANIFEST_SCHEMA||!Array.isArray(manifest.clips))return urls;
 const allowed=new Set(allowedLines);
 for(const clip of manifest.clips){
  if(!clip||typeof clip.text!=='string'||!allowed.has(clip.text)||typeof clip.file!=='string'||!FILE_RE.test(clip.file))continue;
  urls.set(clip.text,'/'+PRACTICE_AUDIO_DIR+'/'+clip.file);
 }
 for(const [line,recorded] of Object.entries(SAME_SOUND_CLIPS)){
  if(!allowed.has(line)||urls.has(line))continue;
  const clip=manifest.clips.find(c=>c?.text===recorded&&typeof c.file==='string'&&FILE_RE.test(c.file));
  if(clip)urls.set(line,'/'+PRACTICE_AUDIO_DIR+'/'+clip.file);
 }
 return urls;
}

export async function loadPracticeClipUrls(allowedLines,{fetcher=globalThis.fetch,url=PRACTICE_MANIFEST_URL}={}){
 if(typeof fetcher!=='function')return new Map();
 try{
  const res=await fetcher(url,{cache:'no-cache'});
  if(!res?.ok||!String(res.headers?.get?.('content-type')||'').includes('json'))return new Map();
  return clipUrlsFromManifest(await res.json(),allowedLines);
 }catch{return new Map();}
}

// Keeps the bytes of upcoming authored Ash clips in memory, so a line starts
// playing from a local blob: URL instead of waiting for the network (owner
// report on 4aac5a0: "Jeremiah is speaking" showed for ~2-3 s of silence).
// Only static, content-addressed /practice-audio/ files are ever fetched here:
// never the narration endpoint, so prefetching can never cause a paid call.
// The same unlocked <audio> element still plays every clip (iOS).
export const CLIP_CACHE_MAX=24;
const STATIC_CLIP_RE=/^\/practice-audio\/[0-9a-f]{64}\.mp3$/;
export function createClipCache({fetcher=globalThis.fetch,makeUrl=b=>URL.createObjectURL(b),revokeUrl=u=>{try{URL.revokeObjectURL(u);}catch{/* ignore */}},max=CLIP_CACHE_MAX}={}){
 const entries=new Map(); // url -> Promise<objectUrl|null>
 const ready=new Map(); // url -> objectUrl
 const evict=()=>{
  while(entries.size>max){
   const [url]=entries.keys();
   const obj=ready.get(url);if(obj)revokeUrl(obj);
   entries.delete(url);ready.delete(url);
  }
 };
 const load=url=>{
  if(!STATIC_CLIP_RE.test(String(url))||typeof fetcher!=='function')return Promise.resolve(null);
  if(entries.has(url)){const p=entries.get(url);entries.delete(url);entries.set(url,p);return p;} // most recent last
  const p=Promise.resolve().then(()=>fetcher(url)).then(async res=>{
   if(!res?.ok)return null;
   const blob=await res.blob();
   if(!blob?.size)return null;
   const typed=blob.type?blob:new Blob([blob],{type:'audio/mpeg'});
   const obj=makeUrl(typed);
   if(entries.get(url)!==p){revokeUrl(obj);return null;} // evicted meanwhile
   ready.set(url,obj);return obj;
  }).catch(()=>null);
  entries.set(url,p);evict();
  return p;
 };
 return {
  load,
  // Starts loading in the given order, one after another, so the first clip
  // never competes with the others for bandwidth.
  warm(urls){
   const list=[...new Set((urls||[]).filter(u=>STATIC_CLIP_RE.test(String(u))))].slice(0,max);
   return list.reduce((chain,url)=>chain.then(()=>load(url)),Promise.resolve()).then(()=>undefined);
  },
  peek:url=>ready.get(url)||null,
  pending:url=>entries.has(url),
  clear(){for(const obj of ready.values())revokeUrl(obj);entries.clear();ready.clear();},
 };
}
