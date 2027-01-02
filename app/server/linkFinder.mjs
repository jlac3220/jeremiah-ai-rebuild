// What a pasted link leads to: a page of words, one podcast episode, or a show to
// choose from. Spotify and Apple links are followed to the show's own public feed.
import {publicUrl,readText} from './safeFetch.mjs';
const bad=reason=>Object.assign(new Error(reason),{reason,status:422});
const NAMED={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“',mdash:'—',ndash:'–',hellip:'…'};
export const decode=s=>String(s||'').replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi,(m,h,d,n)=>{try{return h?String.fromCodePoint(parseInt(h,16)):d?String.fromCodePoint(Number(d)):NAMED[n.toLowerCase()]??m;}catch{return ' ';}});
const plain=s=>decode(String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim();
const key=s=>plain(s).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const attrs=t=>Object.fromEntries([...t.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].map(m=>[m[1].toLowerCase(),decode(m[2]??m[3]??m[4])]));
const metas=h=>Object.fromEntries([...h.matchAll(/<meta\s[^>]*>/gi)].map(m=>attrs(m[0])).filter(a=>a.content&&(a.property||a.name)).map(a=>[(a.property||a.name).toLowerCase(),a.content]).reverse());
export function pageWords(html){
 let h=html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|iframe|button|select|template)\b[\s\S]*?<\/\1\s*>/gi,' ');
 const inner=(t)=>{const m=[...h.matchAll(new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}\\s*>`,'gi'))].map(x=>x[1]).sort((a,b)=>b.length-a.length)[0];return m&&plain(m).length>400?m:null;};
 h=inner('article')||inner('main')||(h.match(/<body\b[^>]*>([\s\S]*)/i)?.[1]??h);
 return decode(h.replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/blockquote|\/section)\b[^>]*>/gi,'\n').replace(/<[^>]+>/g,' ')).split('\n').map(l=>l.replace(/\s+/g,' ').trim()).filter(Boolean).join('\n');
}
const seconds=v=>{const s=plain(v);if(!s)return 0;return s.split(':').reduce((n,x)=>n*60+(Number(x)||0),0);};
export function readFeed(xml){
 const tag=(s,t)=>s.match(new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}>`,'i'))?.[1];
 const episodes=[...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(m=>{const i=m[1],e=attrs(i.match(/<enclosure\b[^>]*>/i)?.[0]||'');return {title:plain(tag(i,'title')).slice(0,200),link:plain(tag(i,'link')),date:Date.parse(plain(tag(i,'pubDate')))||0,seconds:seconds(tag(i,'itunes:duration')),audio:e.url&&!/^(image|video)/.test(e.type||'')?e.url:''};}).filter(e=>e.audio&&e.title);
 return {title:plain(tag(xml.split(/<item\b/i)[0],'title')).slice(0,160),episodes};
}
const AUDIO=/\.(mp3|m4a|mp4a|aac)(\?|$)/i;
export async function findLink(input,{read=readText}={}){
 let u=publicUrl(input);
 const drive=u.hostname==='drive.google.com'&&u.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1];if(drive)u=publicUrl('https://drive.google.com/uc?export=download&id='+drive);
 const host=u.hostname.replace(/^www\.|^m\./,'');
 if(/(^|\.)youtube\.com$|^youtu\.be$/.test(host))throw bad('youtube');
 const feed=async url=>{const r=await read(url,{max:12_000_000});const f=readFeed(r.text);if(!f.episodes.length)throw bad('no-audio');return f;};
 const show=f=>({kind:'show',title:f.title,episodes:f.episodes.slice(0,300).map(({link:_l,...e})=>e)});
 const one=(f,e)=>({kind:'audio',title:e.title,source:f.title,audio:e.audio,seconds:e.seconds});
 const pick=(f,title)=>{const k=key(title);return k&&(f.episodes.find(e=>key(e.title)===k)||f.episodes.find(e=>k.length>12&&(key(e.title).includes(k)||k.includes(key(e.title)))));};
 const itunes=async q=>JSON.parse((await read('https://itunes.apple.com/'+q)).text||'{}').results||[];
 if(host==='podcasts.apple.com'){
  const id=u.pathname.match(/\/id(\d+)/)?.[1],ep=u.searchParams.get('i');if(!id)throw bad('no-audio');
  const s=(await itunes('lookup?id='+id)).find(r=>r.feedUrl);if(!s)throw bad('no-audio');
  const f=await feed(s.feedUrl);if(!ep)return show(f);
  const t=(await itunes(`lookup?id=${id}&entity=podcastEpisode&limit=200`)).find(r=>String(r.trackId)===ep),e=t&&pick(f,t.trackName);
  return e?one(f,e):show(f);
 }
 if(host==='open.spotify.com'||host==='spotify.link'){
  const r=await read(u.href),m=metas(r.text),path=new URL(r.url).pathname,title=plain(m['og:title']||'');
  if(!/\/(show|episode)\//.test(path))throw bad('no-audio');
  const isShow=path.includes('/show/'),name=isShow?title:plain((m['og:description']||'').split('·')[0]);if(!name)throw bad('spotify');
  const found=(await itunes('search?media=podcast&limit=10&term='+encodeURIComponent(name))).filter(x=>x.feedUrl);
  const s=found.find(x=>key(x.collectionName)===key(name));if(!s)throw bad('spotify');
  const f=await feed(s.feedUrl),e=!isShow&&pick(f,title);
  return e?one(f,e):show(f);
 }
 const r=await read(u.href);
 if(/^audio\//.test(r.type)||AUDIO.test(new URL(r.url).pathname)&&!r.text)return {kind:'audio',title:decodeURIComponent(new URL(r.url).pathname.split('/').pop()||'Audio').replace(/\.\w+$/,'').replace(/[-_]+/g,' ').slice(0,160),source:host,audio:r.url,seconds:0};
 if(r.type.includes('pdf')||r.text.startsWith('%PDF')||/\.pdf$/i.test(new URL(r.url).pathname)&&!r.text){let name='';try{name=decodeURIComponent(new URL(r.url).pathname.split('/').pop()||'');}catch{/* keep it plain */}
  return {kind:'pdf',title:/\.pdf$/i.test(name)?name.replace(/\.pdf$/i,'').replace(/[-_+]+/g,' ').trim().slice(0,160)||'PDF':'PDF',source:host,url:r.url};}
 if(!r.text)throw bad('not-words');
 if(/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<rss\b/i.test(r.text)){const f=readFeed(r.text);if(!f.episodes.length)throw bad('no-audio');return show(f);}
 const m=metas(r.text),title=plain(m['og:title']||r.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||host).slice(0,200);
 const rss=[...r.text.matchAll(/<link\s[^>]*>/gi)].map(x=>attrs(x[0])).find(a=>/rss\+xml/i.test(a.type||'')&&a.href&&!/comments/i.test(a.href+(a.title||'')))?.href;
 if(rss){
  try{
   const f=await feed(new URL(rss,r.url).href),here=new URL(r.url),path=x=>{try{return new URL(x).pathname.replace(/\/$/,'');}catch{return null;}};
   const e=f.episodes.find(x=>path(x.link)===here.pathname.replace(/\/$/,'')&&here.pathname.length>1)||pick(f,title);
   if(e&&here.pathname.length>1)return one(f,e);
   if(here.pathname.replace(/\/(page\/\d+)?\/?$/,'')==='')return show(f);
  }catch{/* an ordinary blog has a feed too */}
 }
 const sound=m['og:audio']||[...r.text.matchAll(/<(?:audio|source)\s[^>]*>/gi)].map(x=>attrs(x[0]).src).find(s=>s&&AUDIO.test(s));
 const words=pageWords(r.text);
 if(sound&&words.length<6000)return {kind:'audio',title,source:host,audio:new URL(sound,r.url).href,seconds:0};
 if(words.length<300)throw bad('not-words');
 return {kind:'page',title,source:host,text:words.slice(0,120_000)};
}
