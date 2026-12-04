// Browser regression for the feature-first Home. Requires Playwright/Chromium
// in the review environment; no paid API calls, writes, or real user data.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.JEREMIAH_REVIEW_URL||'http://127.0.0.1:4184';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try {
  for (const width of [320,390,768,1440]) {
   const p=await browser.newPage({viewport:{width,height:width<500?844:1000}});
   const errors=[];p.on('pageerror',error=>errors.push(error.message));
   await p.route('**/api/**',r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"Offline review"}'}));
   await p.goto(base+'/#home');
   await p.getByRole('heading',{name:'Jeremiah',level:1}).waitFor();
   assert.equal(await p.getByRole('button',{name:/^(Start|Resume|Review) lesson/}).count(),1,'Only one direct lesson CTA');
   assert.deepEqual(await p.getByRole('navigation',{name:'Main navigation'}).getByRole('button').allTextContents(), ['Home','Lessons','Practice','Ask Jeremiah','Bible']);
   const labels=await p.getByRole('navigation',{name:'Main navigation'}).locator('button svg').count();
   assert.equal(labels,5,'All five nav icons use the same vector treatment');
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width,'Home horizontal overflow at '+width);
   assert.equal(await p.locator('.hv-rail').count(),0,'No competing rails');
   const hero=await p.locator('.hv-masthead').boundingBox(),focus=await p.locator('.hv-focus').boundingBox();
   assert.ok(focus.y>=hero.y+hero.height,'No overlapping panels at '+width);
   await p.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Ask Jeremiah',exact:true}).click();
   assert.ok(p.url().endsWith('#askJeremiah'),'Ask button opens the teacher');
   await p.goto(base+'/#home');
   await p.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Lessons',exact:true}).click();
   assert.ok(p.url().endsWith('#classroom'),'Studies opens classroom, not the current lesson');
   await p.goto(base+'/#home');
   await p.getByRole('button',{name:/View progress/}).click();
   assert.ok(p.url().endsWith('#progress'),'Progress opens independently');
   await p.goto(base+'/#home');
   await p.getByRole('button',{name:'Open profile'}).click();
   assert.ok(p.url().endsWith('#profile'),'Profile opens from Home');
   await p.goto(base+'/#home');
   await p.getByRole('button',{name:/Read in context/}).click();
   assert.ok(p.url().endsWith('#bibleSupport'),'Today’s passage opens the Bible');
   assert.deepEqual(errors,[],'No runtime errors');
   await p.close();
  }
  console.log('PASS home experience: independent routes, daily Scripture, one lesson CTA, five simple icons, 320/390/768/1440 widths');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
