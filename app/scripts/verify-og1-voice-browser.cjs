// OG.1 voice-first answers in a real browser with a scripted, Safari-like
// webkitSpeechRecognition (no audio; assessment, narration and Bible calls are stubbed).
// Requires a built local server, Playwright and Chromium. Synthetic data only.
// This does not replace verification on a real iPhone; see the PR handoff.
const assert=require('node:assert/strict'),{chromium,devices}=require('playwright');
const base=process.env.JEREMIAH_REVIEW_URL||'http://127.0.0.1:4184';
const key='jeremiah-learning-state:OG.1.LESSON.18:direct';
const fakeSpeech=()=>{
 // Mimics iPhone Safari: no available()/processLocally, earlier finals re-delivered.
 window.__speech={instances:[],deny:false};
 class FakeRecognition{
  constructor(){window.__speech.instances.push(this);this.results=[];}
  start(){setTimeout(()=>{if(window.__speech.deny){this.onerror?.({error:'not-allowed'});this.onend?.();return;}this.onstart?.();},10);}
  stop(){setTimeout(()=>{if(this.ended)return;this.ended=true;if(window.__speech.finalOnStop){this.results=this.results.map(r=>Object.assign([r[0]],{isFinal:true}));this.onresult?.({resultIndex:0,results:this.results});}this.onend?.();},120);}
  abort(){this.ended=true;this.onend?.();}
  say(text,isFinal){const r=Object.assign([{transcript:text}],{isFinal});this.results=[...this.results.filter(x=>x.isFinal),r];this.onresult?.({resultIndex:0,results:this.results});}
 }
 window.SpeechRecognition=undefined;window.webkitSpeechRecognition=FakeRecognition;
};
(async()=>{
 const {default:content}=await import('../src/core/classroom/content/OG_1_LESSON.js');
 const {createLearningState}=await import('../src/core/classroom/learningEngine.js');
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const ctx=await browser.newContext({...devices['iPhone 13']});
 const page=await ctx.newPage(),errors=[];let teachCalls=0;
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.addInitScript(fakeSpeech);
 await page.route(/\/api\/(jeremiah\/(teach|narration)|bible)/,r=>{if(r.request().url().includes('/api/jeremiah/teach'))teachCalls++;return r.fulfill({status:503,contentType:'application/json',body:'{"error":"Offline voice test"}'});});
 await page.goto(base+'/#pilot');await page.getByRole('button',{name:'Start the lesson'}).waitFor();
 for(const select of await page.locator('select').all())await select.selectOption({index:1});
 for(const box of await page.getByRole('checkbox').all())await box.check();
 await page.getByRole('button',{name:'Start the lesson'}).click();
 const stored=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
 async function seed(id,search=''){const state=createLearningState(content,'direct');state.currentMoveId=id;await page.evaluate(({key,state})=>{localStorage.setItem(key,JSON.stringify(state));localStorage.setItem('jeremiah.lesson.narration.enabled','false');},{key,state});await page.goto(base+'/'+search+'#lesson');await page.reload();await page.locator('.og2-voice').waitFor();}
 const speak=page.locator('.og2-voice-speak'),box=page.getByRole('textbox');
 const say=(text,isFinal)=>page.evaluate(([t,f])=>window.__speech.instances.at(-1).say(t,f),[text,isFinal]);

 // 1. Default: Safari-style speech exists but stays off; keyboard path, no opt-in offered to learners.
 await seed('shema-recite');
 assert.equal(await page.locator('.og2-voice').getAttribute('data-mode'),'keyboard');
 assert.equal(await page.locator('.og2-voice-test').count(),0,'Learners never see the owner test');
 await speak.click();assert.equal(await page.evaluate(()=>window.__speech.instances.length),0,'No speech service starts without opt-in');
 assert.equal(await box.evaluate(el=>el===document.activeElement),true);
 console.log('PASS default: vendor speech off, keyboard dictation path, no owner test shown.');

 // 2. Owner test link offers a per-device opt-in; one tap then records.
 await seed('shema-recite','?voice-test=browser');
 await page.getByRole('button',{name:'Turn on for this device'}).click();
 await page.locator('.og2-voice[data-mode=browser-service]').waitFor();
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 assert.equal(await speak.getAttribute('aria-pressed'),'true');
 assert.match(await page.locator('.og2-voice-status').textContent(),/Listening… 0:0\d/);
 await say('Hear O Israel',false);await page.locator('.og2-voice-interim',{hasText:'Hear O Israel'}).waitFor();
 await say('Hear O Israel the Lord our God',true);
 await say('is one',false);
 assert.equal(await box.inputValue(),'Hear O Israel the Lord our God');
 assert.equal(await box.evaluate(el=>el.readOnly),true,'Textbox is read-only only while recording');
 await say('is one Lord',true);
 assert.equal(await box.inputValue(),'Hear O Israel the Lord our God is one Lord','Re-delivered finals are not duplicated');
 await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.evaluate(el=>el.readOnly),false);
 await box.fill('Hear, O Israel: The LORD our God is one LORD:');
 assert.equal((await stored()).experience.drafts['shema-recite'].responseText,'Hear, O Israel: The LORD our God is one LORD:','Edited transcript autosaves');
 console.log('PASS owner opt-in: one-tap record, live feedback, no duplicate words, editable transcript.');

 // 3. Submitting while recording finishes the words first, then submits the whole answer once.
 await seed('shema-recite');await box.fill('');
 await page.evaluate(()=>{window.__speech.finalOnStop=true;});
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('Hear O Israel the Lord our God',true);await say('is one Lord',false);
 await page.locator('nav.ogp-controls button.ogp-action').click();
 await page.locator('.og2-teacher').waitFor();
 const decision=(await stored()).experience.teachingDecision.decision;
 assert.equal(decision.verdict,'strong','Last words spoken before tapping Check are included');
 assert.equal(await box.inputValue(),'Hear O Israel the Lord our God is one Lord');
 assert.equal(await page.evaluate(()=>window.__speech.instances.at(-1).ended),true);
 await page.evaluate(()=>{window.__speech.finalOnStop=false;});
 console.log('PASS submit while recording: recording stops, final words kept, one submission.');

 // 4. Interrupted (app switch / call): listening stops and words are kept.
 await seed('isaiah-try');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('The Lord is the first and the last',true);
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
 await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last');
 await page.evaluate(()=>{delete document.visibilityState;});
 // Microphone lost mid-answer.
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('beside him there is no God',true);
 await page.evaluate(()=>{const r=window.__speech.instances.at(-1);r.onerror({error:'audio-capture'});r.ended=true;r.onend();});
 await page.locator('.og2-voice-error').waitFor();
 assert.match(await page.locator('.og2-voice-error').textContent(),/words so far are kept/);
 assert.equal(await box.inputValue(),'The Lord is the first and the last beside him there is no God');
 console.log('PASS interrupted: app switch and lost microphone keep the transcript.');

 // 5. Denied microphone: clear message, falls back to keyboard, typing still works.
 await seed('isaiah-try');await page.evaluate(()=>{window.__speech.deny=true;});
 await speak.click();await page.locator('.og2-voice-error').waitFor();
 assert.match(await page.locator('.og2-voice-error').textContent(),/Microphone access is off/);
 assert.equal(await page.locator('.og2-voice').getAttribute('data-mode'),'keyboard');
 assert.equal(await page.locator('.og2-voice').getAttribute('data-state'),'idle');
 await box.fill('Typed after denial');assert.equal(await box.inputValue(),'Typed after denial');
 console.log('PASS denied microphone: message, keyboard fallback, typing works.');

 // 6. Chrome-style on-device probe never runs on page load (it crashed Chromium 158 headless).
 await page.evaluate(()=>{window.__speech.deny=false;});await seed('isaiah-try');
 await page.evaluate(()=>{window.__probed=0;window.__count=window.__speech.instances.length;window.webkitSpeechRecognition.available=async()=>{window.__probed++;return 'downloadable';};});
 await page.getByRole('button',{name:'Turn off owner test'}).click();
 await page.locator('.og2-voice[data-mode=on-device-unknown]').waitFor();
 assert.equal(await page.evaluate(()=>window.__probed),0);
 await speak.click();await page.locator('.og2-voice[data-mode=keyboard]').waitFor();
 assert.equal(await page.evaluate(()=>window.__probed),1,'Probed once, on tap');
 assert.equal(await page.evaluate(()=>window.__speech.instances.length-window.__count),0,'No recording starts when no local model');
 console.log('PASS on-device probe only on tap; no model means keyboard, no vendor service.');

 // 7. Opt-out removed the device flag.
 assert.equal(await page.evaluate(()=>localStorage.getItem('og1.voiceTest.browserSpeech')),null);
 assert.deepEqual(errors,[]);
 await browser.close();console.log('PASS OG.1 voice browser checks.');
})().catch(e=>{console.error(e);process.exit(1);});
