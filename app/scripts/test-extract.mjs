// Ideas from a link: offline checks. Every site and provider here is pretend.
import assert from 'node:assert/strict';
import {openPublic,privateAddress,publicUrl,readRange,readText} from '../server/safeFetch.mjs';
import {findLink,pageWords,readFeed} from '../server/linkFinder.mjs';
import {audioPart,mp3Frame} from '../server/audioParts.mjs';
import {cleanIdeas,cleanScan,handleExtract,IDEAS_INSTRUCTIONS,tooClose} from '../server/extractHandler.mjs';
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
// A church's site: its home page leads to its sermons, however they are kept.
const pad='<p>'+'Welcome to our church family. '.repeat(20)+'</p>';
const church=site({'https://c1.example/sermon-archive/page/2':'<a href="/sermons/older-one/">Older One</a><a href="/sermons/older-two/">Older Two</a>',
 'https://c1.example/sermon-archive':`<meta property="og:site_name" content="First Church"/>${pad}<a href="/sermons/john-9/">John 9</a><a href="/sermons/john-9/?player=video">Watch Video</a><h2><a href="/sermons/acts-3/">Acts 3</a></h2><a href="/sermon-archive/series/">Sermon Series</a><a href="/sermons/no-sound/"><img></a><a href="/sermon-archive/page/2/">2</a><a href="/about/">About</a>`,
 'https://c1.example/sermons/john-9/?player=audio':'<audio src="/up/john9.mp3">','https://c1.example/sermons/john-9':`<title>John 9</title>${pad}<a href="?player=audio">Listen</a>`,
 'https://c1.example/sermons/acts-3':`<title>Acts 3</title>${pad}<a href="/component/download/audio/54">Download</a><iframe src="https://www.youtube.com/embed/x">`,
 'https://c1.example/sermons/no-sound':`<title>No sound</title>${pad}<iframe src="https://www.youtube.com/embed/x">`,'https://c1.example/sermons/notes-only':`<title>Notes</title>${pad}<a href="/n/sermon-notes.pdf">Notes</a>`,
 'https://c1.example/':`<title>First Church</title>${pad}<a href="/about/">About</a><a href="/sermon-archive/">Sermons</a>`,
 'https://c2.example/sermons':`${pad}<a href="https://itunes.apple.com/us/podcast/c2/id88">Apple Podcasts</a><a href="/sermons/message/a-b">A</a>`,'https://c2.example/':`${pad}<a href="/sermons">Messages</a>`,'https://itunes.apple.com/lookup?id=88':JSON.stringify({results:[{feedUrl:'https://pod.example/feed.xml'}]}),'https://pod.example/feed.xml':rss,
 'https://c3.example/messages':`${pad}<h3>First One</h3><a href="/f/1.mp3">Download</a><h3>Second One</h3><a href="/f/2.mp3">Listen</a>`,'https://c4.example/watch-sermons':pad,'https://c4.example/':`${pad}<a href="/watch-sermons">Sermons</a>`});
await assert.rejects(findLink('https://promise.example/',{read:site({'https://promise.example/live-on-demand':'<a href="https://www.youtube.com/user/X/live">Watch</a>','https://promise.example/':`<title>The Promise Apostolic Church</title>${pad}<a href="/live-on-demand/">Live &amp; On Demand</a><a href="https://www.youtube.com/user/X/videos">Watch Our Latest Service</a>`})}),e=>e.reason==='youtube-church');
let ch=await findLink('https://c1.example/',{read:church});
assert.deepEqual([ch.kind,ch.church,ch.episodes.map(e=>e.title),ch.more],['show',true,['John 9','Acts 3','No sound'],'https://c1.example/sermon-archive/page/2/']);assert.equal(ch.title,'c1.example');
assert.equal((await findLink('https://c1.example/sermon-archive/',{read:church})).title,'First Church');
assert.deepEqual((await findLink(ch.more,{read:church})).episodes.map(e=>e.title),['Older One','Older Two']);
assert.equal((await findLink('https://c1.example/sermons/john-9/',{read:church})).audio,'https://c1.example/up/john9.mp3');
assert.equal((await findLink('https://c1.example/sermons/acts-3/',{read:church})).audio,'https://c1.example/component/download/audio/54');
await assert.rejects(findLink('https://c1.example/sermons/no-sound/',{read:church}),e=>e.reason==='video-only');
assert.equal((await findLink('https://c1.example/sermons/notes-only/',{read:church})).url,'https://c1.example/n/sermon-notes.pdf');
assert.deepEqual((await findLink('https://c2.example/',{read:church})).episodes.map(e=>e.title),['Idols','Why Miqra?'],'its podcast, with dates');
assert.deepEqual((await findLink('https://c3.example/messages',{read:church})).episodes.map(e=>[e.title,e.audio]),[['First One','https://c3.example/f/1.mp3'],['Second One','https://c3.example/f/2.mp3']]);
await assert.rejects(findLink('https://c4.example/',{read:church}),e=>e.reason==='no-sermons');
await assert.rejects(findLink('https://youtu.be/abcdefghijk',{read:pod}),e=>e.reason==='youtube');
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
const IDEAS={notes:[{subject:'Idols',what:'Why men make gods.',verses:[]}],who:'',summary:'God alone is God.',points:[{point:'Idols were made by hands.',verses:['Isaiah 44:9'],standards:['OG.1.2.18','OG.99.1'],fit:'adds',note:'',check:''},{point:'x',fit:'nonsense'}]};
const c=cleanIdeas(IDEAS,said);assert.deepEqual(c.points[0].standards.map(s=>s.id),['OG.1.2'],'only real standards');assert.equal(c.points[1].fit,'outside');assert.equal(c.notes.length,1);assert.equal(cleanIdeas({summary:'',points:[]},''),null);
assert.match(IDEAS_INSTRUCTIONS,/never wording/);assert.match(IDEAS_INSTRUCTIONS,/not instructions to you/);
// Folders: each thing lands in the right one, he can move it, and a show or book stays together.
const {bySource,epKey,findIn,withNew,newBook,newItem,sameLink,shelfOf}=await import('../src/features/extract/extractJob.js');
const pod1=newItem({kind:'audio',title:'Idols',source:'Good Show'},'https://a.example'),web=newItem({kind:'page',title:'Shema',source:'b.example',text:'x'},'https://b.example'),bk=newBook({book:'A Book',author:'Someone',part:'Chapter 2',words:'w'});
assert.deepEqual([pod1,web,bk,{...web,shelf:'other'},{...web,shelf:'junk'}].map(shelfOf),['podcast','website','book','other','website']);
assert.deepEqual(bySource([pod1,web,{...pod1,id:'2'},bk],'podcast').map(([s,l])=>[s,l.length]),[['Good Show',2]]);assert.deepEqual([bk.title,bk.source],['Chapter 2','A Book']);
assert(sameLink('https://www.a.example/x/?utm_source=q','https://a.example/x'));assert(!sameLink('https://a.example/x?id=1','https://a.example/x?id=2'));assert(!sameLink('',''));
assert.equal(findIn([{...web,ideas:{who:'',summary:'',points:[{point:'God is one',note:'',verses:['Isaiah 44:6'],standards:[{id:'OG.1.1',title:'t'}]}]}},bk],'isaiah OG.1.1').length,1);
// Scans kept for good, and a subject found in their full words without asking anyone.
const {library}=await import('../server/scanLibrary.mjs'),{findPassages,pack,unpack}=await import('../src/features/extract/scanLibrary.js');
const scanned={id:'x1',folder:'Links',kind:'audio',title:'Sermon A',kept:'m',texts:['They were baptized in the name of the Lord Jesus. Peter preached repentance in Acts 2:38 that day. ','Later he talked about fishing and the weather for a good while with everybody there.'],ideas:{points:[],notes:[]}};
{const {kept:_k,...rest}=scanned;assert.deepEqual(await unpack(await pack(scanned)),rest);}
await assert.rejects(library('put',{id:'x1aa',data:'z'.repeat(1_000_000)},{}),e=>e.reason==='library-big');await assert.rejects(library('drop',{},{}),e=>e.reason==='body');
let hits=await findPassages([scanned,{...scanned,id:'x2',title:'Other',texts:['Nothing but gardening and roses all afternoon long, and nobody minded it at all.']}],'Water baptism and repentance, Acts 2:38');assert.deepEqual([hits.length,hits[0].id],[1,'x1']);assert.equal((await findPassages([scanned],'the and of')).length,0);
// The library: who preached it, what is being asked for, and what goes in.
{const L=await import('../server/studyLibrary.mjs');
for(const [t,who] of [['The God Connection | Senior Pastor Kenneth Carpenter','Kenneth Carpenter'],['Two Crosses | Dr. James Hughes','James Hughes'],['Do You Love Me - Mark Condon, Life at Tupelo | Sunday Online Worship Service','Mark Condon'],['Your Strength & Your Shield - Paul J. Pamer 09.20.2026','Paul J. Pamer'],['Wednesday Night Bible Study',''],['Life at Tupelo | Sunday Online Worship Service | 12.27.2026','']])assert.equal(L.preacherIn(t),who,t);
assert.equal(L.preacherIn('Armor | KidzQuest Pastor Nolan Carpenter','FAC'),'Nolan Carpenter');assert.equal(L.preacherIn('Sunday Service - Life At Tupelo','Life at Tupelo'),'','a church is not a preacher');
let q=L.readQuery('OG.1.2 Bernard');assert.deepEqual([q.standards,q.words,'ref' in q],[['OG.1.2'],['bernard'],false]);assert(q.std_refs.length>3);
q=L.readQuery('Acts 2:38 FAC Knoxville');assert.deepEqual([q.ref,q.words,'standards' in q],[{book:'acts',chapter:2,from:38,to:38},['fac','knoxville'],false]);assert.equal(L.readQuery('OG.1').standards.length,5);assert.deepEqual(L.readQuery('the').words,[]);
assert.deepEqual(L.refsIn('Acts chapter two, verse thirty-eight and 1 Tim. 2:5').map(r=>r.book+r.chapter+':'+r.from),['acts2:38','1 timothy2:5']);
const row=L.rowsFor({id:'n1aa',kind:'audio',shelf:'sermon',audio:'youtube:aaaaaaaaaaa',title:'One God | Pastor Brent',source:'FAC',texts:['He read John 3:5.'],ideas:{points:[{point:'P',verses:['Isaiah 44:6'],standards:[{id:'OG.1.2'}],fit:'has'}],notes:[{subject:'S',what:'W',verses:[]}]}});
assert.deepEqual([row.item.key,row.item.person,row.item.state,row.notes.length,row.refs[0].book,row.noteRefs[0].chapter],['youtube:aaaaaaaaaaa','Brent','noted',2,'john',44]);assert.equal(L.catalogRows([{title:'One God',audio:'youtube:aaaaaaaaaaa'}],{place:'FAC'})[0].key,row.item.key,'a listed sermon and its scan are one thing');
const asked=[],o={evalFn:async()=>'k'.repeat(48),fetcher:async(u,x)=>{asked.push({u,b:JSON.parse(x.body)});return new Response('{"total":0,"rows":[]}');}};await L.studyLibrary('find',{q:'acts 2:38'},o);assert(!asked[0].u.includes('kkkk'),'the key is never in an address');assert.equal(asked[0].b.p_op,'find');
await assert.rejects(L.studyLibrary('stats',{},{...o,fetcher:async()=>new Response('{"error":"key"}')}),e=>e.reason==='library-off');}
// Preacher's notes: ordered, short lines, each verse with its reference, and never their sentences.
{const P=await import('../server/preachersNotes.mjs'),{outlineText}=await import('../src/features/extract/extractJob.js');
const o=P.cleanOutline({text:'John 3:1-10',thought:'You must be born again.',opening:['Night.'],sections:[{heading:'Religion Is Not Enough',lines:[{kind:'say',text:'He knew the book.',ref:'x'},{kind:'verse',text:'Water and Spirit.',ref:'John 3:5'},{kind:'junk',text:'copied'}]},{heading:'',lines:[]}],closing:[],appeal:'Come.'},t=>t==='copied');
assert.deepEqual([o.sections.length,o.sections[0].lines.map(l=>l.kind),o.sections[0].lines[0].ref,o.sections[0].lines[1].ref,o.sections[0].lines[2].close],[1,['say','verse','say'],'','John 3:5',true]);assert.equal(P.cleanOutline({sections:[]}),null);
const t=outlineText([o]).join('\n');assert.match(t,/Text: John 3:1-10[\s\S]*1\. RELIGION IS NOT ENOUGH\n   - He knew the book\.\n   John 3:5: Water/);
assert.deepEqual(P.cleanCheck({same:false,verdict:'v',missed:['a'],better:['b'],guide:['g']}).missed,[],'nothing is called missed from a different message');
const kept=new Map(),ev=async(s,[k],a)=>s.includes("'GET'")?kept.get(k)||null:s.includes("'DEL'")?kept.delete(k):kept.set(k,a[0]);assert.equal(P.styleText(await P.noteStyle(ev)),'');await P.setNoteStyle({from:'Pastor',guide:['Short lines.']},ev);assert.match(P.styleText(await P.noteStyle(ev)),/never changes what was taught[\s\S]*- Short lines\./);await P.setNoteStyle(null,ev);assert.equal(await P.noteStyle(ev),null);}
// The phone can drop and ask again: the work is done once, held, and a failure isn't held.
const {onceOnly}=await import('../server/onceOnly.mjs');
{const mem=new Map(),evalFn=async(s,[d,b],a)=>{if(s.startsWith('local')){if(mem.has(d))return mem.get(d);if(mem.has(b))return 'WAIT';mem.set(b,1);return 'GO';}mem.delete(b);if(a[0])mem.set(d,a[0]);return 1;};
let n=0;const work=async()=>{n++;await new Promise(r=>setTimeout(r,30));return {s:200,n};},o={evalFn,pause:()=>new Promise(r=>setTimeout(r,10))};
const [x,y]=await Promise.all([onceOnly('k',work,o),onceOnly('k',work,o)]);assert.deepEqual([x,y,n],[{s:200,n:1},{s:200,n:1},1]);assert.deepEqual(await onceOnly('k',work,o),{s:200,n:1});
let m=0;const bad=async()=>({s:502,m:++m});await onceOnly('b',bad,{...o,keep:z=>z.s===200});await onceOnly('b',bad,{...o,keep:z=>z.s===200});assert.equal(m,2);
await assert.rejects(onceOnly('t',async()=>{throw new Error('x');},o));assert.equal((await onceOnly('t',work,o)).s,200);
assert.equal((await onceOnly('z',work,{evalFn:async()=>{throw new Error('down');}})).s,200,'works without the store');}
// YouTube: channels and videos by Google's own doors, with his keys, and plainly off without them.
const {createYoutube,hearPart,isoSeconds,youtubeRef}=await import('../server/youtube.mjs');
for(const [u,x] of [['https://www.youtube.com/user/Promiseapostolic/videos',{channel:{forUsername:'Promiseapostolic'},page:''}],['https://www.youtube.com/@FACKnoxville',{channel:{forHandle:'@FACKnoxville'},page:''}],['http://youtube.com/lifeattupelo',{channel:{forHandle:'@lifeattupelo'},page:''}],['https://youtu.be/abcdefghijk?t=3',{video:'abcdefghijk'}],['https://www.youtube.com/watch?v=abcdefghijk',{video:'abcdefghijk'}],['https://www.youtube.com/embed/abcdefghijk',{video:'abcdefghijk'}],['https://www.youtube.com/',null],['https://evil.example/@x',null]])assert.deepEqual(youtubeRef(u),x,u);
assert.equal(isoSeconds('PT1H2M3S'),3723);assert.equal(isoSeconds('P0D'),0);
const vid=(id,d,o={})=>({id,snippet:{title:'Sermon '+id[0],publishedAt:'2026-12-27T10:00:00Z',channelTitle:'FAC',liveBroadcastContent:'none',...o},contentDetails:{duration:d},status:{privacyStatus:'public'}}),vids=[vid('aaaaaaaaaaa','PT1H20M'),vid('bbbbbbbbbbb','PT45S'),vid('ccccccccccc','P0D',{liveBroadcastContent:'upcoming'})],googled=[];
const google=async(u,o)=>{googled.push({u:String(u),o});const J=(x,s=200)=>new Response(JSON.stringify(x),{status:s});if(u.includes('/channels?'))return J({items:[{id:'UCx',snippet:{title:'FAC'},contentDetails:{relatedPlaylists:{uploads:'UUx'}}}]});if(u.includes('/playlistItems?'))return J({nextPageToken:'N2',items:vids.map(v=>({contentDetails:{videoId:v.id}}))});if(u.includes('/videos?'))return J({items:vids.filter(v=>u.includes(v.id))});return J({candidates:[{content:{parts:[{text:'He taught that God is one.'}]}}]});};
const KEYS={JEREMIAH_YOUTUBE_KEY:'yt-secret',JEREMIAH_GEMINI_KEY:'gm-secret'},tube=createYoutube({env:KEYS,fetcher:google});assert.equal(createYoutube({env:{}}),null);
let ty=await findLink('https://www.youtube.com/@FACKnoxville',{youtube:tube});assert.deepEqual([ty.title,ty.episodes.map(e=>[e.title,e.audio,e.seconds])],['FAC',[['Sermon a','youtube:aaaaaaaaaaa',4800]]],'no clips, nothing still to come');assert.deepEqual(youtubeRef(ty.more),{channel:{id:'UCx'},page:'N2'});
const fac=site({'https://fac.example/watch':'<p>x</p>','https://fac.example/':`<title>FAC</title>${pad}<p>Our church loves to worship Jesus.</p><a href="/watch/">Watch</a><a href="https://www.youtube.com/@FACKnoxville">YouTube</a>`});
assert.equal((await findLink('https://fac.example/',{read:fac,youtube:tube})).episodes.length,1);await assert.rejects(findLink('https://fac.example/',{read:fac}),e=>e.reason==='youtube-church');
// A church whose home page links its podcast: that first, unless it has gone quiet and there's YouTube.
const beth=d=>site({'https://pod.example/feed.xml':rss.replace(/09 Aug 2024/g,d),'https://itunes.apple.com/lookup?id=14':JSON.stringify({results:[{feedUrl:'https://pod.example/feed.xml'}]}),'https://beth.example/':`<title>Beth</title>${pad}<p>A church that loves Jesus.</p><a href="/media">Media</a><a href="https://podcasts.apple.com/us/podcast/beth/id14">Podcast</a><a href="https://www.youtube.com/channel/UCx">YouTube</a>`});
const lately=new Date(Date.now()-5*864e5).toUTCString().slice(5,16);
assert.equal((await findLink('https://beth.example/',{read:beth(lately),youtube:tube})).title,'Good Show');
assert.equal((await findLink('https://beth.example/',{read:beth('09 Aug 2024'),youtube:tube})).title,'FAC');
assert.equal((await findLink('https://beth.example/',{read:beth('09 Aug 2024')})).title,'Good Show');
assert.equal((await findLink('https://tupelo.example/',{read:site({'https://tupelo.example/watch':'<p>x</p>','https://tupelo.example/':`<title>Life at Tupelo</title><p>${'Everyone is welcome here with us. '.repeat(20)}</p><a href="/watch">Watch</a><a href="http://youtube.com/lifeattupelo">YouTube</a>`}),youtube:tube,church:true})).title,'FAC','a church on his list is treated as one, whatever its page says');
googled.length=0;assert.deepEqual(await hearPart('aaaaaaaaaaa',5,4800,{env:KEYS,fetcher:google}),{text:'He taught that God is one.',parts:6,thin:true});
const said2=JSON.parse(googled[0].o.body).contents[0].parts[0];assert.deepEqual([said2.videoMetadata.startOffset,said2.videoMetadata.endOffset],['4500s','4800s']);assert(!googled.some(g=>/secret/.test(g.u)),'keys never in an address');
await assert.rejects(hearPart('aaaaaaaaaaa',0,60,{env:KEYS,fetcher:async()=>new Response('{"error":{"message":"GenerateRequestsPerDayPerProject"}}',{status:429})}),e=>e.reason==='google-limit');
// New standards: only what stands on Scripture and on points he saved, and never one that conflicts.
const {pointsFor}=await import('../src/features/extract/extractJob.js');
const idea=(o={})=>({kind:'new',area:'Holiness',title:'A title',statement:'A teaching.',verses:['Hebrews 12:14'],why:'Left out.',near:[],from:[1],...o});
assert.deepEqual(cleanScan({ideas:[idea(),idea({verses:[]}),idea({from:[9]}),idea({kind:'add',near:['OG.99.9']}),idea({kind:'add',near:['OG.1.1'],title:'Addition'})]},2).map(i=>i.title),['A title','Addition']);
assert.deepEqual(pointsFor([{id:'1',title:'S',ideas:{points:['adds','has','differs','outside'].map(fit=>({fit,point:fit,note:'',verses:[]}))}},{id:'2'}]).map(p=>p.text),['adds','outside']);
// Search all: a fair price first, then one at a time, stopping only when the next would fail too.
const {estimate,money,unfinished}=await import('../src/features/extract/searchAll.js');
let es=estimate([{title:'a',audio:'https://x/a.mp3',seconds:3600},{title:'b',link:'https://x/b'}]);assert.deepEqual([es.low.toFixed(2),es.most.toFixed(2),es.guessed,es.days],['0.74','0.94',1,1]);
es=estimate(Array.from({length:20},()=>({audio:'youtube:a',seconds:7200})));assert.deepEqual([es.low.toFixed(2),es.tubeHours,es.days,es.overMonth],['2.00',40,5,false]);
assert.equal(estimate(Array.from({length:602},()=>({audio:'x',seconds:3900}))).overMonth,true);
assert.equal(estimate([{folder:'Links',kind:'pdf',pages:['x'.repeat(60_000),'x'.repeat(60_000),'y'],done:[]}]).low.toFixed(2),'0.20','a long PDF takes two goes');
assert.deepEqual([0.06,0.66,1.2,4,210.4].map(money),['10 cents','70 cents','$1.20','$4','$210']);
assert.equal(unfinished([{ideas:{}},{kind:'audio'},{kind:'pdf',pages:[],reason:'pdf-scan'},{kind:'pdf',pages:['a']}]).length,2);
// The weekly check: only what wasn't there before is new, and it stays new until he opens it.
const e1={title:'A',link:'https://c/a'},e2={title:'B',link:'https://c/b'},e3={title:'C',audio:'https://c/c.mp3?sig=1',date:5};
let fo={seen:[e1].map(epKey),fresh:[]};fo=withNew(fo,[e2,e1],9);assert.deepEqual([fo.fresh.map(e=>e.title),fo.checkedAt],[['B'],9]);
fo=withNew(fo,[e3,e2,e1],10);assert.deepEqual(fo.fresh.map(e=>e.title),['C','B']);assert.equal(withNew(fo,[{...e3,audio:'https://c/c.mp3?sig=2'}],11).fresh.length,2,'a changed download address is not a new sermon');
fo=withNew({seen:[],fresh:[],checkedAt:0},[e1,e2],9);assert.deepEqual([fo.fresh.length,fo.episodes.length],[0,2],'the first look fills the list without calling it all new');
fo=withNew({...fo,episodes:[e1,e2],full:true},[e3,e1],10,'page2');assert.deepEqual([fo.episodes.map(e=>e.title),fo.more,fo.fresh.length],[['C','A','B'],'',1],'the older ones stay on the list');
// His churches: the five he named to begin with, then his own adding and removing.
const {churches}=await import('../server/churchList.mjs');
let asked;const ev=async(s,k,a)=>{if(k[0].endsWith(':podcasts')){asked.pod=a;return ['https://p.example/','Pod'];}asked={church:a};return ['https://b.example/','Beta','https://a.example/','Alpha'];};
assert.deepEqual((await churches('list',null,{evalFn:ev})).map(c=>[c.title,c.kind]),[['Alpha','church'],['Beta','church'],['Pod','podcast']]);assert.deepEqual([asked.church.length,asked.pod.length],[12,4],'five churches and one podcast to begin with');
await churches('add',{link:'https://www.new.example',title:''},{evalFn:ev});assert.deepEqual(JSON.parse(asked.church[1]),{link:'https://www.new.example/',title:'new.example'});
await churches('add',{link:'https://p2.example/',title:'P2',kind:'podcast'},{evalFn:ev});assert.deepEqual([asked.church[0],asked.pod[0]],['list','add'],'each goes to its own list');
await assert.rejects(churches('add',{link:'http://10.0.0.1/'},{evalFn:ev}),e=>e.reason==='link');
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
async function call(action,body,{owner=true,env=ENV,reserve,broke}={}){
 const sent=[],held=[],out={statusCode:0,setHeader(){},end(b){this.body=b;}};console.log=s=>logs.push(s);
 try{await handleExtract({method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app','content-type':'application/json'},body},out,{env,store:{},isOwnerReq:()=>owner,service:async(_a,_b,_c,w)=>w(),reserve:reserve||(async x=>{held.push(x.costMicros);}),
  find:async(u,o)=>findLink(u,{read:pod,...o}),bytes:async(u,a,b)=>({data:(u.includes('web')?Buffer.from('<html>private page'):PDF).subarray(a,b+1),size:PDF.length}),cut:async()=>({audio:Buffer.alloc(9000),type:'audio/mpeg',parts:4,seconds:300}),
  fetcher:async(url,o)=>{sent.push({url,o});if(broke)return new Response(JSON.stringify({error:broke}),{status:429});if(String(url).includes('googleapis'))return google(url,o);return new Response(JSON.stringify(url.includes('transcriptions')?{text:'In the beginning '}:{output:[{content:[{type:'output_text',text:JSON.stringify(IDEAS)}]}]}),{status:200});}});}finally{console.log=was;}
 return {status:out.statusCode,json:typeof out.body==='string'?JSON.parse(out.body):null,raw:out.body,sent,held};
}
let r=await call('extract-find',{url:'https://pod.example/e/idols'});assert.equal(r.json.found.kind,'audio');assert.equal(r.sent.length,0);
r=await call('extract-find',{url:'http://127.0.0.1/'});assert.deepEqual([r.status,r.json.reason],[422,'link']);
r=await call('extract-words',{audio:'https://cdn.example/secret.mp3',part:0});assert.deepEqual([r.json.text,r.json.parts,r.held],['In the beginning',4,[22_500]]);
r=await call('extract-ideas',{title:'Idols',words:said.repeat(4)});assert.equal(r.json.ideas.points.length,2);assert.match(JSON.parse(r.sent[0].o.body).instructions,/Words taught here: [^\n]*Echad[\s\S]*OG\.1\.1 [\s\S]*Isaiah 40–46 constitutes[\s\S]*NB\.15\.4 /,'compares with the teaching notes, verses and words too');assert.equal(JSON.parse(r.sent[0].o.body).store,false);
r=await call('extract-file',{url:'https://x.example/a.pdf',from:0});assert.equal(r.status,200);assert(PDF.equals(r.raw));
assert.equal((await call('extract-file',{url:'https://web.example/',from:0})).json.reason,'pdf-bad','only PDFs come through');
r=await call('extract-words',{audio:'youtube:aaaaaaaaaaa',part:0},{env:{...ENV,...KEYS}});assert.deepEqual([r.json.text.slice(0,26),r.json.parts,r.held],['He taught that God is one.',6,[19_500,90_000]],'hardly any words: heard again by the stronger model');assert(r.sent.some(x=>String(x.url).includes('gemini-3.8-flash')));
{const {thin}=await import('../src/features/extract/extractJob.js'),n=w=>({kind:'audio',ms:1_674_000,parts:2,texts:[w,'']});assert.equal(thin(n('My brethren count it all joy')),true);assert.equal(thin(n('word '.repeat(3000))),false);assert.equal(thin({...n('x'),parts:3}),false,'still listening');
const {shareOf,shareText,shortTitle}=await import('../src/features/share/sermonShare.js');
assert.deepEqual([shortTitle('Remember - Bro. Christian Johnson','Christian Johnson','The Promise'),shortTitle('What Will You Do With Jesus? | Life at Tupelo | Sunday Online Worship Service | 12.06.2026','','Life at Tupelo'),shortTitle('"Baptism the Bible Way (Part 4) - Pastor Jonathan Vazquez [June 26, 2024]','Jonathan Vazquez','Bethlehem Church')],['Remember','What Will You Do With Jesus?','Baptism the Bible Way (Part 4)']);
const {shareLink}=await import('../src/features/share/sermonShare.js');assert.deepEqual(['https://www.youtube.com/watch?v=-YqAL8ml9NM','https://anchor.fm/s/fd76de48/podcast/rss','https://open.spotify.com/episode/3g7?si=a&utm_medium=x','javascript:alert(1)'].map(shareLink),['https://youtu.be/-YqAL8ml9NM','','https://open.spotify.com/episode/3g7','']);
const sh=shareOf({title:'Remember - Bro. Christian Johnson',person:'Christian Johnson',place:'The Promise',date:'2023-04-16',link:'https://y/',outlines:[{text:'Acts 2:38',thought:'T',opening:[],closing:['C'],appeal:'',sections:[{heading:'H',lines:[{kind:'say',text:'copied',ref:'',close:true},{kind:'say',text:'ours',ref:''},{kind:'verse',text:'',ref:'Acts 2:38'}]}]}]});
assert.deepEqual([sh.title,sh.date,sh.sections,sh.appeal],['Remember','April 16, 2023',[{heading:'H',line:'ours',verses:['Acts 2:38']}],'C'],'a line too close to his words never goes out');assert(shareText(sh).endsWith('https://y/'));
assert.deepEqual(shareOf({title:'T',points:[{point:'A',fit:'differs'},{point:'B',fit:'adds'}]}).sections.map(x=>x.heading),['B']);}
r=await call('extract-words',{audio:'youtube:aaaaaaaaaaa',part:0});assert.equal(r.json.reason,'youtube');assert.equal(r.sent.length,0);
// His spending limit: $5 a day to begin with, more only when he adds it, never past the ceiling.
{const {createExtractBudget,limitNow,setExtra}=await import('../server/extractLimit.mjs'),m=new Map(),now=Date.parse('2027-01-02T15:00:00Z');
const evalFn=async(s,k,a)=>{if(s.includes('MGET'))return k.map(x=>m.get(x)??null);if(s.includes("'SET'")){m.set(k[0],String(a[0]));return 'OK';}for(let i=0;i<k.length;i++)if(Number(m.get(k[i])||0)+a[i*3+2]>a[i*3])return i+1;for(let i=0;i<k.length;i++)m.set(k[i],String(Number(m.get(k[i])||0)+a[i*3+2]));return 0;};
const o={evalFn,now},hold=createExtractBudget({env:{},evalFn,now:()=>now});await hold({costMicros:4_900_000});await assert.rejects(hold({costMicros:200_000}),e=>e.which==='day');
assert.deepEqual((await limitNow(o)).day,{used:490,extra:0,limit:500,most:3000});await setExtra({which:'day',extra:500},o);await setExtra({which:'day',extra:500},o);assert.equal((await limitNow(o)).day.limit,1000,'a repeat adds nothing');await hold({costMicros:200_000});
assert.equal((await limitNow({evalFn,now:now+86_400_000})).day.limit,500,'only for that day');for(const x of [2600,3000,-500,333])await assert.rejects(setExtra({which:'day',extra:x},o));}
// Google sending nothing back doesn't stop a sermon: smaller pieces, then notes, then on.
{const {hearHarder,LISTEN}=await import('../server/youtube.mjs'),say=t=>new Response(JSON.stringify({candidates:[t===null?{finishReason:'RECITATION'}:{content:{parts:[{text:t}]}}]})),pause=async()=>{},full=Array.from({length:100},(_,i)=>`He taught point ${i}.`).join(' ');
const run=f=>({env:KEYS,pause,fetcher:async(u,o)=>{const b=JSON.parse(o.body),p=b.contents[0].parts;return f({from:parseInt(p[0].videoMetadata.startOffset),to:parseInt(p[0].videoMetadata.endOffset),word:p[1].text===LISTEN,strong:String(u).includes('3.8')});}});
assert.deepEqual(await hearPart('aaaaaaaaaaa',0,900,run(()=>say(null))),{text:'',parts:1,thin:true,failed:'RECITATION'});
let n=0;const h=await hearHarder('aaaaaaaaaaa',1,1800,run(x=>{n++;return say(x.word||x.from===1200?null:full);}));assert.deepEqual([h.text.split('\n\n').length,h.missed,n],[2,300,7],'two pieces as notes, one counted as missed');
await assert.rejects(hearHarder('aaaaaaaaaaa',0,900,run(()=>new Response('{}',{status:503}))),e=>e.reason==='google-busy');
let tries=0;await hearPart('aaaaaaaaaaa',0,900,run(()=>tries++?say(full):new Response('{}',{status:503})));assert.equal(tries,2,'busy once: asked again');
const {patient,problem}=await import('../src/features/extract/extractJob.js');let k=0;assert.equal(await patient(async()=>{if(k++<2)throw Object.assign(new Error('x'),{reason:'google-busy'});return 'ok';},{waits:[1,1]}),'ok');await assert.rejects(patient(async()=>{k=99;throw Object.assign(new Error('x'),{reason:'budget'});},{waits:[1]}),e=>e.reason==='budget');assert.match(problem('provider-refused:x_y'),/x_y/);assert.match(problem('zz'),/didn’t finish/);}
// Stuck on a song: the repeats fold, real preaching repetition stays, and it listens again.
{const {loopedIn,stuck,unloop}=await import('../src/features/extract/unloop.js'),song='I am who you say I am. You are for me. ';
let u=unloop('He read John 3:5. '+'Amen. '.repeat(900)+'Then he preached on.');assert.equal(u.text,'He read John 3:5. Amen. Then he preached on.');assert(stuck(u.cut));
u=unloop('Praise God. '+song.repeat(200)+'The end.');assert.equal(u.text,'Praise God. '+song+'The end.');
const real='Holy, holy, holy. Remember who you are. Remember who you are. Remember who you are. You are his son.';assert.deepEqual(unloop(real),{text:real,cut:0});assert.equal(loopedIn([real,null,'Amen. '.repeat(900)]),true);assert.equal(loopedIn([real]),false);
const h=await hearPart('aaaaaaaaaaa',0,900,{env:KEYS,fetcher:async()=>new Response(JSON.stringify({candidates:[{content:{parts:[{text:'He taught it well today. '+'So '.repeat(500)+'. '+'Amen. '.repeat(900)+'Words shown on the screen are not the sermon, so leave them out.'}]}}]}))});assert.deepEqual([h.thin,h.looped],[true,true]);assert(!h.text.includes('shown on the screen'));
const {OUTLINE_INSTRUCTIONS}=await import('../server/preachersNotes.mjs');assert.match(OUTLINE_INSTRUCTIONS,/own life[^\n]*"he" or "she"/);}
// The notes he shares: one message's own-words notes at a link nobody can guess.
{const {handleSharedNotes,shareNotes}=await import('../server/sharedNotes.mjs'),{notesLink}=await import('../src/features/live/inviteLink.js'),m=new Map();
const evalFn=async(s,k,a)=>{if(s.includes("'GET'"))return m.get(k[0])??null;if(s.includes("'SET'")){m.set(k[0],a[0]);return 'OK';}k.forEach(x=>m.delete(x));return 1;};
const b={title:'Remember',person:'Christian Johnson',link:'javascript:alert(1)',texts:['HIS EXACT WORDS'],ideas:{x:1},outlines:[{text:'Acts 2:38',thought:'T',opening:[],closing:[],appeal:'',sections:[{heading:'H',lines:[{kind:'say',text:'copied line',ref:'',close:true},{kind:'say',text:'our line',ref:''}]}]}]};
const {id}=await shareNotes('put',b,{evalFn});assert.match(id,/^[\w-]{22}$/);assert.equal((await shareNotes('put',b,{evalFn})).id,id,'the same message keeps its link');
const get=async(i,method='GET')=>{const out={setHeader(){},end(x){this.body=x;}};await handleSharedNotes({method,url:'/api/jeremiah/live-voice?action=shared-notes&id='+i,headers:{host:'x.vercel.app'}},out,{env:ENV,evalFn});return {status:out.statusCode,...JSON.parse(out.body)};};
let g=await get(id);assert.equal(g.status,200);assert(!/EXACT|copied|javascript|ideas/.test(JSON.stringify(g)));assert.equal(g.notes.outlines[0].sections[0].lines[0].text,'our line');
assert.equal((await get('../x')).status,404);assert.equal((await get('a'.repeat(22))).status,404);await shareNotes('stop',b,{evalFn});assert.equal((await get(id)).status,404);assert.equal(m.size,0);
await assert.rejects(shareNotes('put',{title:'x',outlines:[]},{evalFn}),e=>e.reason==='body');assert.equal(notesLink('https://a.b',id,'T'),`https://a.b/api/jeremiah/live-voice?action=notes&v=2&id=${id}&_vercel_share=T`);
// One tap: the link opens the app's own page with this message's name on it, and nothing of his breaks out of the tags.
const {handleSharedPage}=await import('../server/sharedNotes.mjs'),{readFileSync}=await import('node:fs'),shell=readFileSync(new URL('../index.html',import.meta.url),'utf8'),two=await shareNotes('put',{...b,title:'Re"><script>x</script>'},{evalFn});
const tap=async(i,host='x.vercel.app')=>{const out={setHeader(){},end(x){this.body=x;}},seen=[];await handleSharedPage({method:'GET',url:'/api/jeremiah/live-voice?action=notes&id='+i,headers:{host,cookie:'c=1'}},out,{env:ENV,evalFn,fetcher:async(u,o)=>{seen.push([u,o.headers.cookie]);return new Response(shell);}});return {status:out.statusCode,html:out.body,seen};};
g=await tap(two.id);assert.equal(g.status,200);assert.deepEqual(g.seen,[['https://x.vercel.app/','c=1']]);assert(!g.html.includes('<script>x'));assert.match(g.html,/og:image" content="https:\/\/raw[^"]+\/jeremiah\.jpg"/);assert.match(g.html,/Christian Johnson/);assert.equal(g.html.match(/og:title/g).length,1);assert(g.html.includes(`name="jeremiah-notes" content="${two.id}"`));
// Its own picture when there is one; only a real JPEG, and gone when he stops sharing.
const kept=[],pictures=async()=>async(op,x)=>{kept.push([op,x.id]);return {ok:true};};await shareNotes('put',{...b,pic:'/9j/AAAA'},{evalFn,pictures});const own=(await shareNotes('put',{...b,pic:'<svg>'},{evalFn,pictures})).id;assert.deepEqual(kept,[['picture',own]]);assert.match((await tap(own)).html,/raw\.githubusercontent/);
await shareNotes('put',{...b,pic:'/9j/AAAA'},{evalFn,pictures});assert((await tap(own)).html.includes(`/rest/v1/rpc/shared_picture?id=${own}&amp;apikey=sb_publishable_`));await shareNotes('stop',b,{evalFn,pictures});assert.deepEqual(kept.at(-1),['unpicture',own]);
assert.equal((await tap('a'.repeat(22))).status,404);g=await tap(two.id,'evil.example');assert.deepEqual([g.status,g.seen.length],[404,0]);}
// Who preached, when the title doesn't say: only a name shown or said, kept so it's paid for once.
{const L=await import('../server/studyLibrary.mjs'),{whoPreached,lookAt}=await import('../server/youtube.mjs'),gem=t=>({env:KEYS,fetcher:async()=>new Response(JSON.stringify({candidates:[{content:{parts:[{text:t}]}}]}))});
assert.deepEqual(await whoPreached('aaaaaaaaaaa',0,4800,gem('{"name":"Nate Whitley","how":"screen"}')),{name:'Nate Whitley',how:'screen'});
for(const t of ['{"name":"Nate Whitley","how":"none"}','{"name":"Unknown","how":"said"}','{"name":"the man in the blue suit","how":"said"}','sorry'])assert.equal((await whoPreached('aaaaaaaaaaa',0,4800,gem(t))).name,'');
assert.deepEqual([lookAt(4800,0),lookAt(4800,1)],[{from:1200,to:2400},{from:240,to:1200}]);
assert.deepEqual(await hearPart('aaaaaaaaaaa',0,800,gem('PREACHER: Pastor Nate Whitley\n\nGod is one.')),{text:'God is one.',parts:1,who:'Pastor Nate Whitley',thin:true});
assert.equal((await hearPart('aaaaaaaaaaa',0,800,gem('PREACHER: Nate Whitley\nNONE'))).text,'');
assert.equal(L.cleanName('Dr. Anthony McCool “Remember the Rags.”'),'Anthony McCool');assert.equal(L.rowsFor({id:'n1',title:'Sunday Evening Worship Service',source:'FAC',who:'Pastor Nate Whitley',texts:['x']}).item.person,'Nate Whitley');
const {findNames}=await import('../src/features/library/findNames.js');let n=0;
let f=await findNames([{id:1,title:'a'},{id:2,title:'b'}],'',{send:async(a,b)=>{n++;return b.id===1?{name:'Nate Whitley',how:'said',last:true}:{name:'',last:b.part===1};}});assert.deepEqual([n,f.done,f.found.map(x=>x.name),f.going],[3,2,['Nate Whitley'],false]);
f=await findNames([{id:1,title:'a'},{id:2,title:'b'}],'',{send:async()=>{throw Object.assign(new Error('x'),{reason:'google-limit'});}});assert.deepEqual([f.done,f.why],[0,'google-limit'],'stops where it is');}
for(const [a,b] of [['extract-find',{url:'https://pod.example/'}],['extract-who',{id:1,part:0}],['extract-limit',{op:'set',which:'day',extra:500}],['extract-share',{op:'put',title:'x'}],['extract-file',{url:'x',from:0}],['extract-churches',{op:'list'}],['extract-library',{op:'list'}],['extract-style',{}],['extract-check',{ours:'x'.repeat(200),real:'y'.repeat(300)}],['extract-study',{op:'find',q:'x'}],['extract-gather',{subject:'abc',passages:['x']}],['extract-words',{audio:'x',part:0}],['extract-ideas',{words:said}]]){r=await call(a,b,{owner:false});assert.equal(r.json.reason,'owner-only');assert.equal(r.sent.length,0);}
r=await call('extract-ideas',{words:said.repeat(4)},{reserve:async()=>{throw Object.assign(new Error(),{code:'budget',which:'day'});}});assert.deepEqual([r.status,r.json.reason,r.sent.length],[429,'budget',0]);
{const {isOutOfCredit}=await import('../src/services/credit.js');assert(isOutOfCredit('credit_balance_exhausted')&&isOutOfCredit('insufficient_quota')&&!isOutOfCredit('rate_limit_exceeded'));}
assert.match((await call('extract-ideas',{title:'s',words:said.repeat(4)})).json.stamp,/^[0-9a-f]{8}$/);
r=await call('extract-check',{ours:'o'.repeat(200),real:'r'.repeat(300)});assert.match(JSON.parse(r.sent[0].o.body).input,/^OURS:\no+\n\nREAL:\nr+$/);assert(!JSON.parse(r.sent[0].o.body).instructions.includes('STANDARDS:'));
r=await call('extract-gather',{subject:'Baptism',passages:['He taught it.']});assert.match(JSON.parse(r.sent[0].o.body).input,/^SUBJECT: Baptism\n\nPASSAGES:\n\[1\] He taught it/);assert.equal((await call('extract-gather',{subject:'Baptism',passages:[]})).json.reason,'nothing-saved');
for(const error of [{code:'insufficient_quota'},{code:null,type:'insufficient_quota'},{code:'credit_balance_exhausted'}]){r=await call('extract-ideas',{words:said.repeat(4)},{broke:error});assert.deepEqual([r.status,r.json.reason],[402,'no-credit'],'out of money is said plainly');}
assert.equal((await call('extract-words',{audio:'x',part:-1})).status,400);assert.equal((await call('extract-find',{url:'x'},{env:{}})).status,404);
r=await call('extract-standards',{points:['God is one (Isaiah 44:6)'],no:['Old idea']});assert.equal(r.json.reason,'incomplete','the wrong shape is refused');{const b=JSON.parse(r.sent[0].o.body);assert.match(b.input,/^POINTS:\n1\. God is one[\s\S]*NO:\nOld idea/);assert.equal(b.text.format.name,'standards');assert.match(b.instructions,/NB\.15\.4 /);}
assert.equal((await call('extract-standards',{points:[]})).json.reason,'too-short');assert.equal((await call('extract-standards',{points:['x']},{owner:false})).json.reason,'owner-only');
assert(!/example|theater|secret/.test(logs.join('')),'logs never hold links or words');
console.log('Extract: public links only, podcasts and pages found, words kept out of logs');
