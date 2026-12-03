// Lesson signature presentation in a real browser (lesson visual flow, #81).
// Offline: every /api/* is stubbed (no paid call); any /api/pilot/* fails.
//   VERCEL_ENV=preview npx vite build --outDir dist-preview && npx vite preview --outDir dist-preview --port 4193
//   VERCEL_ENV=production npx vite build --outDir dist-prod && npx vite preview --outDir dist-prod --port 4194
//   PREVIEW_URL=http://127.0.0.1:4193 PRODUCTION_URL=http://127.0.0.1:4194 node scripts/verify-lesson-signature-browser.cjs
const assert=require('node:assert/strict'),{chromium,devices}=require('playwright');
const preview=process.env.PREVIEW_URL||'http://127.0.0.1:4193',production=process.env.PRODUCTION_URL||'http://127.0.0.1:4194';
const TEST='jeremiah-learning-state:classroom-test:OG.1.LESSON.18:direct',REAL='jeremiah-learning-state:OG.1.LESSON.18:direct';
(async()=>{
 const {default:content}=await import('../src/core/classroom/content/OG_1_LESSON.js');
 const {createLearningState}=await import('../src/core/classroom/learningEngine.js');
 const ids=content.instructionalMoves.map(m=>m.id);
 const seedState=id=>{const s=createLearningState(content,'direct');s.currentMoveId=id;s.completedMoveIds=ids.slice(0,ids.indexOf(id));return s;};
 const browser=await chromium.launch({args:['--no-sandbox']});
 let pass=0;const ok=m=>{pass++;console.log('PASS',m);};
 const log={errors:[],pilot:[]};
 async function open(device=devices['iPhone 13']){
  const ctx=await browser.newContext({...device});
  await ctx.addInitScript(()=>{try{localStorage.setItem('jeremiah.lesson.narration.enabled','false');}catch{/* */}});
  await ctx.route(/\/api\//,r=>{if(r.request().url().includes('/api/pilot/'))log.pilot.push(r.request().url());return r.fulfill({status:503,contentType:'application/json',body:'{"error":"offline test"}'});});
  const page=await ctx.newPage();page.on('pageerror',e=>log.errors.push(e.message));
  return {ctx,page};
 }
 async function at(page,id,search=''){
  await page.goto(preview+'/?classroomTest=1#lesson');await page.locator('.ogp-page').waitFor();
  await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[TEST,seedState(id)]);
  await page.goto(preview+'/?classroomTest=1'+search+'#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
 }
 const snapshot=page=>page.evaluate(()=>{const bar=document.querySelector('[role=progressbar]');const h=document.querySelector('.ogp-compact-heading h1');
  return {signature:document.querySelector('.ogp-page').classList.contains('ogp-signature'),bars:document.querySelectorAll('[role=progressbar]').length,
   value:bar?.getAttribute('aria-valuenow'),label:bar?.getAttribute('aria-label'),heading:h?.textContent,stage:document.querySelector('.ogp-stage')?.getAttribute('aria-label'),
   nodes:[...document.querySelectorAll('.ogp-mini-timeline li')].map(li=>li.className),overflow:document.documentElement.scrollWidth-window.innerWidth};});

 const {ctx,page}=await open();
 // 1. Signature on by default in the preview build; same heading name and coverage as classic.
 await at(page,'isaiah-show');
 const sig=await snapshot(page);
 assert.equal(sig.signature,true);
 assert.equal(await page.locator('.ogs-hero .ogp-toolbar').count(),1,'toolbar inside the frame');
 await at(page,'isaiah-show','&lessonVisual=0');
 const classic=await snapshot(page);
 assert.equal(classic.signature,false);assert.equal(await page.locator('.ogs-hero').count(),0);
 for(const k of ['bars','value','label','heading','stage','nodes'])assert.deepEqual(sig[k],classic[k],k+' identical in both presentations');
 assert.equal(sig.bars,1);assert.ok(+sig.value>0&&+sig.value<100,'truthful partial coverage '+sig.value);
 assert.equal(sig.heading,'Chapter 2 · Isaiah’s Witness');
 ok(`preview: signature by default; ?lessonVisual=0 classic; heading, coverage (${sig.value}%), chapter steps and moment identical`);

 // 2. Classic is kept for the tab; ?lessonVisual=1 restores.
 await page.goto(preview+'/#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
 assert.equal((await snapshot(page)).signature,false,'classic kept for this tab');
 await at(page,'isaiah-show','&lessonVisual=1');assert.equal((await snapshot(page)).signature,true);
 ok('?lessonVisual=0 is kept for the tab; ?lessonVisual=1 restores the signature');

 // 3. Navigation and reveal rules unchanged: same sequence of moments in both presentations.
 async function walk(search){
  await at(page,'isaiah-show',search);const seen=[];
  for(let i=0;i<3;i++){await page.locator('.ogp-controls .ogp-action').first().click();await page.waitForTimeout(150);
   const s=await snapshot(page);seen.push(s.stage+'|'+await page.locator('.ogp-controls .ogp-action').first().textContent()+'|'+await page.locator('.og2-evidence-board li').count());}
  await page.locator('.ogp-controls .ogp-back').click();await page.waitForTimeout(150);
  seen.push('back:'+(await snapshot(page)).stage+'|'+await page.locator('.og2-evidence-board li').count());
  await page.locator('.ogp-controls .ogp-action').first().click();await page.locator('.ogp-controls .ogp-action').first().click();await page.waitForTimeout(150);
  await page.locator('.ogp-controls .ogp-action').first().click();await page.waitForTimeout(300);
  seen.push('next move:'+(await snapshot(page)).stage);
  return seen;
 }
 const a=await walk('&lessonVisual=1'),b=await walk('&lessonVisual=0');
 assert.deepEqual(a,b);assert.ok(a.length>=4);
 ok(`navigation: reveals, Previous and advance into the next activity identical in both presentations (${a.join(' / ')})`);

 // 4. Every representative moment: no horizontal scroll at 390px, single progressbar.
 for(const id of ['learn','shema-show','context-challenge','shema-recite','isaiah-try','continuity-show','distinction-show','devotion-show','complete']){
  await at(page,id,'&lessonVisual=1');const s=await snapshot(page);
  assert.equal(s.signature,true);assert.equal(s.bars,1,id);assert.ok(s.overflow<=0,id+' overflows by '+s.overflow);
  if(id==='complete')assert.equal(s.value,'100');
 }
 ok('390px: nine representative moments render in the signature with no horizontal scroll and one progressbar');

 // 5. Recall and discussion keep the shared VoicePresence speak control.
 await at(page,'shema-recite','&lessonVisual=1&discussionVoice=1');
 assert.equal(await page.locator('.og2-voice .jv-presence').count(),1,'recall presence');
 await at(page,'isaiah-try','&lessonVisual=1&discussionVoice=1');
 assert.equal(await page.locator('.og2-voice .jv-presence').count(),1,'discussion presence');
 ok('recall and discussion keep the shared VoicePresence');

 // 5b. Scene interiors (#81 7380992141): legacy accents retired in the
 //     signature only; the classic presentation keeps them (side-by-side).
 {const read=()=>page.evaluate(()=>{const cs=s=>{const e=document.querySelector(s);return e?getComputedStyle(e):null;};
   const scene=cs('.shema-practice-scene'),opt=cs('.shema-practice-options button');
   return {scene:scene&&scene.backgroundImage,option:opt&&opt.borderTopLeftRadius,overflow:document.documentElement.scrollWidth-window.innerWidth};});
  await at(page,'shema-guide');const s1=await read();
  await at(page,'shema-guide','&lessonVisual=0');const c1=await read();
  await at(page,'shema-guide','&lessonVisual=1');
  assert.match(s1.scene,/rgb\(0, 35, 102\)/,'phrase practice uses the frame gradient');
  assert.doesNotMatch(c1.scene,/rgb\(0, 35, 102\)/,'classic keeps its own scene colour');
  assert.equal(s1.option,'16px');assert.equal(s1.overflow,0);
  await at(page,'shema-show');for(let i=0;i<7;i++){await page.locator('.ogp-controls .ogp-action').first().click();await page.waitForTimeout(120);}
  const limit=await page.evaluate(()=>{const e=document.querySelector('.og1-inquiry-limit');return e&&getComputedStyle(e).borderImageSource;});
  assert.match(limit||'',/gradient/,'teaching-note rule is the flame, not legacy amber');
  ok('scene interiors: phrase practice in the frame blue, rounded choices, flame teaching notes; classic unchanged; no overflow');}
 // 6. Reduced motion: no stage animation.
 await page.emulateMedia({reducedMotion:'reduce'});await at(page,'isaiah-show','&lessonVisual=1');
 assert.equal(await page.locator('.ogp-stage').evaluate(e=>getComputedStyle(e).animationName),'none');
 ok('reduced motion: no arrival animation');
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),REAL),null,'real progress untouched');
 await ctx.close();

 // 7. Production build: never the signature, even when asked.
 {const {ctx,page}=await open();
  await page.goto(production+'/?lessonVisual=1#pilot');await page.getByRole('button',{name:'Start the lesson'}).waitFor();
  for(const select of await page.locator('select').all())await select.selectOption({index:1});
  for(const box of await page.getByRole('checkbox').all())await box.check();
  await page.getByRole('button',{name:'Start the lesson'}).click();await page.locator('.ogp-page').waitFor();
  assert.equal(await page.locator('.ogp-signature,.ogs-hero').count(),0);
  ok('production build: pilot lesson never shows the signature, even with ?lessonVisual=1');
  await ctx.close();}
 await browser.close();
 assert.deepEqual(log.errors,[],'no page errors');
 ok('no page errors');
 console.log(`\n${pass} lesson-signature browser checks passed.`);
})().catch(e=>{console.error(e);process.exit(1);});
