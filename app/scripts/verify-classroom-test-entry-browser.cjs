// Direct Classroom test entry (?classroomTest=1#lesson) in a real browser.
// Offline: every /api/* request is stubbed in the browser (nothing reaches a
// server, no paid call); any /api/pilot/* request fails the run.
// Build both and serve them, then run:
//   VERCEL_ENV=preview npx vite build --outDir dist-preview && npx vite preview --outDir dist-preview --port 4191
//   VERCEL_ENV=production npx vite build --outDir dist-prod && npx vite preview --outDir dist-prod --port 4192
//   PREVIEW_URL=http://127.0.0.1:4191 PRODUCTION_URL=http://127.0.0.1:4192 node scripts/verify-classroom-test-entry-browser.cjs
// SHOTS=<dir> saves phone screenshots.
const assert=require('node:assert/strict'),{chromium,devices}=require('playwright');
const preview=process.env.PREVIEW_URL||'http://127.0.0.1:4191',production=process.env.PRODUCTION_URL||'http://127.0.0.1:4192';
const REAL='jeremiah-learning-state:OG.1.LESSON.18:direct',TEST='jeremiah-learning-state:classroom-test:OG.1.LESSON.18:direct';
(async()=>{
 const {default:content}=await import('../src/core/classroom/content/OG_1_LESSON.js');
 const {createLearningState}=await import('../src/core/classroom/learningEngine.js');
 const moves=content.instructionalMoves.map(m=>m.id);
 const browser=await chromium.launch({args:['--no-sandbox']});
 let pass=0;const ok=m=>{pass++;console.log('PASS',m);};
 async function open(){
  const ctx=await browser.newContext({...devices['iPhone 13']});
  const page=await ctx.newPage(),log={errors:[],pilot:[],api:[]};
  page.on('pageerror',e=>log.errors.push(e.message));
  await ctx.addInitScript(()=>{try{localStorage.setItem('jeremiah.lesson.narration.enabled','false');}catch{/* */}});
  await ctx.route(/\/api\//,r=>{const u=r.request().url();log.api.push(u);if(u.includes('/api/pilot/'))log.pilot.push(u);return r.fulfill({status:503,contentType:'application/json',body:'{"error":"offline test"}'});});
  return {ctx,page,log};
 }
 const player=async page=>{
  await page.waitForFunction(()=>document.querySelector('.ogp-page,.sc-word'),null,{timeout:20000});
  return page.evaluate(()=>({current:Boolean(document.querySelector('.ogp-page')),legacy:Boolean(document.querySelector('.sc-word')),standard:sessionStorage.getItem('jeremiah-active-standard'),badge:Boolean(document.querySelector('[data-classroom-test-badge]'))}));
 };
 const stateAt=(page,key)=>page.evaluate(k=>{const v=localStorage.getItem(k);return v?JSON.parse(v).currentMoveId:null;},key);
 const shot=async(page,name)=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.png'});};

 // 0. Control: plain #lesson on the same preview build loads the legacy lesson.
 {const {ctx,page}=await open();await page.goto(preview+'/#lesson');const p=await player(page);
  assert.deepEqual([p.current,p.legacy,p.badge],[false,true,false],'baseline #lesson is the legacy player');ok('control: plain #lesson (no flag) still loads legacy OG.1.1.18 — unchanged');await ctx.close();}

 // 1. Fresh session: new tab, no prior state, straight to the current lesson.
 const {ctx,page,log}=await open();
 // Real progress already on this browser must never be read or changed.
 await page.goto(preview+'/#home');
 const real=createLearningState(content,'direct');real.currentMoveId=moves[6];
 await page.evaluate(([k,v])=>{localStorage.setItem(k,JSON.stringify(v));sessionStorage.setItem('jeremiah-og1-classic','1');sessionStorage.setItem('jeremiah-pilot-active','1');},[REAL,real]);
 const realRaw=await page.evaluate(k=>localStorage.getItem(k),REAL);
 await page.goto(preview+'/?discussionVoice=1&classroomTest=1#lesson');await page.reload();
 let p=await player(page);
 assert.deepEqual(p,{current:true,legacy:false,standard:'OG.1.LESSON.18',badge:true});
 assert.equal(await page.locator('.ogpilot-page').count(),0,'no pilot landing');
 assert.equal(await page.locator('select').count(),0,'no profile questions');
 assert.equal(await page.evaluate(()=>sessionStorage.getItem('jeremiah-og1-classic')),null,'stale classic-view flag ignored');
 assert.equal(await stateAt(page,TEST),moves[0],'fresh test run starts at the first move');
 await shot(page,'1-fresh-entry');
 ok('fresh session: ?classroomTest=1#lesson opens OG.1.LESSON.18 in the current player; legacy not loaded; no pilot landing/profile/survey');

 // 2. Resumed session: test progress survives reload and a new tab.
 const t=createLearningState(content,'direct');t.currentMoveId=moves[4];
 await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[TEST,t]);
 await page.goto(preview+'/#lesson');await page.reload();p=await player(page);
 assert.deepEqual([p.current,p.legacy,p.badge],[true,false,true],'tab keeps test mode on reload without the parameter');
 assert.equal(await stateAt(page,TEST),moves[4],'resumed where the test run left off');
 const tab2=await ctx.newPage();await tab2.goto(preview+'/?classroomTest=1#lesson');const p2=await player(tab2);
 assert.deepEqual([p2.current,p2.legacy],[true,false]);assert.equal(await stateAt(tab2,TEST),moves[4],'new tab resumes the same test run');
 await shot(page,'2-resumed');
 ok('resumed session: reload and a new tab both continue the test run in the current player');

 // 3. Start fresh on request; a reload afterwards resumes rather than wiping again.
 await page.goto(preview+'/?classroomTest=fresh#lesson');await page.reload();p=await player(page);
 assert.equal(p.current,true);assert.equal(await stateAt(page,TEST),moves[0],'fresh run');
 assert.match(page.url(),/classroomTest=1/,'"fresh" is consumed from the address');
 ok('?classroomTest=fresh#lesson restarts only the test run');

 // 4. Real progress and pilot services untouched.
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),REAL),realRaw,'real progress unchanged');
 assert.deepEqual(log.pilot,[],'no /api/pilot/* request');
 assert.deepEqual(log.errors,[],'no page errors');
 ok('real lesson progress unchanged; no /api/pilot/* (access, progress, feedback) request');

 // 5. Leaving test mode returns the tab to normal behaviour.
 await page.goto(preview+'/?classroomTest=0#home');await page.waitForLoadState('networkidle');
 assert.equal(await page.locator('[data-classroom-test-badge]').count(),0);
 ok('?classroomTest=0 leaves test mode');
 await ctx.close();

 // 6. Production build ignores the flag completely.
 {const {ctx,page}=await open();await page.goto(production+'/?classroomTest=1#lesson');const p=await player(page);
  assert.deepEqual([p.current,p.legacy,p.badge],[false,true,false],'production ignores ?classroomTest');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('jeremiah.classroom.test-entry')),null);
  ok('production build: ?classroomTest=1#lesson is ignored (legacy default, no badge, nothing stored)');await ctx.close();}
 await browser.close();
 console.log(`\n${pass} classroom test-entry browser checks passed.`);
})().catch(e=>{console.error(e);process.exit(1);});
