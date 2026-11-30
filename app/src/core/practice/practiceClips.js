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
