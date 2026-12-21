// Four-page redesign in a real browser (Gemini #87 7391225412, ChatGPT #81
// 7391348802): Home, Ask Jeremiah, Bible and Practice landing at 390px and
// desktop. Offline: every /api/* is stubbed (no paid call). Bible chapters
// come from the repo's own public/bible KJV data as a local fixture.
//   VERCEL_ENV=preview npx vite build --outDir dist-preview && npx vite preview --outDir dist-preview --port 4193
//   VERCEL_ENV=production npx vite build --outDir dist-prod && npx vite preview --outDir dist-prod --port 4194
//   PREVIEW_URL=http://127.0.0.1:4193 PRODUCTION_URL=http://127.0.0.1:4194 node scripts/verify-redesign-browser.cjs
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{chromium}=require('playwright');
const preview=process.env.PREVIEW_URL||'http://127.0.0.1:4193';
const production=process.env.PRODUCTION_URL||'';
const VIEWPORTS=[['390px',{width:390,height:844}],['desktop',{width:1280,height:900}]];
const CONSENT=JSON.stringify({role:'adult',at:'2026-12-01T00:00:00.000Z'});

(async()=>{
 const {BIBLE_BOOKS}=await import('../src/core/bible/bibleCatalog.js');
 const dir=path.join(__dirname,'../public/bible'),books=[];
 for(const f of fs.readdirSync(dir).filter(f=>/^chunk-\d+\.json$/.test(f)).sort())books.push(...JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')));
 const chapter=(osis,n)=>{const c=books[BIBLE_BOOKS.findIndex(b=>b.osis===osis)]?.chapters?.[n-1];return c&&{source:'local fixture',verses:c.map((text,i)=>({verse:i+1,text}))};};
 const browser=await chromium.launch();
 let pass=0;const ok=m=>{pass++;console.log('PASS',m);};
 async function open(base,viewport){
  const ctx=await browser.newContext({viewport});
  await ctx.addInitScript(c=>{try{localStorage.setItem('jeremiah.practice.consent.v1',c);}catch{/* */}},CONSENT);
  const log={errors:[],api:[]};
  await ctx.route(/\/api\//,r=>{const u=new URL(r.request().url());log.api.push(u.pathname);
   if(u.pathname==='/api/bible/chapter'){const d=chapter(u.searchParams.get('book'),+u.searchParams.get('chapter'));if(d)return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(d)});}
   if(/ask/.test(u.pathname))return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({answer:'Hear, O Israel: The LORD our God is one LORD (Deuteronomy 6:4).',status:'answered',sources:[{id:'OG.1',title:'One God'}]})});
   return r.fulfill({status:503,contentType:'application/json',body:'{"error":"offline test"}'});});
  const page=await ctx.newPage();page.on('pageerror',e=>log.errors.push(e.message));
  return {ctx,page,log};
 }
 const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);

 for(const [vp,viewport] of VIEWPORTS){
  const desktop=viewport.width>=1180;
  // Home: identity header with flame, one focus card, one lesson CTA, jump links.
  {const {ctx,page,log}=await open(preview,viewport);
   await page.goto(preview+'/#home');await page.getByRole('heading',{name:/Know the Word/}).waitFor();
   assert.equal(await page.locator('.fire-hero .brand-flame img[src="/brand/jeremiah-glass.svg"]').count(),1,'glass flame');
   assert.equal(await page.getByRole('button',{name:/^(Start|Resume|Review) lesson/}).count(),1,'one lesson CTA');
   assert.equal(await page.locator('.hv-focus blockquote').count(),1);
   assert.equal(await page.locator('.hv-jump').count(),4);
   assert.equal(await page.locator('.hv-rail').count(),0,'no competing Scripture rails');
   assert.equal(await page.locator('.fire-hero img[src="/brand/jeremiah-glass.svg"]').count(),1,'one brand flame');
   const hero=await page.locator('.hv-hero').boundingBox(), focus=await page.locator('.hv-focus').boundingBox(), next=await page.locator('.hv-focus-next').boundingBox(), scripture=await page.locator('.hv-focus-scripture').boundingBox();
   assert.ok(focus.y>=hero.y+hero.height,'no hero/card overlap');
   assert.ok(scripture.y>=next.y+next.height-1,'learning action precedes Scripture in a single column');
   if(await page.locator('.hv-meter span').count())assert.equal(await page.locator('.hv-meter span').evaluate(e=>parseFloat(e.style.width)===0?e.getBoundingClientRect().width:0),0,'zero progress renders without a false fill');
   assert.ok(await overflow(page)<=1);assert.deepEqual(log.errors,[]);
   await page.getByRole('button',{name:/Open the Bible/}).click();assert.ok(page.url().endsWith('#bibleSupport'));
   ok(`${vp}: Home identity header, focus card, single CTA, jump links, single composition`);
   await ctx.close();}

  // Ask: flame presence, prompt cards, pinned composer, Talk entry (preview), drawer (desktop).
  {const {ctx,page,log}=await open(preview,viewport);
   await page.goto(preview+'/#askJeremiah');await page.getByRole('heading',{name:'Ask Jeremiah',level:1}).waitFor();
   assert.equal(await page.locator('.av-header .jv-presence .brand-flame img').count(),1,'flame presence');
   assert.equal(await page.locator('a.aj-talk').isVisible(),true,'Talk entry visible in preview');
   assert.equal(await page.locator('.ask-topics button').count(),9);
   const thread=page.getByRole('log',{name:'Conversation'});
   assert.equal(await thread.evaluate(element=>element.scrollTop),0,'starter questions begin at the top');
   if(!desktop){
    await page.setViewportSize({...viewport,height:590});
    const scroll=await thread.evaluate(element=>{
     element.scrollTop=element.scrollHeight;
     return element.scrollTop;
    });
    assert.ok(scroll>0,'starter questions can scroll on a short phone');
    await page.setViewportSize(viewport);
   }
   assert.equal(await page.locator('.av-drawer').isVisible(),desktop);
   if(desktop)assert.equal(await page.locator('.av-drawer').evaluate(d=>d.open),true);
   const box=await page.locator('.av-composer').boundingBox(),nav=await page.locator('nav[aria-label="Main navigation"]').boundingBox();
   assert.ok(box.y+box.height<=nav.y+1,'composer sits above the bottom navigation');
   await page.locator('.ask-topics button').first().click();
   await page.locator('.aj-message--assistant').waitFor();
   assert.equal(await page.locator('.av-page.is-started').count(),1);
   assert.match(await page.locator('.aj-message--assistant').innerText(),/one LORD/);
   assert.ok(await overflow(page)<=1);assert.deepEqual(log.errors,[]);
   ok(`${vp}: Ask flame presence, prompt cards, Talk entry, pinned composer, conversation works${desktop?', standards drawer open':''}`);
   await ctx.close();}

  // Bible: control bar, location row, KJV reading surface, chapter navigation.
  {const {ctx,page,log}=await open(preview,viewport);
   await page.goto(preview+'/#bibleSupport');await page.locator('.br-scripture p').first().waitFor();
   assert.match(await page.locator('.bv-heading h1').innerText(),/Genesis\s+1/);
   assert.match(await page.locator('.br-scripture').innerText(),/In the beginning God created the heaven and the earth\./);
   const sup=await page.locator('.br-scripture sup').first().evaluate(e=>getComputedStyle(e).color);
   assert.equal(sup,'rgb(217, 119, 6)','gold verse markers');
   const lh=await page.locator('.br-scripture p').first().evaluate(e=>parseFloat(getComputedStyle(e).lineHeight)/parseFloat(getComputedStyle(e).fontSize));
   assert.ok(Math.abs(lh-1.7)<0.02,'line-height 1.7');
   assert.equal(await page.locator('.bv-side').isVisible(),viewport.width>=1024);
   assert.equal(await page.locator('.br-sheet:not(.is-open)').first().isVisible(),false,'closed sheets hidden');
   if(viewport.width>=1024){await page.locator('.bv-side').getByRole('button',{name:'Genesis 2',exact:true}).click();}
   else{await page.getByRole('button',{name:/Next/}).click();}
   await page.waitForFunction(()=>/Genesis\s+2/.test(document.querySelector('.bv-heading h1')?.innerText||''));
   await page.locator('.br-scripture').getByText(/Thus the heavens and the earth were finished/).waitFor();
   await page.locator('.bv-title').click();
   await page.locator('.br-book-search').fill('John');await page.locator('.br-book-list button',{hasText:/^John/}).first().click();
   await page.locator('.br-sheet.is-open .br-chapter-grid button',{hasText:/^1$/}).click();
   await page.waitForFunction(()=>/John\s+1/.test(document.querySelector('.bv-heading h1')?.innerText||''));
   assert.ok(await overflow(page)<=1);assert.deepEqual(log.errors,[]);
   ok(`${vp}: Bible KJV surface (gold verse markers, 1.7 line-height), chapter navigation, book picker${viewport.width>=1024?', sidebar chapters':''}`);
   await ctx.close();}

  // Practice landing: header status from the real ledger, modules, disclosure; active session unaffected.
  {const {ctx,page,log}=await open(preview,viewport);
   await page.goto(preview+'/#practice');await page.locator('.pwj-landing').waitFor();
   assert.match(await page.locator('.pwj-blind').innerText(),/Blind Test[\s\S]*Locked[\s\S]*0 mastered · 0 in progress/);
   assert.equal(await page.locator('.pwj-land-status').count(),0,'no redundant locked status in header');
   assert.equal(await page.locator('.pwj-head img[src="/brand/jeremiah-glass.svg"]').count(),1);
   assert.equal(await page.locator('.pwj-howto-card').evaluate(d=>d.open),false,'instructions collapsed');
   assert.ok(await page.locator('.pwj-topic').count()>=6);
   const cols=await page.locator('.pwj-home').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);
   assert.equal(cols,desktop?2:1);
   await page.locator('.pwj-howto-card summary').click();
   await page.getByText(/counts as mastered/).waitFor();
   await page.getByRole('button',{name:'Practice with Jeremiah'}).click();
   await page.waitForFunction(()=>!document.querySelector('.pwj-landing'));
   assert.equal(await page.locator('.pwj-land-head').count(),0,'active session keeps its own header');
   assert.ok(await overflow(page)<=1);assert.deepEqual(log.errors,[]);
   ok(`${vp}: Practice landing header status, flame, module cards, disclosure; starting practice leaves the landing design`);
   await ctx.close();}
 }

 if(production){const {ctx,page,log}=await open(production,{width:390,height:844});
  await page.goto(production+'/#askJeremiah');await page.locator('.av-chat').waitFor();
  assert.equal(await page.locator('a.aj-talk').count(),0,'no Talk entry in production');
  await page.goto(production+'/#home');await page.getByRole('heading',{name:/Know the Word/}).waitFor();
  assert.deepEqual(log.errors,[]);
  ok('production build: redesigned Ask has no Talk entry; Home renders');
  await ctx.close();}
 await browser.close();
 console.log(`Redesign browser checks passed (${pass})`);
})().catch(e=>{console.error(e);process.exit(1);});
