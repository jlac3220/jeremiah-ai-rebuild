// What a pasted link leads to: a page of words, one podcast episode, or a show to
// choose from. Spotify and Apple links are followed to the show's own public feed.
import {publicUrl,readText} from './safeFetch.mjs';
import {youtubeRef} from './youtube.mjs';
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
// Church sites. Built from how real ones lay out their sermons: a list page, a page
// for each sermon, and often a podcast feed or plain download links.
const SERMON=/sermon|messages?\b|preaching|teachings?\b|podcast|listen|media|archive/i,PART=/^(series|speakers?|topics?|books?|dates?|page|categor(y|ies)|tags?|archives?|watch|listen|audio|video|download|feed|search|\d+)$/i;
const DULL=/^(watch|listen|play|read|view|download|audio|video|more|notes?|details|save|share|next|previous|sermons?|messages?|»|›|→)\b.{0,14}$/i,SOUND=/\.(mp3|m4a|mp4a|aac)(\?|$)|\/download\/(audio|mp3)\b/i;
const CHURCHY=/sermon|church|tabernacle|pentecostal|apostolic|ministr|preach|assembly/i;
const segs=u=>u.pathname.split('/').filter(Boolean);
const lastWord=u=>segs(u).filter(s=>!/^(page|\d+)$/i.test(s)).pop()||'';
const isList=u=>SERMON.test(lastWord(u))&&!/message\/|sermons?\/[^/]+-[^/]+$/i.test(u.pathname)||segs(u).some(s=>/^(series|speakers?|topics?)$/i.test(s));
function links(html,base){
 const out=[];let head='';
 for(const m of html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>|<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)){
  if(m[1]!==undefined)head=plain(m[1])||head;
  for(const a of m[1]!==undefined?m[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi):[[0,m[2],m[3]]]){
   const at=attrs(a[1]);if(!at.href)continue;let u;try{u=new URL(at.href,base);}catch{continue;}
   if(/^https?:$/.test(u.protocol))out.push({u,text:plain(a[2])||plain(at['aria-label']||at.title||''),head,rel:at.rel||''});
  }
 }
 return out;
}
const named=(l,slug,under)=>l.text&&!DULL.test(l.text)?l.text:under&&l.head&&!DULL.test(l.head)?l.head:slug.replace(/\.\w+$/,'').replace(/[-_+]+/g,' ').replace(/^./,c=>c.toUpperCase());
function sermonsOn(all,here){
 const pages=new Map(),sounds=new Map();
 for(const l of all){
  const s=segs(l.u),slug=s.at(-1)||'';
  if(SOUND.test(l.u.href)){if(!sounds.has(l.u.href))sounds.set(l.u.href,{title:named(l,slug,true).slice(0,200),audio:l.u.href,seconds:0,date:0});continue;}
  if(l.u.hostname!==here.hostname||s.length<2||PART.test(slug)||/\.\w{2,4}$/.test(slug)||!s.slice(0,-1).some(x=>/sermon|^messages?$|^teachings?$|^podcasts?$|^episodes?$|^media$/i.test(x))||s.slice(0,-1).some(x=>PART.test(x)&&!/^\d+$/.test(x)))continue;
  const k=l.u.pathname.replace(/\/$/,'');if(k===here.pathname.replace(/\/$/,''))continue;
  const was=pages.get(k),title=named(l,slug).slice(0,200);
  if(!was)pages.set(k,{title,link:l.u.origin+l.u.pathname,seconds:0,date:0,sure:!DULL.test(l.text)&&Boolean(l.text)});
  else if(!was.sure&&l.text&&!DULL.test(l.text)){was.title=title;was.sure=true;}
 }
 const a=[...pages.values()].map(({title,link,seconds,date})=>({title,link,seconds,date})),b=[...sounds.values()];
 return a.length>=2?a:b.length>=2?b:a.length?a:b;
}
function nextPage(all,here){
 const same=all.filter(l=>l.u.hostname===here.hostname),n=Number(here.pathname.match(/\/page\/(\d+)/)?.[1]||1);
 return (same.find(l=>/\bnext\b/.test(l.rel))||same.find(l=>/^(next|older)\b/i.test(l.text))||same.find(l=>new RegExp(`/page/${n+1}/?$`).test(l.u.pathname)))?.u.href||'';
}
const AUDIO=/\.(mp3|m4a|mp4a|aac)(\?|$)/i;
export async function findLink(input,{read=readText,youtube=null,church=false}={}){
 let u=publicUrl(input);
 const drive=u.hostname==='drive.google.com'&&u.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1];if(drive)u=publicUrl('https://drive.google.com/uc?export=download&id='+drive);
 const host=u.hostname.replace(/^www\.|^m\./,'');
 if(/(^|\.)youtube\.com$|^youtu\.be$/.test(host)){
  const ref=youtubeRef(u.href);if(!youtube||!ref)throw bad(ref?'youtube':'link');
  if(ref.video)return {kind:'audio',church:true,...await youtube.video(ref.video)};
  const l=await youtube.list(ref);if(!l.episodes.length)throw bad('no-audio');return {kind:'show',church:true,...l};
 }
 const feed=async url=>{const r=await read(url,{max:12_000_000});const f=readFeed(r.text);if(!f.episodes.length)throw bad('no-audio');return f;};
 const churchy=CHURCHY.test(u.href);
 const show=f=>({kind:'show',title:f.title,church:churchy||CHURCHY.test(f.title),episodes:f.episodes.slice(0,1500).map(({link:_l,...e})=>e)});
 const one=(f,e)=>({kind:'audio',title:e.title,source:f.title,audio:e.audio,seconds:e.seconds,church:churchy||CHURCHY.test(f.title)});
 const pick=(f,title)=>{const k=key(title);return k&&(f.episodes.find(e=>key(e.title)===k)||f.episodes.find(e=>k.length>12&&(key(e.title).includes(k)||k.includes(key(e.title)))));};
 const itunes=async q=>JSON.parse((await read('https://itunes.apple.com/'+q)).text||'{}').results||[];
 if(host==='podcasts.apple.com'||host==='itunes.apple.com'&&/\/podcast\//.test(u.pathname)){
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
 const here=new URL(r.url),name=plain(m['og:site_name']||'')||host,home=segs(here).length===0;
 // The list of sermons on a page, its podcast first: a feed has dates and lengths.
 const listFrom=async(html,at,only='')=>{
  const all=links(html,at),guess=[];
  for(const l of all)if(/^(podcasts|itunes)\.apple\.com$/.test(l.u.hostname)&&/\/id\d+/.test(l.u.pathname)||l.u.hostname==='open.spotify.com'&&/\/show\//.test(l.u.pathname)||/(\.rss|\/rss|podcast[^/]*\.xml|\/feed\/podcast\/?)$/i.test(l.u.pathname)||/podcast/i.test(l.u.hostname+l.text)&&/\.xml$/i.test(l.u.pathname))guess.push(l.u.href);
  const alt=[...html.matchAll(/<link\s[^>]*>/gi)].map(x=>attrs(x[0])).filter(a=>/rss\+xml/i.test(a.type||'')&&a.href&&!/comments/i.test(a.href+(a.title||''))).map(a=>new URL(a.href,at).href);
  if(/squarespace/i.test(html))alt.push(at.origin+at.pathname+'?format=rss');
  if(/wpfc/i.test(html))alt.push(at.origin+'/?feed=rss2&post_type=wpfc_sermon');
  if(only!=='page')for(const g of [...new Set([...guess,...alt])].slice(0,5)){
   try{const g2=/apple\.com$|spotify\.com$/.test(new URL(g).hostname)?await findLink(g,{read,youtube}):show(await feed(g));if(g2.kind==='show'&&g2.episodes.length)return {...g2,church:true};}catch{/* try the next, then the page itself */}
  }
  if(only==='podcast')return null;
  const episodes=sermonsOn(all,at).slice(0,300);
  return episodes.length?{kind:'show',title:name,church:true,episodes,more:nextPage(all,at)}:null;
 };
 if(isList(here)){const l=await listFrom(r.text,here);if(l)return l;}
 if(home){
  const isChurch=church||churchy||/churchcenter\.com|tithe\.ly|nucleus\.church/i.test(r.text)||CHURCHY.test(title)||/\bchurch\b/i.test(r.text)&&/worship|jesus|\bbible\b/i.test(r.text);
  const cast=isChurch&&await listFrom(r.text,here,'podcast');
  // A podcast nobody has added to in a year isn't where its sermons are now.
  if(cast&&Date.now()-Math.max(...cast.episodes.map(e=>e.date))<365*86_400_000)return cast;
  const menu=links(r.text,here).filter(l=>l.u.hostname.replace(/^www\./,'').endsWith(here.hostname.replace(/^www\./,''))&&segs(l.u).length);
  const go=menu.find(l=>/^(our |latest |recent |watch |past )?sermons?\b/i.test(l.text))||menu.find(l=>/^(our |latest |recent |past )?(messages|preaching|podcast)\b/i.test(l.text))||menu.find(l=>/sermon/i.test(l.u.pathname)&&isList(l.u));
  if(go){const s=await read(go.u.href).catch(()=>null),l=s?.text&&await listFrom(s.text,new URL(s.url),cast?'page':'');if(l)return l;}
  const watch=!go&&isChurch&&menu.find(l=>/on.?demand|^watch|^media\b/i.test(l.text));
  if(watch){const s=await read(watch.u.href).catch(()=>null),l=s?.text&&await listFrom(s.text,new URL(s.url),cast?'page':'');if(l)return l;}
  // Many churches keep their sermons only on YouTube.
  const tube=links(r.text,here).map(l=>youtubeRef(l.u.href)).find(x=>x?.channel);
  if(tube&&(go||isChurch)){if(!youtube&&cast)return cast;if(!youtube)throw bad('youtube-church');const l=await youtube.list(tube);if(!l.episodes.length)throw bad('no-sermons');return {kind:'show',church:true,...l};}
  if(cast)return cast;
  if(go)throw bad('no-sermons');
 }
 let body=r.text;
 const inPage=links(body,here),sermon=!home&&/sermon|message|teaching|preach/i.test(here.pathname);
 // Some church sites keep the sound behind a "Listen" link to the same page.
 const player=sermon&&!/<(audio|source)\s/i.test(body)&&inPage.find(l=>l.u.searchParams.get('player')==='audio'&&l.u.pathname===here.pathname);
 if(player)body+=await read(player.u.href).then(x=>x.text,()=>'');
 const sound=m['og:audio']||[...body.matchAll(/<(?:audio|source)\s[^>]*>/gi)].map(x=>attrs(x[0]).src).find(s=>s&&AUDIO.test(s))||sermon&&links(body,here).find(l=>SOUND.test(l.u.href))?.u.href;
 const words=pageWords(r.text);
 if(sound&&words.length<6000)return {kind:'audio',title,source:name,audio:new URL(sound,r.url).href,seconds:0,church:sermon};
 if(sermon&&words.length<2500){
  const notes=inPage.find(l=>/\.pdf$/i.test(l.u.pathname)&&/note|outline|transcript|sermon/i.test(l.u.pathname+l.text));
  if(notes)return {kind:'pdf',title,source:name,url:notes.u.href,church:true};
  const clip=youtube&&[...r.text.matchAll(/(?:src|href)=["']((?:https?:)?\/\/[^"']*youtu[^"']+)/gi)].map(x=>youtubeRef(new URL(decode(x[1]),here).href)).find(x=>x?.video);
  if(clip)return {kind:'audio',church:true,...await youtube.video(clip.video),title,source:name};
  if(/youtube|youtu\.be|vimeo|player=video|facebook\.com\/plugins\/video/i.test(r.text))throw bad('video-only');
 }
 if(words.length<300)throw bad('not-words');
 return {kind:'page',title,source:host,text:words.slice(0,120_000),church:sermon};
}
