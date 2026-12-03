// Representative OG.1 lesson moments on 390px and desktop, for before/after
// visual review (lesson visual flow, #81). Offline: every /api/* is stubbed.
// Run against a preview-style build:
//   VERCEL_ENV=preview npx vite build --outDir dist-preview && npx vite preview --outDir dist-preview --port 4191
//   SHOTS=<dir> [SEARCH='&lessonVisual=0'] node scripts/capture-lesson-visual.cjs
const {chromium}=require('playwright');
const base=process.env.JEREMIAH_REVIEW_URL||'http://127.0.0.1:4191';
const extra=process.env.SEARCH||'';
const TEST='jeremiah-learning-state:classroom-test:OG.1.LESSON.18:direct';
const MOMENTS=[
 ['01-opening','learn',0],
 ['02-shema-encounter','shema-show',0],
 ['03-shema-manuscript','shema-show',1],
 ['04-isaiah-scripture','isaiah-show',0],
 ['05-isaiah-evidence','isaiah-show',1],
 ['06-continuity-thread','continuity-show',1],
 ['07-scenario-question','context-challenge',0],
 ['08-scenario-feedback','context-challenge',0,'answer'],
 ['09-recall','shema-recite',0],
 ['10-discussion','isaiah-try',0],
 ['11-completion','complete',0]
];
(async()=>{
 const {default:content}=await import('../src/core/classroom/content/OG_1_LESSON.js');
 const {createLearningState}=await import('../src/core/classroom/learningEngine.js');
 const browser=await chromium.launch({args:['--no-sandbox']});
 const sizes=[['mobile',{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}],['desktop',{viewport:{width:1366,height:900},deviceScaleFactor:1}]];
 const errors=[];
 for(const [label,opts] of sizes){
  const ctx=await browser.newContext({...opts,reducedMotion:'reduce'});
  await ctx.addInitScript(()=>{try{localStorage.setItem('jeremiah.lesson.narration.enabled','false');}catch{/* */}});
  await ctx.route(/\/api\//,r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"offline capture"}'}));
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(label+': '+e.message));
  await page.goto(base+'/?classroomTest=1'+extra+'#lesson');await page.locator('.ogp-page').waitFor();
  for(const [name,id,advance,action] of MOMENTS){
   const s=createLearningState(content,'direct');s.currentMoveId=id;
   // Realistic, truthful coverage: every move before this one was completed.
   const ids=content.instructionalMoves.map(m=>m.id);s.completedMoveIds=ids.slice(0,ids.indexOf(id));
   await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[TEST,s]);
   await page.goto(base+'/?classroomTest=1'+extra+'#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
   await page.waitForTimeout(300);
   for(let i=0;i<advance;i++){await page.locator('.ogp-controls .ogp-action').first().click();await page.waitForTimeout(250);}
   if(action==='answer'){for(const fs of await page.locator('.la-reasoning fieldset').all())await fs.locator('button').first().click();await page.locator('.ogp-controls .ogp-action').first().click();await page.waitForTimeout(400);}
   await page.waitForTimeout(500);
   await page.screenshot({path:`${process.env.SHOTS}/${label}-${name}.png`,fullPage:label==='mobile'?false:false});
   if(label==='mobile')await page.screenshot({path:`${process.env.SHOTS}/${label}-${name}-full.png`,fullPage:true});
  }
  await ctx.close();
 }
 await browser.close();
 if(errors.length){console.error(errors);process.exit(1);}
 console.log('captured',MOMENTS.length*2);
})();
