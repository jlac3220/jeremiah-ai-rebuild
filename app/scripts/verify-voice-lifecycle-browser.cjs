// Microphone lifecycle + flame presence in a real browser (Codex #81
// 7358541243; assignment #81 7358578029). Scripted, Safari-like
// webkitSpeechRecognition and getUserMedia whose timing the test controls.
// No audio, no network: teach/narration/Bible are stubbed (503) and any
// /api/practice/* request fails the run. Run against a preview-style build
// (VERCEL_ENV=preview npm run build; PORT=4184 node server.mjs).
// SHOTS=<dir> saves mobile and desktop screenshots of recall and discussion.
// Not a substitute for a real iPhone / Android device.
const assert=require('node:assert/strict'),{chromium,devices}=require('playwright');
const base=process.env.JEREMIAH_REVIEW_URL||'http://127.0.0.1:4184';
const key='jeremiah-learning-state:OG.1.LESSON.18:direct';
const fakeSpeech=()=>{
 window.__speech={instances:[],gum:0,holdGum:false,pendingGum:[],tracks:[],silentNext:false};
 class FakeRecognition{
  constructor(){window.__speech.instances.push(this);this.results=[];this.silent=window.__speech.silentNext;}
  // A "silent" recognizer fires onstart but never captures audio.
  start(){setTimeout(()=>{if(this.ended)return;this.onstart?.();if(!this.silent)setTimeout(()=>this.onaudiostart?.(),5);},10);}
  stop(){setTimeout(()=>{if(this.ended)return;this.ended=true;this.onend?.();},80);}
  abort(){this.aborted=true;if(this.ended)return;this.ended=true;this.onend?.();}
  browserEnd(){if(this.ended)return;this.ended=true;this.onend?.();}
  say(text,isFinal){const r=Object.assign([{transcript:text}],{isFinal});this.results=[...this.results.filter(x=>x.isFinal),r];this.onresult?.({resultIndex:0,results:this.results});}
 }
 window.SpeechRecognition=undefined;window.webkitSpeechRecognition=FakeRecognition;
 const stream=()=>{const track={stopped:false,stop(){this.stopped=true;}};window.__speech.tracks.push(track);return {getTracks:()=>[track]};};
 if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{const s=window.__speech;s.gum++;
  if(!s.holdGum)return Promise.resolve(stream());
  return new Promise(resolve=>s.pendingGum.push(()=>resolve(stream())));};
 window.__grant=()=>{const s=window.__speech;s.pendingGum.splice(0).forEach(fn=>fn());};
};
(async()=>{
 const {default:content}=await import('../src/core/classroom/content/OG_1_LESSON.js');
 const {createLearningState}=await import('../src/core/classroom/learningEngine.js');
 const browser=await chromium.launch({args:['--no-sandbox']});
 const errors=[];let practiceCalls=0;
 async function open(device){
  const ctx=await browser.newContext(device);
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.addInitScript(fakeSpeech);
  await page.route(/\/api\/practice\//,r=>{practiceCalls++;return r.abort();});
  await page.route(/\/api\/(jeremiah\/(teach|narration)|bible)/,r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"Offline voice test"}'}));
  await page.goto(base+'/#pilot');await page.getByRole('button',{name:'Start the lesson'}).waitFor();
  for(const select of await page.locator('select').all())await select.selectOption({index:1});
  for(const box of await page.getByRole('checkbox').all())await box.check();
  await page.getByRole('button',{name:'Start the lesson'}).click();
  return {ctx,page};
 }
 async function seed(page,id,search='?discussionVoice=1'){
  const state=createLearningState(content,'direct');state.currentMoveId=id;
  await page.evaluate(({key,state})=>{localStorage.setItem(key,JSON.stringify(state));localStorage.setItem('jeremiah.lesson.narration.enabled','false');
   localStorage.setItem('jeremiah.classroom.mic-setup.v1',JSON.stringify({done:true,prefer:'voice',at:'2026-12-02T00:00:00.000Z'}));
   Object.keys(sessionStorage).filter(k=>k.startsWith('og1.voice.')||k==='jeremiah.classroom.discussion-voice').forEach(k=>sessionStorage.removeItem(k));},{key,state});
  await page.goto(base+'/'+search+'#lesson');await page.reload();await page.locator('.og2-voice').waitFor();
  await page.evaluate(()=>{const s=window.__speech;s.gum=0;s.instances.length=0;s.holdGum=false;s.pendingGum.length=0;s.tracks.length=0;s.silentNext=false;});
 }
 const phase=page=>page.locator('.og2-voice').getAttribute('data-phase');
 const mood=page=>page.locator('.og2-voice-speak .jv-presence').getAttribute('data-mood');
 const count=page=>page.evaluate(()=>window.__speech.instances.length);

 // ---------- iPhone: lifecycle ----------
 const phone=await open(devices['iPhone 13']);
 let page=phone.page;
 // 1. Delayed permission, then typing: the late grant never opens a recognizer.
 await seed(page,'isaiah-try');
 await page.evaluate(()=>{window.__speech.holdGum=true;});
 // Force the explicit permission step (no prior grant this page load).
 await page.locator('.og2-voice-speak').click();
 await page.waitForFunction(()=>window.__speech.gum===1);
 assert.equal(await phase(page),'permission');
 assert.equal(await mood(page),'preparing','presence is preparing, not listening, during the prompt');
 await page.getByRole('button',{name:'I’d rather type'}).click();
 await page.evaluate(()=>window.__grant());await page.waitForTimeout(800);
 assert.equal(await count(page),0,'no recognizer after choosing typing');
 assert.ok(await page.evaluate(()=>window.__speech.tracks.every(t=>t.stopped)),'late preflight tracks stopped');
 console.log('PASS delayed permission + typing: no late microphone start.');

 // 2. Delayed permission, then leaving the moment.
 await seed(page,'isaiah-try');
 await page.evaluate(()=>{window.__speech.holdGum=true;});
 await page.locator('.og2-voice-speak').click();
 await page.waitForFunction(()=>window.__speech.gum>=1).catch(()=>{});
 const asked=await page.evaluate(()=>window.__speech.gum);
 await page.evaluate(()=>{location.hash='#home';});await page.waitForTimeout(300);
 await page.evaluate(()=>window.__grant());await page.waitForTimeout(800);
 assert.equal(await count(page),0,`no recognizer after leaving (asked=${asked})`);
 console.log('PASS delayed permission + leaving: no late microphone start.');

 // 3. Leaving an active discussion: a late onend cannot resume.
 await seed(page,'isaiah-try');
 await page.locator('.og2-voice-speak').click();
 await page.locator('.og2-voice[data-phase=listening]').waitFor();
 assert.equal(await mood(page),'listening');
 await page.evaluate(()=>window.__speech.instances.at(-1).say('There is no God beside me',true));
 await page.evaluate(()=>{window.__speech.keep=window.__speech.instances.at(-1);location.hash='#home';});await page.waitForTimeout(300);
 await page.evaluate(()=>window.__speech.keep.browserEnd());await page.waitForTimeout(800);
 assert.equal(await count(page),1,'no recognizer created after leaving');
 assert.equal(await page.evaluate(()=>window.__speech.keep.aborted===true),true);
 console.log('PASS leaving an active discussion: microphone released, no resume.');

 // 4. Stalled resume: replacement fires only onstart -> never "Listening"; words kept for review.
 await seed(page,'isaiah-try');
 await page.locator('.og2-voice-speak').click();
 await page.locator('.og2-voice[data-phase=listening]').waitFor();
 await page.evaluate(()=>{const s=window.__speech;s.instances.at(-1).say('Isaiah says the Lord is God alone',true);s.silentNext=true;s.instances.at(-1).browserEnd();});
 await page.waitForFunction(()=>window.__speech.instances.length===2);
 await page.waitForTimeout(150);
 assert.equal(await phase(page),'resuming');
 assert.match(await page.locator('.og2-voice-status').textContent(),/reconnecting/);
 assert.equal(await mood(page),'preparing');
 assert.equal(await page.getByRole('button',{name:'Done',exact:true}).count(),1,'Done stays available while reconnecting');
 if(process.env.SHOTS)await page.locator('.og2-writing-desk').screenshot({path:process.env.SHOTS+'/mobile-discussion-resuming.png'});
 await page.locator('.og2-voice[data-phase=reviewing]').waitFor({timeout:6000});
 assert.match(await page.getByRole('textbox').inputValue(),/Isaiah says the Lord is God alone/);
 assert.match(await page.locator('.og2-voice-hint').textContent(),/stopped listening\. Your words so far are kept/);
 console.log('PASS stalled resume: no false "Listening", bounded, transcript kept for review.');

 // 5. Done keeps a late final tail; review before Check.
 await seed(page,'isaiah-try');
 await page.locator('.og2-voice-speak').click();
 await page.locator('.og2-voice[data-phase=listening]').waitFor();
 await page.getByRole('button',{name:'Done',exact:true}).click();
 await page.evaluate(()=>window.__speech.instances.at(-1).say('because God is one',true));
 await page.locator('.og2-voice[data-phase=reviewing]').waitFor();
 assert.match(await page.getByRole('textbox').inputValue(),/Because God is one/);
 console.log('PASS Done: words arriving just after the tap are kept for review.');

 // ---------- Screenshots: recall + discussion, mobile + desktop ----------
 if(process.env.SHOTS){
  const desk=await open({viewport:{width:1280,height:900},deviceScaleFactor:2});
  for(const [label,p] of [['mobile',page],['desktop',desk.page]]){
   for(const [kind,id] of [['discussion','isaiah-try'],['recall','shema-recite']]){
    await seed(p,id);
    await p.locator('.og2-writing-desk').scrollIntoViewIfNeeded();
    await p.locator('.og2-writing-desk').screenshot({path:`${process.env.SHOTS}/${label}-${kind}-idle.png`});
    await p.locator('.og2-voice-speak').click();
    await p.locator('.og2-voice[data-phase=listening]').waitFor();
    await p.evaluate(t=>window.__speech.instances.at(-1).say(t,false),kind==='recall'?'Hear O Israel the Lord our':'The Lord alone is God and there is');
    await p.waitForTimeout(400);
    await p.locator('.og2-writing-desk').screenshot({path:`${process.env.SHOTS}/${label}-${kind}-listening.png`});
    await p.locator('.og2-voice-speak').click();
    await p.locator('.og2-voice[data-phase=reviewing]').waitFor();
    await p.locator('.og2-writing-desk').screenshot({path:`${process.env.SHOTS}/${label}-${kind}-review.png`});
   }
  }
  await desk.ctx.close();
  // Reduced motion: the presence is still, the listening ring stays distinct.
  const calm=await open({...devices['iPhone 13'],reducedMotion:'reduce'});
  await seed(calm.page,'isaiah-try');
  await calm.page.locator('.og2-voice-speak').click();
  await calm.page.locator('.og2-voice[data-phase=listening]').waitFor();
  assert.equal(await calm.page.locator('.og2-voice-speak .jv-ring').first().evaluate(el=>getComputedStyle(el).animationName),'none');
  await calm.page.locator('.og2-writing-desk').screenshot({path:`${process.env.SHOTS}/mobile-discussion-listening-reduced-motion.png`});
  await calm.ctx.close();
  console.log('PASS screenshots saved; reduced motion stops the ring animation.');
 }

 assert.equal(practiceCalls,0,'Classroom never calls /api/practice/*');
 assert.deepEqual(errors,[],'no page errors');
 await browser.close();
 console.log('PASS voice lifecycle browser checks.');
})().catch(error=>{console.error(error);process.exit(1);});
