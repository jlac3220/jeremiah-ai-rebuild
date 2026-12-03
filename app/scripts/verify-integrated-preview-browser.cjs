// Integrated preview in a real browser (canonical integration, #81 7390505565
// and the blank #practice report 7390446032). Offline: every /api/* is stubbed
// (no paid call). Checks routes, navigation, Practice consent/typed start/Blind
// Test, damaged stored data, a missing code chunk, and production/pilot/Live
// isolation, at phone (390px) and desktop widths.
//   VERCEL_ENV=preview npx vite build --outDir dist-preview && npx vite preview --outDir dist-preview --port 4193
//   VERCEL_ENV=production npx vite build --outDir dist-prod && npx vite preview --outDir dist-prod --port 4194
//   VITE_OG1_EVALUATION=true npx vite build --outDir dist-pilot && npx vite preview --outDir dist-pilot --port 4195
//   PREVIEW_URL=http://127.0.0.1:4193 PRODUCTION_URL=http://127.0.0.1:4194 PILOT_URL=http://127.0.0.1:4195 node scripts/verify-integrated-preview-browser.cjs
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const preview=process.env.PREVIEW_URL||'http://127.0.0.1:4193';
const production=process.env.PRODUCTION_URL||'http://127.0.0.1:4194';
const pilot=process.env.PILOT_URL||'';
const CONSENT='jeremiah.practice.consent.v1',MASTERY='jeremiah.practice.mastery.v1';
const VIEWPORTS=[['390px',{width:390,height:844}],['desktop',{width:1280,height:900}]];

(async()=>{
 const {todaysVerse}=await import('../src/core/practice/standardsPractice.js');
 const {emptyLedger,recordEvidence}=await import('../src/core/practice/masteryEvidence.js');
 const DAY=86400000,t0=Date.now()-10*DAY;
 let mastered=emptyLedger();const today=todaysVerse();
 for(const at of [t0,t0+2*DAY,t0+6*DAY])mastered=recordEvidence(mastered,today,{result:'exact',hints:0},{now:at});

 const browser=await chromium.launch();
 let pass=0;const ok=m=>{pass++;console.log('PASS',m);};
 async function open(base,viewport,seed={}){
  const ctx=await browser.newContext({viewport});
  await ctx.addInitScript(s=>{try{if(!sessionStorage.getItem('seeded')){for(const [k,v] of Object.entries(s))localStorage.setItem(k,v);sessionStorage.setItem('seeded','1');}}catch{/* */}},seed);
  const log={errors:[],live:[],api:[]};
  await ctx.route(/\/api\//,r=>{const u=r.request().url();log.api.push(u);if(/\/api\/(jeremiah\/)?live/.test(u))log.live.push(u);
   return r.fulfill({status:503,contentType:'application/json',body:'{"error":"offline test"}'});});
  const page=await ctx.newPage();page.on('pageerror',e=>log.errors.push(e.message));
  return {ctx,page,log};
 }
 const text=page=>page.evaluate(()=>document.getElementById('root')?.innerText||'');
 const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
 const consent=JSON.stringify({role:'adult',at:'2026-12-01T00:00:00.000Z'});

 for(const [vpName,viewport] of VIEWPORTS){
  // 1. Fresh visitor straight to #practice: consent, then Practice home.
  {const {ctx,page,log}=await open(preview,viewport);
   await page.goto(preview+'/#practice');await page.locator('#pwj-consent-title').waitFor();
   await page.locator('input[value=adult]').check();await page.locator('.pwj-agree input').check();
   await page.locator('.pwj-primary').click();
   await page.getByText('Blind Test',{exact:true}).waitFor();
   assert.match(await text(page),/John 1:1|Today’s verse|TODAY’S VERSE/i);
   assert.ok(await overflow(page)<=1,'no horizontal scroll');
   assert.deepEqual(log.errors,[]);
   ok(`${vpName}: direct #practice, fresh consent -> Practice home renders, no page errors`);
   // Reload keeps the existing consent.
   await page.reload();await page.getByText('Blind Test',{exact:true}).waitFor();
   assert.equal(await page.locator('#pwj-consent-title').count(),0);
   ok(`${vpName}: existing consent -> Practice home on reload`);
   await ctx.close();}

  // 2. Existing consent: typed start through mic setup, recall graded word for word.
  {const {ctx,page,log}=await open(preview,viewport,{[CONSENT]:consent});
   await page.goto(preview+'/#practice');
   await page.locator('.pwj-body').getByRole('button',{name:/Practice with Jeremiah/}).first().click();
   await page.getByRole('button',{name:'Type instead'}).click();
   const box=page.locator('#pwj-typed');await box.waitFor();
   assert.equal(await page.locator('.jv-presence').count()>0,true,'shared Communication Engine presence on the practice screen');
   await box.fill(today.kjvText);
   const check=page.getByRole('button',{name:'Check'});
   await page.waitForFunction(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Check');return b&&!b.disabled;},null,{timeout:20000});
   await check.click();
   await page.waitForFunction(()=>/word for word/i.test(document.getElementById('root').innerText),null,{timeout:15000});
   assert.deepEqual(log.errors,[]);
   ok(`${vpName}: typed start -> recall checked word for word, shared voice presence shown`);
   await ctx.close();}

  // 3. Blind Test unlocks from mastery evidence and starts.
  {const {ctx,page,log}=await open(preview,viewport,{[CONSENT]:consent,[MASTERY]:JSON.stringify(mastered)});
   await page.goto(preview+'/#practice');
   await page.getByRole('button',{name:'Start Blind Test'}).click();
   await page.getByRole('button',{name:'Type instead'}).click();
   await page.waitForFunction(()=>/Blind Test · 1 of 1/.test(document.getElementById('root').innerText),null,{timeout:15000});
   assert.deepEqual(log.errors,[]);
   ok(`${vpName}: Blind Test unlocked by recorded mastery, round starts`);
   await ctx.close();}

  // 4. Damaged stored Practice data no longer blanks the screen.
  {const {ctx,page,log}=await open(preview,viewport,{[CONSENT]:consent,[MASTERY]:JSON.stringify({version:1,items:{x:{},y:{item:{reference:'John 1:1'},streak:[1]}}}),'jeremiah.practice.v1':JSON.stringify({version:1,items:{a:null,b:{box:9,dueAt:0}}})});
   await page.goto(preview+'/#practice');await page.getByText('Blind Test',{exact:true}).waitFor();
   assert.deepEqual(log.errors,[]);
   ok(`${vpName}: damaged stored ledger/progress -> Practice home still renders (was a blank page)`);
   await ctx.close();}

  // 5. A missing Practice code chunk (stale tab after a new deployment) shows a recoverable screen.
  {const {ctx,page}=await open(preview,viewport);
   await ctx.route(/PracticeWithJeremiah-[^/]*\.js$/,r=>r.fulfill({status:404,body:''}));
   await page.goto(preview+'/#practice');await page.locator('[data-route-error]').waitFor();
   assert.match(await text(page),/Practice could not open/);
   await page.getByRole('link',{name:'Go to Home'}).click();
   await page.locator('.app-nav').waitFor();
   ok(`${vpName}: missing Practice chunk -> "could not open" with Reload / Go to Home, not blank`);
   await ctx.close();}

  // 6. Navigation Home <-> Classroom <-> Practice, direct lesson, Live dormant.
  {const {ctx,page,log}=await open(preview,viewport,{[CONSENT]:consent,'jeremiah.lesson.narration.enabled':'false'});
   await page.goto(preview+'/#home');await page.locator('.app-nav').waitFor();
   const tabs=await page.locator('.app-nav button span').allInnerTexts();
   assert.deepEqual(tabs.slice(0,3),['Home','Classroom','Practice']);
   assert.ok(await overflow(page)<=1);
   assert.equal(await page.locator('.app-shell .brand-flame img[src="/brand/jeremiah-flame.png"]').count()>0,true,'original flame on Home');
   await page.locator('.app-nav button',{hasText:'Practice'}).click();
   await page.getByText('Blind Test',{exact:true}).waitFor();
   await page.locator('[data-preview-switch] a',{hasText:'Classroom'}).click();
   await page.locator('.app-nav button[aria-current]',{hasText:'Classroom'}).waitFor();
   await page.locator('.app-nav button',{hasText:'Practice'}).click();
   await page.getByText('Blind Test',{exact:true}).waitFor();
   await page.locator('[data-preview-switch] a',{hasText:'Home'}).click();
   await page.locator('.app-nav button[aria-current]',{hasText:'Home'}).waitFor();
   ok(`${vpName}: Home -> Practice -> Classroom -> Practice -> Home through the nav`);
   await page.goto(preview+'/?classroomTest=1#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
   assert.equal(await page.locator('.ogp-page.ogp-signature').count(),1,'signature lesson in preview');
   ok(`${vpName}: direct lesson renders with the signature presentation`);
   assert.deepEqual(log.errors,[]);assert.deepEqual(log.live,[],'no Live request from Home, Classroom, Practice or lesson');
   ok(`${vpName}: Live dormant (no Live request on any product route)`);
   await ctx.close();}

  // 7. Production build: no Practice tab, #practice stays on Home, no Live route.
  {const {ctx,page,log}=await open(production,viewport,{[CONSENT]:consent});
   await page.goto(production+'/#practice');await page.locator('.app-nav').waitFor();
   assert.equal(await page.locator('.pwj').count(),0);
   assert.equal(await page.locator('.app-nav button',{hasText:'Practice'}).count(),0);
   assert.equal(await page.locator('[data-preview-switch]').count(),0);
   await page.goto(production+'/#live-voice');await page.reload();await page.locator('.app-nav').waitFor();
   assert.deepEqual(log.errors,[]);assert.deepEqual(log.live,[]);
   ok(`${vpName}: production build has no Practice tab/route and no Live screen`);
   await ctx.close();}

  // 8. Standalone pilot build: never Practice or preview navigation.
  if(pilot){const {ctx,page,log}=await open(pilot,viewport,{[CONSENT]:consent});
   await page.goto(pilot+'/#practice');await page.waitForTimeout(1500);
   assert.equal(await page.locator('.pwj').count(),0);
   assert.equal(await page.locator('[data-preview-switch]').count(),0);
   assert.equal(await page.locator('.app-nav button',{hasText:'Practice'}).count(),0);
   assert.deepEqual(log.errors,[]);
   ok(`${vpName}: standalone pilot build never shows Practice or preview navigation`);
   await ctx.close();}
 }
 await browser.close();
 console.log(`\n${pass} integrated preview browser checks passed`);
})().catch(e=>{console.error(e);process.exit(1);});
