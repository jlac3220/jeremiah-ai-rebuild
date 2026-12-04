// Home and Ask refinement (#81 7394099898; Gemini #87 7394934487) in a real
// browser. Offline: every /api/* is stubbed, so no paid or learner call is made.
//   VERCEL_ENV=preview npx vite build --outDir dist-preview && npx vite preview --outDir dist-preview --port 4193
//   VERCEL_ENV=production npx vite build --outDir dist-prod && npx vite preview --outDir dist-prod --port 4194
//   PREVIEW_URL=http://127.0.0.1:4193 PRODUCTION_URL=http://127.0.0.1:4194 [SHOTS=dir] node scripts/verify-home-ask-refinement-browser.cjs
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{chromium}=require('playwright');
const preview=process.env.PREVIEW_URL||'http://127.0.0.1:4193';
const production=process.env.PRODUCTION_URL||'';
const SHOTS=process.env.SHOTS||'';
const PHONES=[['320px',{width:320,height:640}],['390px',{width:390,height:844}]];
const NAV=['Home','Lessons','Practice','Ask Jeremiah','Bible'];

(async()=>{
 if(SHOTS)fs.mkdirSync(SHOTS,{recursive:true});
 const browser=await chromium.launch();
 let pass=0;const ok=m=>{pass++;console.log('PASS',m);};
 async function open(base,viewport){
  const ctx=await browser.newContext({viewport,deviceScaleFactor:SHOTS?2:1});
  const log={errors:[],asks:[]};
  await ctx.route(/\/api\//,r=>{
   const u=new URL(r.request().url());
   if(u.pathname==='/api/jeremiah/ask'){
    const body=JSON.parse(r.request().postData()||'{}');log.asks.push(body);
    const n=log.asks.length;
    const answer=n===1
     ?'Hear, O Israel: The LORD our God is one LORD (Deuteronomy 6:4). Moses taught Israel that God is one, not three. '.repeat(4)
     :'Jesus quoted the same words in Mark 12:29: “Hear, O Israel; The Lord our God is one Lord.” The New Testament keeps the Shema.';
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({answer,status:'answered',sources:[{id:'OG.1',title:'One God'}]})});
   }
   return r.fulfill({status:503,contentType:'application/json',body:'{"error":"offline test"}'});
  });
  const page=await ctx.newPage();page.on('pageerror',e=>log.errors.push(e.message));
  return {ctx,page,log};
 }
 const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
 const shot=async(page,name)=>{if(SHOTS)await page.screenshot({path:path.join(SHOTS,name+'.png')});};

 for(const [vp,viewport] of PHONES){
  // Home: one filled primary action; other paths are quiet text links.
  {const {ctx,page,log}=await open(preview,viewport);
   await page.goto(preview+'/#home');await page.getByRole('heading',{name:'Jeremiah',level:1}).waitFor();
   assert.deepEqual(await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button').allTextContents(),NAV,'approved five-tab order');
   assert.equal(await page.getByRole('button',{name:/^(Start|Resume|Review) lesson/}).count(),1,'one lesson CTA');
   const filled=await page.locator('.hv-home button').evaluateAll(bs=>bs.filter(b=>{
    const bg=getComputedStyle(b).backgroundColor;return bg!=='rgba(0, 0, 0, 0)'&&bg!=='transparent'&&b.getBoundingClientRect().width>0;
   }).map(b=>b.className));
   assert.deepEqual(filled,['hv-primary'],'the lesson button is the only filled action on Home');
   assert.equal(await page.locator('.hv-jumps').count(),0,'navigation stays in the tabs');
   for(const b of await page.locator('.hv-link').all()){
    assert.equal(await b.evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)','secondary path is a text link, not a card');
    assert.ok((await b.boundingBox()).height>=44,'44px touch target');
   }
   const primary=page.locator('.hv-primary');
   if(viewport.width<=320)await primary.evaluate(element=>element.scrollIntoView({block:'center'}));
   const cta=await primary.boundingBox();
   const nav=await page.getByRole('navigation',{name:'Main navigation'}).boundingBox();
   assert.ok(cta.y+cta.height<=nav.y,'primary action is reachable above the nav');
   if(viewport.width<=320)await page.evaluate(()=>window.scrollTo(0,0));
   assert.ok(await overflow(page)<=1);assert.deepEqual(log.errors,[]);
   await shot(page,'home-'+vp);
   await page.getByRole('button',{name:/View progress/}).click();assert.ok(page.url().endsWith('#progress'));
   ok(`${vp}: Home has one primary action above the nav, quiet secondary links, approved five tabs`);
   await ctx.close();}

  // Ask: composer-first layout, typed first turn and follow-up, scroll, voice copy.
  {const {ctx,page,log}=await open(preview,viewport);
   await page.goto(preview+'/#askJeremiah');await page.getByRole('heading',{name:'Ask Jeremiah',level:1}).waitFor();
   const header=await page.locator('.av-header').boundingBox();
   assert.ok(header.height<=viewport.height*0.3,`compact header (${Math.round(header.height)}px)`);
   const composer=page.locator('.av-composer'),nav=await page.getByRole('navigation',{name:'Main navigation'}).boundingBox();
   const box=await composer.boundingBox();
   assert.ok(box.y+box.height<=nav.y+1,'composer sits fully above the bottom navigation');
   assert.equal(await page.locator('a.aj-talk').isVisible(),true,'Talk entry visible in preview');
   assert.match(await page.locator('a.aj-talk').innerText(),/Owner preview/i,'Talk entry labelled as owner preview');
   assert.equal(await page.locator('.aj-voice-note').getAttribute('data-voice'),'owner-preview');
   assert.match(await page.locator('.aj-voice-note').innerText(),/owner-only preview and may be off\. Typing always works/);
   const thread=page.getByRole('log',{name:'Conversation'});
   assert.equal(await thread.evaluate(e=>e.scrollTop),0,'welcome begins at the top');
   await shot(page,'ask-empty-'+vp);

   // Typed first turn (Enter key).
   const input=page.getByLabel('Your question about the standards');
   await input.fill('What does Deuteronomy 6:4 teach about God?');
   await input.press('Enter');
   await page.locator('.aj-message--assistant').first().waitFor();
   assert.equal(log.asks.length,1);
   assert.equal(log.asks[0].question,'What does Deuteronomy 6:4 teach about God?');
   assert.deepEqual(log.asks[0].history,[],'first turn has no history');
   assert.equal(await page.locator('.av-page.is-started').count(),1);
   assert.equal(await input.inputValue(),'','composer clears after sending');
   const title=await page.locator('.av-title h1').boundingBox(),talk=await page.locator('a.aj-talk').boundingBox();
   assert.ok(talk.x>=title.x+title.width||talk.y>=title.y+title.height||talk.y+talk.height<=title.y,'Talk entry does not cover the title');
   assert.equal(await page.getByRole('link',{name:/Talk with Jeremiah/}).count(),1,'Talk entry keeps its name');
   const atBottom=()=>thread.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop<=2);
   await page.waitForFunction(()=>{const e=document.querySelector('.aj-thread');return e.scrollHeight-e.clientHeight-e.scrollTop<=2;});
   assert.ok(await atBottom(),'thread follows the newest answer');
   assert.equal(await page.evaluate(()=>window.scrollY),0,'the page itself does not scroll');
   await shot(page,'ask-first-turn-'+vp);

   // Typed follow-up (Send button) carries the conversation.
   await input.fill('Did Jesus teach the same thing?');
   await page.getByRole('button',{name:'Send question'}).click();
   await page.locator('.aj-message--assistant').nth(1).waitFor();
   assert.equal(log.asks.length,2);
   assert.deepEqual(log.asks[1].history.map(m=>m.role),['user','assistant'],'follow-up sends the prior turn');
   assert.match(log.asks[1].history[1].text,/one LORD/);
   assert.match(await page.locator('.aj-message--assistant').nth(1).innerText(),/Mark 12:29/);
   await page.waitForFunction(()=>{const e=document.querySelector('.aj-thread');return e.scrollHeight-e.clientHeight-e.scrollTop<=2;});
   assert.ok(await thread.evaluate(e=>e.scrollHeight>e.clientHeight),'long conversation scrolls inside the thread');
   await thread.evaluate(e=>{e.scrollTop=0;});
   assert.equal(await thread.evaluate(e=>e.scrollTop),0,'reader can scroll back to the first question');
   const box2=await composer.boundingBox();
   assert.ok(box2.y+box2.height<=nav.y+1,'composer stays pinned above the nav during a conversation');
   assert.ok(await overflow(page)<=1);assert.deepEqual(log.errors,[]);
   await thread.evaluate(e=>{e.scrollTop=e.scrollHeight;});
   await shot(page,'ask-follow-up-'+vp);
   ok(`${vp}: Ask compact header, typed first turn (Enter) and follow-up (Send) with history, thread-only scroll, honest owner-preview voice copy`);
   await ctx.close();}
 }

 if(production){const {ctx,page,log}=await open(production,{width:390,height:844});
  await page.goto(production+'/#askJeremiah');await page.locator('.av-chat').waitFor();
  assert.equal(await page.locator('a.aj-talk').count(),0,'no Talk entry in production');
  assert.equal(await page.locator('.aj-voice-note').getAttribute('data-voice'),'unavailable');
  assert.match(await page.locator('.aj-voice-note').innerText(),/Voice conversation is not available yet\. Please type your question\./);
  const input=page.getByLabel('Your question about the standards');
  await input.fill('What is the Shema?');await input.press('Enter');
  await page.locator('.aj-message--assistant').waitFor();
  assert.deepEqual(log.errors,[]);
  await shot(page,'ask-production-390px');
  ok('production build: no Talk entry; voice clearly stated as unavailable; typed question answered');
  await ctx.close();}
 await browser.close();
 console.log(`Home and Ask refinement browser checks passed (${pass})`);
})().catch(e=>{console.error(e);process.exit(1);});
