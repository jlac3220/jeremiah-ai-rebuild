// "I'd also like a link to open the complete notes" (owner, Jan 2 2027). He shares one
// message; whoever has its link reads that message's notes and nothing else. Only our own
// notes are kept here: never what the preacher said word for word, and never the standards.
import {randomBytes} from 'node:crypto';
import {redisEval} from './pilotSecurity.mjs';
import {voicePreviewGate} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {sendJson} from './httpUtils.mjs';
import {cleanOutline} from './preachersNotes.mjs';
import {fingerprint} from './onceOnly.mjs';
import {ACCOUNTS_KEY,ACCOUNTS_ORIGIN} from '../src/account/project.js';
const P='{jeremiah-extract-v1}:shared:',GET="return redis.call('GET',KEYS[1])",SET="return redis.call('SET',KEYS[1],ARGV[1])",DEL="return redis.call('DEL',unpack(KEYS))";
const ID=/^[A-Za-z0-9_-]{22}$/,clip=(s,n)=>typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,n):'';
const web=s=>{try{const u=new URL(s);return /^https?:$/.test(u.protocol)?u.href.slice(0,600):'';}catch{return '';}};
const SCENES=['heavens','scrolls','lamp','sinai','cross'];
export function cleanShared(b){
 const title=clip(b?.title,200),outlines=(Array.isArray(b?.outlines)?b.outlines:[]).slice(0,20).map(o=>{
  // A line that came out too close to his wording stays home.
  const c=cleanOutline({...o,sections:(Array.isArray(o?.sections)?o.sections:[]).map(s=>({...s,lines:(Array.isArray(s?.lines)?s.lines:[]).filter(l=>!l?.close)}))});
  return c&&{...c,...(o.where&&{where:clip(o.where,40)})};}).filter(Boolean);
 return title&&outlines.length?{title,scene:SCENES.includes(b.scene)?b.scene:SCENES[0],person:clip(b.person,160),place:clip(b.place,160),date:clip(b.date,40),link:web(b.link),outlines}:null;
}
const bad=(reason,status)=>Object.assign(new Error(reason),{reason,status});
export async function shareNotes(op,b,{evalFn=redisEval,make=()=>randomBytes(16).toString('base64url'),pictures=null}={}){
 const of=P+'of:'+fingerprint(web(b?.link)||'',clip(b?.title,200)),had=await evalFn(GET,[of],[]);
 if(op==='stop'){if(had){await evalFn(DEL,[of,P+had],[]);if(pictures)await pictures().then(db=>db('unpicture',{id:had}));}return {};}
 const v=op==='put'&&cleanShared(b);if(!v)throw bad('body',400);
 // The same message keeps the same link, so one already sent opens the newest notes.
 const id=ID.test(had||'')?had:make();
 // Its own picture, with the message's name on it. Without one, a ready-made picture stands in.
 if(pictures&&typeof b.pic==='string'&&b.pic.length<900_000&&/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b.pic))try{await (await pictures())('picture',{id,pic:b.pic});v.pic=true;}catch{/* the ready-made one */}
 await evalFn(SET,[P+id],[JSON.stringify(v)]);if(id!==had)await evalFn(SET,[of],[id]);
 return {id};
}
export async function handleSharedNotes(req,res,{env=process.env,evalFn=redisEval}={}){
 const id=new URL(req.url||'/','http://x').searchParams.get('id')||'';
 if(!voicePreviewGate(env,req).enabled||!ID.test(id)){sendJson(res,404,{ok:false,reason:'gone'});return;}
 if(req.method!=='GET'){sendJson(res,405,{ok:false,reason:'method'});return;}
 try{const v=await evalFn(GET,[P+id],[]);if(!v){sendJson(res,404,{ok:false,reason:'gone'});return;}sendJson(res,200,{ok:true,notes:JSON.parse(v)});}
 catch{sendJson(res,503,{ok:false,reason:'busy'});}
}

// What his message shows before anyone taps: a picture, the message and who preached it. The
// picture comes from Supabase, or a ready-made one from the public repository, because
// Vercel's login would turn away the phone that fetches it. Tapping opens the notes right here.
export const COVERS='https://raw.githubusercontent.com/jlac3220/jeremiah-ai-rebuild/31b52fe2ec1ea86374fe459595391ba7a5f598f2/app/public/share/';
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>c==='&'?'&amp;':`&#${c.charCodeAt(0)};`);
export const pictureLink=id=>`${ACCOUNTS_ORIGIN}/rest/v1/rpc/shared_picture?id=${id}&apikey=${ACCOUNTS_KEY}`;
export function sharedPage(shell,id,n){
 const title=[n.title,n.person].filter(Boolean).join(' • '),say=n.outlines[0]?.thought||'Complete notes from the message.';
 const tags=[['og:type','article'],['og:site_name','Jeremiah'],['og:title',title],['og:description',say],['og:image',n.pic?pictureLink(id):COVERS+n.scene+'.jpg'],['og:image:type','image/jpeg'],['og:image:width','1080'],['og:image:height','1080'],['og:image:alt',`${title}. Tap to open.`]].map(([k,v])=>`<meta property="${k}" content="${esc(v)}" />`).join('\n    ');
 return shell.replace(/\s*<meta property="og:[^>]*>/g,'').replace(/<title>[^<]*<\/title>/,()=>`<title>${esc(title)}</title>\n    ${tags}\n    <meta name="jeremiah-notes" content="${id}" />`);
}
export async function handleSharedPage(req,res,{env=process.env,evalFn=redisEval,fetcher=fetch}={}){
 const id=new URL(req.url||'/','http://x').searchParams.get('id')||'',host=String(req.headers?.host||'');
 const page=(status,html)=>{res.statusCode=status;res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.end(html);};
 const plain=t=>`<!doctype html><meta name="viewport" content="width=device-width"><title>Notes</title><body style="font:18px/1.5 Georgia,serif;padding:32px;color:#0c2a48;background:#fffaf0"><p>${t}</p>`;
 if(!voicePreviewGate(env,req).enabled||!ID.test(id)||!/^[\w.-]+\.vercel\.app$/.test(host)){page(404,plain('These notes aren’t shared any more. Ask the person who sent them for a new link.'));return;}
 try{
  const v=await evalFn(GET,[P+id],[]);if(!v){page(404,plain('These notes aren’t shared any more. Ask the person who sent them for a new link.'));return;}
  // The app's own front page from this same site, with this visitor's own way past the login.
  const r=await fetcher(`https://${host}/`,{redirect:'error',headers:req.headers.cookie?{cookie:req.headers.cookie}:{},signal:AbortSignal.timeout(8000)}),shell=await r.text();
  if(!r.ok||!shell.includes('id="root"'))throw new Error('shell');
  page(200,sharedPage(shell,id,JSON.parse(v)));
 }catch{page(503,plain('The notes didn’t open. Wait a moment and try the link again.'));}
}
