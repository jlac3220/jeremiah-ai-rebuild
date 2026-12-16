// Scene-by-scene walk of every OG.1 lesson move (and each in-move step) on
// 390px and desktop, for the lesson scene interiors before/after gallery (#81).
// Offline: every /api/* is stubbed. Run against a preview-style build:
//   VERCEL_ENV=preview npx vite build --outDir dist-preview && npx vite preview --outDir dist-preview --port 4191
//   SHOTS=<dir> [SEARCH='&lessonVisual=0'] [ONLY=mobile|desktop] node scripts/capture-lesson-scenes.cjs
// Also reports horizontal overflow per step (non-zero exit if any).
const {chromium}=require('playwright');
const base=process.env.JEREMIAH_REVIEW_URL||'http://127.0.0.1:4191';
const extra=process.env.SEARCH||'';
const TEST='jeremiah-learning-state:classroom-test:OG.1.LESSON.18:direct';
const MAX_STEPS=+(process.env.MAX_STEPS||9);
(async()=>{
 const {default:content}=await import('../src/core/classroom/content/OG_1_LESSON.js');
 const {createLearningState}=await import('../src/core/classroom/learningEngine.js');
 const browser=await chromium.launch({args:['--no-sandbox']});
 const sizes=[['mobile',{viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true}],['desktop',{viewport:{width:1366,height:900},deviceScaleFactor:1}]].filter(([l])=>!process.env.ONLY||process.env.ONLY===l);
 const errors=[],overflow=[],log=[];
 const ids=content.instructionalMoves.map(m=>m.id).filter(id=>!process.env.MOVES||process.env.MOVES.split(',').includes(id));
 for(const [label,opts] of sizes){
  const ctx=await browser.newContext({...opts,reducedMotion:'reduce'});
  await ctx.addInitScript(()=>{try{localStorage.setItem('jeremiah.lesson.narration.enabled','false');}catch{/* */}});
  await ctx.route(/\/api\//,r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"offline capture"}'}));
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(label+': '+e.message));
  await page.goto(base+'/?classroomTest=1'+extra+'#lesson');await page.locator('.ogp-page').waitFor();
  for(const id of ids){const mi=content.instructionalMoves.findIndex(m=>m.id===id);
   const all=content.instructionalMoves.map(m=>m.id);
   const s=createLearningState(content,'direct');s.currentMoveId=id;s.completedMoveIds=all.slice(0,all.indexOf(id));
   await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[TEST,s]);
   await page.reload();await page.locator('.ogp-page').waitFor();await page.waitForTimeout(350);
   let prev='';
   for(let step=0;step<MAX_STEPS;step++){
    const sig=await page.evaluate(()=>{const st=document.querySelector('.ogp-stage,.ogp-finish,.og1-exam');return (st?.className||'')+'|'+(document.querySelector('.ogp-stage h1,.ogp-stage h2,.ogp-finish h1,.og1-exam h1')?.textContent||'')+'|'+document.body.innerText.length});
    if(sig===prev)break;prev=sig;
    const name=`${String(mi).padStart(2,'0')}-${id}-${step}`;
    const ov=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
    if(ov>0)overflow.push(`${label} ${name} +${ov}px`);
    await page.screenshot({path:`${process.env.SHOTS}/${label}-${name}.jpg`,quality:70,fullPage:true});
    log.push(`${label} ${name}`);
    const btn=page.locator('.ogp-controls .ogp-action').first();
    if(!(await btn.count())||await btn.isDisabled())break;
    const mv=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}').currentMoveId,TEST);
    await btn.click();await page.waitForTimeout(350);
    const mv2=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}').currentMoveId,TEST);
    if(mv2!==mv)break;
   }
   if(id==='complete'&&await page.locator('.og1-exam-choices').count()){
    // Completion flow: select an answer, finish all ten, then results,
    // Understanding report and final synthesis. Choices are arbitrary; the
    // gallery shows presentation, not a graded outcome.
    const shot=async n=>{const name=`${String(mi).padStart(2,'0')}-${id}-${n}`;const ov=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);if(ov>0)overflow.push(`${label} ${name} +${ov}px`);await page.screenshot({path:`${process.env.SHOTS}/${label}-${name}.jpg`,quality:70,fullPage:true});log.push(`${label} ${name}`);};
    await page.locator('.og1-exam-choices button').nth(1).click();await page.waitForTimeout(200);await shot('1-selected');
    for(let q=0;q<10;q++){await page.locator('.og1-exam-choices button').nth(q%2).click();await page.waitForTimeout(80);await page.locator('.og1-exam-nav .og1-exam-primary').click();await page.waitForTimeout(150);}
    await page.waitForTimeout(400);await page.evaluate(()=>window.scrollTo(0,0));await shot('2-results');
    await page.getByRole('button',{name:/learning-level report/}).click();await page.waitForTimeout(400);await shot('3-understanding');
    await page.getByRole('button',{name:/final summary/}).click();await page.waitForTimeout(400);await shot('4-synthesis');
   }
  }
  await ctx.close();
 }
 await browser.close();
 console.log(log.join('\n'));
 if(overflow.length)console.error('OVERFLOW',overflow);
 if(errors.length)console.error('ERRORS',errors);
 process.exit(errors.length||overflow.length?1:0);
})();
