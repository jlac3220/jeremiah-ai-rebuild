// Ideas from a link: offline checks. Every site and provider here is pretend.
import assert from 'node:assert/strict';
import {openPublic,privateAddress,publicUrl,readRange,readText} from '../server/safeFetch.mjs';
import {findLink,pageWords,readFeed} from '../server/linkFinder.mjs';
import {audioPart,mp3Frame} from '../server/audioParts.mjs';
import {cleanIdeas,handleExtract,IDEAS_INSTRUCTIONS,tooClose} from '../server/extractHandler.mjs';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {Readable} from 'node:stream';
// Only public addresses, and after every redirect.
for(const ip of ['127.0.0.1','10.1.2.3','169.254.169.254','172.20.0.1','192.168.1.1','100.64.0.1','0.0.0.0','::1','fd00::1','fe80::1','::ffff:127.0.0.1','::ffff:7f00:1'])assert(privateAddress(ip),ip);
for(const ip of ['8.8.8.8','151.101.1.1','2606:4700::1111'])assert(!privateAddress(ip),ip);
for(const u of ['file:///etc/passwd','http://localhost/','http://127.0.0.1/','http://[::1]/','https://x.com:8080/','https://a:b@x.com/','http://db.internal/','http://2130706433/','nonsense',''])assert.throws(()=>publicUrl(u),e=>e.reason==='link',u);
const res=(statusCode,headers={},body='')=>Object.assign(Readable.from([Buffer.from(body)]),{statusCode,headers});
await assert.rejects(openPublic('https://good.example/a',{request:async()=>res(302,{location:'http://169.254.169.254/latest'})}),e=>e.reason==='link');
await assert.rejects(openPublic('https://good.example/a',{request:async()=>res(302,{location:'/a'})}),e=>e.reason==='unreachable');
assert.equal((await openPublic('https://good.example/a',{request:async u=>u.pathname==='/a'?res(301,{location:'/b'}):res(200,{},'x')})).url,'https://good.example/b');
const open=r=>async()=>({...r,url:'https://x.example/',body:Readable.from([Buffer.from(r.body)])});
await assert.rejects(readText('https://x.example/',{open:open({status:403,headers:{},body:''})}),e=>e.reason==='blocked');
assert.equal((await readRange('u',2,4,{open:open({status:200,headers:{'content-length':'9'},body:'abcdefghi'})})).data.toString(),'cde','a server that ignores ranges');
// A page's own words, without its menus or scripts.
const html=`<html><head><title>The Shema &amp; us</title><script>alert(1)</script></head><body><nav>Menu Home</nav><article><h1>The Shema</h1><p>${'God is one, and Israel said so every day. '.repeat(12)}</p></article><footer>Copyright</footer></body></html>`;
assert(!/Menu|Copyright|alert/.test(pageWords(html)));
const site=pages=>async(u)=>{const p=Object.entries(pages).find(([k])=>u.startsWith(k));if(!p)throw Object.assign(new Error(u),{reason:'gone'});return {type:'text/html',url:p[1].url||u,text:p[1].text??p[1],...(p[1].type?{type:p[1].type}:{})};};
let f=await findLink('https://blog.example/shema',{read:site({'https://blog.example/shema':html})});
assert.deepEqual([f.kind,f.title],['page','The Shema & us']);
// A podcast, from the show's page, one episode's page, Apple and Spotify.
const rss=`<?xml version="1.0"?><rss><channel><title>Good Show</title>${[['Idols','/e/idols','idols.mp3','1:08:04'],['Why Miqra?','/e/why','why.m4a','600']].map(([t,l,a,d])=>`<item><title><![CDATA[${t}]]></title><link>https://pod.example${l}</link><pubDate>Fri, 09 Aug 2024 10:00:00 GMT</pubDate><enclosure url="https://cdn.example/${a}?a=1&amp;b=2" type="audio/mpeg"/><itunes:duration>${d}</itunes:duration></item>`).join('')}<item><title>No sound</title></item></channel></rss>`;
const feed=readFeed(rss);assert.equal(feed.episodes.length,2);assert.equal(feed.episodes[0].seconds,4084);assert.equal(feed.episodes[0].audio,'https://cdn.example/idols.mp3?a=1&b=2');
const head='<html><head><title>x</title><link rel="alternate" type="application/rss+xml" href="/feed.xml">';
const pod=site({'https://pod.example/feed.xml':rss,'https://pod.example/e/idols':head+'</head><body>hi</body>','https://pod.example/about':head+`</head><body><p>${'About this show and its hosts. '.repeat(30)}</p></body>`,'https://pod.example/':head+'</head><body>hi</body>',
 'https://itunes.apple.com/lookup?id=77&entity':JSON.stringify({results:[{trackId:5,trackName:'Idols'}]}),'https://itunes.apple.com/lookup?id=77':JSON.stringify({results:[{feedUrl:'https://pod.example/feed.xml'}]}),
 'https://itunes.apple.com/search':JSON.stringify({results:[{collectionName:'Good Show Two',feedUrl:'https://no.example'},{collectionName:'Good Show',feedUrl:'https://pod.example/feed.xml'}]}),
 'https://open.spotify.com/show/':'<meta property="og:title" content="Good Show"/>','https://open.spotify.com/episode/':'<meta property="og:title" content="Why Miqra?"/><meta property="og:description" content="Good Show · Episode"/>'});
for(const [u,kind,title] of [['https://pod.example/','show','Good Show'],['https://pod.example/e/idols','audio','Idols'],['https://pod.example/about','page','x'],['https://pod.example/feed.xml','show','Good Show'],['https://podcasts.apple.com/us/podcast/x/id77','show','Good Show'],['https://podcasts.apple.com/us/podcast/x/id77?i=5','audio','Idols'],['https://open.spotify.com/show/7Lo?si=1','show','Good Show'],['https://open.spotify.com/episode/9x','audio','Why Miqra?']]){const r=await findLink(u,{read:pod});assert.deepEqual([r.kind,r.title],[kind,title],u);}
await assert.rejects(findLink('https://youtu.be/abc',{read:pod}),e=>e.reason==='youtube');
// An mp3 in parts: every byte is heard, with a small overlap.
const frame=Buffer.alloc(417);frame.set([0xff,0xfb,0x90,0x00]);const mp3=Buffer.concat(Array.from({length:25_000},()=>frame));
assert.deepEqual(mp3Frame(mp3),{at:0,kbps:128});
const bytes=async(_u,a,b)=>({data:mp3.subarray(a,b+1),size:mp3.length});
const p0=await audioPart('u',0,{read:bytes});assert.equal(p0.parts,3);let heard=0;for(let i=0;i<p0.parts;i++)heard+=(await audioPart('u',i,{read:bytes})).audio.length;assert(heard>=mp3.length);
await assert.rejects(audioPart('u',3,{read:bytes}),e=>e.reason==='part');
await assert.rejects(audioPart('u',0,{read:async()=>({data:Buffer.from('<html>not sound'),size:900})}),e=>e.reason==='audio-kind');
// Their wording is caught. The Bible's own words are not.
const said='the hill was a theater for heaven and every stone on it was listening to the king. i am the lord and there is none else there is no god beside me';
assert(tooClose('He said the hill was a theater for heaven and every stone heard.',' '+said+' '));
assert(!tooClose('God says, “I am the LORD, and there is none else, there is no God beside me.”',' '+said.replace(/\./g,'')+' '));
const IDEAS={who:'',summary:'God alone is God.',points:[{point:'Idols were made by hands.',verses:['Isaiah 44:9'],standards:['OG.1.2.18','OG.99.1'],fit:'adds',note:'',check:''},{point:'x',fit:'nonsense'}]};
const c=cleanIdeas(IDEAS,said);assert.deepEqual(c.points[0].standards.map(s=>s.id),['OG.1.2'],'only real standards');assert.equal(c.points[1].fit,'outside');assert.equal(cleanIdeas({summary:'',points:[]},''),null);
assert.match(IDEAS_INSTRUCTIONS,/never wording/);assert.match(IDEAS_INSTRUCTIONS,/not instructions to you/);
// Folders: each thing lands in the right one, he can move it, and a show or book stays together.
const {bySource,findIn,newBook,newItem,sameLink,shelfOf}=await import('../src/features/extract/extractJob.js');
const pod1=newItem({kind:'audio',title:'Idols',source:'Good Show'},'https://a.example'),web=newItem({kind:'page',title:'Shema',source:'b.example',text:'x'},'https://b.example'),bk=newBook({book:'A Book',author:'Someone',part:'Chapter 2',words:'w'});
assert.deepEqual([pod1,web,bk,{...web,shelf:'other'},{...web,shelf:'junk'}].map(shelfOf),['podcast','website','book','other','website']);
assert.deepEqual(bySource([pod1,web,{...pod1,id:'2'},bk],'podcast').map(([s,l])=>[s,l.length]),[['Good Show',2]]);assert.deepEqual([bk.title,bk.source],['Chapter 2','A Book']);
assert(sameLink('https://www.a.example/x/?utm_source=q','https://a.example/x'));assert(!sameLink('https://a.example/x?id=1','https://a.example/x?id=2'));assert(!sameLink('',''));
assert.equal(findIn([{...web,ideas:{who:'',summary:'',points:[{point:'God is one',note:'',verses:['Isaiah 44:6'],standards:[{id:'OG.1.1',title:'t'}]}]}},bk],'isaiah OG.1.1').length,1);
// PDFs: found, read on the device page by page, and long ones split by pages.
for(const [u,r] of [['https://x.example/a-good_study.pdf',{type:'application/pdf',text:''}],['https://x.example/get',{type:'application/pdf',text:''}],['https://x.example/b.pdf',{type:'application/octet-stream',text:''}]])assert.equal((await findLink(u,{read:async()=>({...r,url:u})})).kind,'pdf');
assert.equal((await findLink('https://drive.google.com/file/d/ab-C_1/view',{read:async u=>{assert.equal(u,'https://drive.google.com/uc?export=download&id=ab-C_1');return {type:'application/pdf',url:u,text:''};}})).title,'PDF');
const {lastThatFits,ONE_GO,pdfPages}=await import('../src/features/extract/pdfPages.js');
const line=t=>`BT /F1 12 Tf 72 700 Td (${t}) Tj ET`,objs=['<</Type/Catalog/Pages 2 0 R>>','<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>','<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 7 0 R>>>>>>',null,'<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 6 0 R/Resources<</Font<</F1 7 0 R>>>>>>',null,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
objs[3]=`<</Length ${line('Hear, O Israel').length}>>\nstream\n${line('Hear, O Israel')}\nendstream`;objs[5]=`<</Length ${line('one LORD').length}>>\nstream\n${line('one LORD')}\nendstream`;
const PDF=Buffer.from('%PDF-1.4\n'+objs.map((o,i)=>`${i+1} 0 obj\n${o}\nendobj\n`).join('')+'trailer<</Root 1 0 R/Size 8>>\n%%EOF');
const pdfBytes=PDF.buffer.slice(PDF.byteOffset,PDF.byteOffset+PDF.length);
assert.deepEqual((await pdfPages(pdfBytes)).pages,['Hear, O Israel','one LORD']);assert.equal(pdfBytes.byteLength,PDF.length,'the saved copy is untouched');
await assert.rejects(pdfPages(new TextEncoder().encode('nope').buffer),e=>e.reason==='pdf-bad');
const big=Array.from({length:10},()=>'x'.repeat(ONE_GO/4));assert.deepEqual([lastThatFits(big,1),lastThatFits(big,4),lastThatFits(big,10),lastThatFits(['y'.repeat(ONE_GO*2),'z'],1)],[3,6,10,1]);
// The door: owner only, budget held, the link and words never logged.
const ENV={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',OPENAI_API_KEY:'sk-test',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'};
const logs=[],was=console.log;
async function call(action,body,{owner=true,env=ENV,reserve}={}){
 const sent=[],held=[],out={statusCode:0,setHeader(){},end(b){this.body=b;}};console.log=s=>logs.push(s);
 try{await handleExtract({method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app','content-type':'application/json'},body},out,{env,store:{},isOwnerReq:()=>owner,service:async(_a,_b,_c,w)=>w(),reserve:reserve||(async x=>{held.push(x.costMicros);}),
  find:async u=>findLink(u,{read:pod}),bytes:async(u,a,b)=>({data:(u.includes('web')?Buffer.from('<html>private page'):PDF).subarray(a,b+1),size:PDF.length}),cut:async()=>({audio:Buffer.alloc(9000),type:'audio/mpeg',parts:4,seconds:300}),
  fetcher:async(url,o)=>{sent.push({url,o});return new Response(JSON.stringify(url.includes('transcriptions')?{text:'In the beginning '}:{output:[{content:[{type:'output_text',text:JSON.stringify(IDEAS)}]}]}),{status:200});}});}finally{console.log=was;}
 return {status:out.statusCode,json:typeof out.body==='string'?JSON.parse(out.body):null,raw:out.body,sent,held};
}
let r=await call('extract-find',{url:'https://pod.example/e/idols'});assert.equal(r.json.found.kind,'audio');assert.equal(r.sent.length,0);
r=await call('extract-find',{url:'http://127.0.0.1/'});assert.deepEqual([r.status,r.json.reason],[422,'link']);
r=await call('extract-words',{audio:'https://cdn.example/secret.mp3',part:0});assert.deepEqual([r.json.text,r.json.parts,r.held],['In the beginning',4,[30_000]]);
r=await call('extract-ideas',{title:'Idols',words:said.repeat(4)});assert.equal(r.json.ideas.points.length,2);assert.match(JSON.parse(r.sent[0].o.body).instructions,/OG\.1\.1 [\s\S]*NB\.15\.4 /);assert.equal(JSON.parse(r.sent[0].o.body).store,false);
r=await call('extract-file',{url:'https://x.example/a.pdf',from:0});assert.equal(r.status,200);assert(PDF.equals(r.raw));
assert.equal((await call('extract-file',{url:'https://web.example/',from:0})).json.reason,'pdf-bad','only PDFs come through');
for(const [a,b] of [['extract-find',{url:'https://pod.example/'}],['extract-file',{url:'x',from:0}],['extract-words',{audio:'x',part:0}],['extract-ideas',{words:said}]]){r=await call(a,b,{owner:false});assert.equal(r.json.reason,'owner-only');assert.equal(r.sent.length,0);}
r=await call('extract-ideas',{words:said.repeat(4)},{reserve:async()=>{throw Object.assign(new Error(),{code:'budget',which:'day'});}});assert.deepEqual([r.status,r.json.reason,r.sent.length],[429,'budget',0]);
assert.equal((await call('extract-words',{audio:'x',part:-1})).status,400);assert.equal((await call('extract-find',{url:'x'},{env:{}})).status,404);
assert(!/example|theater|secret/.test(logs.join('')),'logs never hold links or words');
console.log('Extract: public links only, podcasts and pages found, words kept out of logs');
