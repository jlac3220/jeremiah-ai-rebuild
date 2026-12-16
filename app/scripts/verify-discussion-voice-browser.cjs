// Communication Engine discussion-voice prototype (?discussionVoice=1) in a
// real browser with a scripted, Safari-like webkitSpeechRecognition. No audio,
// no network: assessment, narration and Bible calls are stubbed (503), and any
// /api/practice/* request fails the run. Run against a preview-style build
// (VERCEL_ENV=preview npm run build; PORT=4184 node server.mjs).
// SHOTS=<dir> saves phone screenshots. Not a substitute for a real iPhone.
const assert=require('node:assert/strict'),{chromium,devices}=require('playwright');
const base=process.env.JEREMIAH_REVIEW_URL||'http://127.0.0.1:4184';
const key='jeremiah-learning-state:OG.1.LESSON.18:direct';
const fakeSpeech=()=>{
 window.__speech={instances:[],gum:0,gumError:null};
 class FakeRecognition{
  constructor(){window.__speech.instances.push(this);this.results=[];}
  start(){setTimeout(()=>{this.onstart?.();setTimeout(()=>this.onaudiostart?.(),5);},10);}
  stop(){setTimeout(()=>{if(this.ended)return;this.ended=true;this.onend?.();},80);}
  abort(){this.ended=true;this.onend?.();}
  // The browser ending recognition by itself (a pause), not the learner.
  browserEnd(){if(this.ended)return;this.ended=true;this.onend?.();}
  say(text,isFinal){const r=Object.assign([{transcript:text}],{isFinal});this.results=[...this.results.filter(x=>x.isFinal),r];this.onresult?.({resultIndex:0,results:this.results});}
 }
 window.SpeechRecognition=undefined;window.webkitSpeechRecognition=FakeRecognition;
 if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{const s=window.__speech;s.gum++;if(s.gumError)throw Object.assign(new Error('x'),{name:s.gumError});return {getTracks:()=>[{stop(){}}]};};
};
(async()=>{
 const {default:content}=await import('../src/core/classroom/content/OG_1_LESSON.js');
 const {createLearningState}=await import('../src/core/classroom/learningEngine.js');
 const browser=await chromium.launch({args:['--no-sandbox']});
 const ctx=await browser.newContext({...devices['iPhone 13']});
 const page=await ctx.newPage(),errors=[],teachBodies=[];let practiceCalls=0;
 page.on('pageerror',e=>errors.push(e.message));
 await ctx.addInitScript(fakeSpeech);
 await page.route(/\/api\/practice\//,r=>{practiceCalls++;return r.abort();});
 await page.route(/\/api\/(jeremiah\/(teach|narration)|bible)/,r=>{if(r.request().url().includes('/api/jeremiah/teach'))teachBodies.push(r.request().postData()||'');return r.fulfill({status:503,contentType:'application/json',body:'{"error":"Offline voice test"}'});});
 await page.goto(base+'/#pilot');await page.getByRole('button',{name:'Start the lesson'}).waitFor();
 for(const select of await page.locator('select').all())await select.selectOption({index:1});
 for(const box of await page.getByRole('checkbox').all())await box.check();
 await page.getByRole('button',{name:'Start the lesson'}).click();
 async function seed(id,search='',{keepSetup=false}={}){
  const state=createLearningState(content,'direct');state.currentMoveId=id;
  await page.evaluate(({key,state,keepSetup})=>{localStorage.setItem(key,JSON.stringify(state));localStorage.setItem('jeremiah.lesson.narration.enabled','false');if(!keepSetup)localStorage.removeItem('jeremiah.classroom.mic-setup.v1');Object.keys(sessionStorage).filter(k=>k.startsWith('og1.voice.')||k==='jeremiah.classroom.discussion-voice').forEach(k=>sessionStorage.removeItem(k));},{key,state,keepSetup});
  await page.goto(base+'/'+search+'#lesson');await page.reload();await page.locator('.og2-voice').waitFor();
  await page.evaluate(()=>{window.__speech.gum=0;window.__speech.instances.length=0;window.__speech.gumError=null;});
 }
 const speak=page.locator('.og2-voice-speak'),box=page.getByRole('textbox'),card=page.locator('.og2-mic-setup'),done=page.getByRole('button',{name:'Done',exact:true});
 const mic=()=>page.evaluate(()=>({gum:window.__speech.gum,instances:window.__speech.instances.length}));
 const say=(text,isFinal)=>page.evaluate(([t,f])=>window.__speech.instances.at(-1).say(t,f),[text,isFinal]);
 const shot=async name=>{if(process.env.SHOTS)await page.locator('.og2-writing-desk').screenshot({path:process.env.SHOTS+'/'+name+'.png'});};

 // 1. Flag off (default preview): existing behaviour, no setup card, no Done.
 await seed('isaiah-try');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 assert.equal(await card.count(),0,'No setup card without the flag');
 assert.equal(await done.count(),0,'No Done button without the flag');
 await speak.click();await page.locator('.og2-voice:not([data-state=listening])').waitFor();
 console.log('PASS flag off: unchanged Classroom voice path.');

 // 2. Flag on: nothing on load; first tap shows the card, not the browser prompt.
 await seed('isaiah-try','?discussionVoice=1');
 assert.equal(await card.count(),0,'Setup card never shown on load');
 assert.deepEqual(await mic(),{gum:0,instances:0},'No microphone request before a tap');
 await speak.click();await card.waitFor();
 assert.deepEqual(await mic(),{gum:0,instances:0},'Opening the card asks nothing of the browser');
 await shot('1-setup-card');
 await page.getByRole('button',{name:'Not now'}).click();
 assert.equal(await card.count(),0);
 assert.deepEqual(await mic(),{gum:0,instances:0});
 await speak.click();await card.waitFor();
 await page.getByRole('button',{name:'Enable microphone'}).click();
 await page.locator('.og2-voice[data-state=listening]').waitFor();
 assert.equal((await mic()).gum,1,'The browser is asked once, from Enable microphone');
 await done.waitFor();
 assert.match(await page.locator('.og2-voice-status').textContent(),/Pause to think any time, then tap Done/);
 console.log('PASS setup card: only after a tap, browser asked only from Enable microphone.');

 // 3. A long pause: the browser ends recognition by itself; the answer continues.
 await say('Isaiah 45 says there is no God beside the Lord',true);
 await page.evaluate(()=>window.__speech.instances.at(-1).browserEnd());
 await page.waitForFunction(()=>window.__speech.instances.length===2);
 await page.locator('.og2-voice[data-state=listening]').waitFor();
 assert.equal(await done.count(),1,'Still listening after the pause');
 assert.equal(await page.locator('.og2-voice-hint').count(),0,'No "microphone didn’t start" message');
 assert.equal((await mic()).gum,1,'Continuing never asks the browser again');
 await say('so the one God of the Shema is the only God',true);
 await shot('2-listening-done');
 assert.equal(await page.locator('.og2-teacher').count(),0,'Nothing graded while speaking');
 await done.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 const heard=await box.inputValue();
 assert.match(heard,/Isaiah 45.*no God beside the Lord.*so the one God of the Shema is the only God/i,'Both parts kept in order: '+heard);
 assert.equal(await box.evaluate(el=>el.readOnly),false,'Transcript editable after Done');
 assert.equal(await page.locator('.og2-teacher').count(),0,'Nothing graded before Check');
 await page.waitForTimeout(300);
 assert.equal(await box.inputValue(),heard,'Transcript unchanged until the learner edits it');
 await shot('3-review');
 console.log('PASS long pause: answer continues, manual Done, editable transcript, nothing graded.');

 // 4. Check submits exactly the reviewed words through the unchanged grader path.
 await box.fill(heard+' alone.');
 await page.locator('nav.ogp-controls button.ogp-action').click();
 await page.locator('.og2-teacher').waitFor();
 assert.equal(teachBodies.length,1,'One assessment request, from Check');
 assert.ok(teachBodies[0].includes(JSON.stringify(heard+' alone.').slice(1,-1)),'Exactly the edited words are submitted');
 console.log('PASS Check: one submission of the learner-edited words (assessment stubbed offline).');

 // 5. Denial: reason shown, typing, never asked again without a tap.
 await seed('shema-try','?discussionVoice=1',{keepSetup:true});
 assert.equal(await page.evaluate(()=>localStorage.getItem('jeremiah.classroom.mic-setup.v1')!==null),true);
 await page.evaluate(()=>{window.__speech.gumError='NotAllowedError';});
 await speak.click();
 await page.locator('.og2-voice[data-input=type]').waitFor();
 assert.match(await page.locator('.og2-voice-error').textContent(),/blocked/);
 await page.waitForTimeout(3000);
 assert.deepEqual(await mic(),{gum:1,instances:0},'No re-ask and no recognizer after a denial');
 await page.evaluate(()=>{window.__speech.gumError=null;});
 await page.getByRole('button',{name:'Try voice again'}).click();
 await page.locator('.og2-voice[data-state=listening]').waitFor();
 assert.equal((await mic()).gum,2,'Asked again only from the learner’s Try voice again');
 await done.click();
 console.log('PASS denial: named reason, typing fallback, no automatic re-ask.');

 // 6. Typed fallback from the card.
 await seed('shema-try','?discussionVoice=1');
 await speak.click();await card.waitFor();
 await page.getByRole('button',{name:'Type instead'}).click();
 await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
 assert.deepEqual(await mic(),{gum:0,instances:0},'Typing asks nothing of the browser');
 console.log('PASS typed fallback from the setup card.');

 // 7. Exact KJV recall keeps its path even with the flag.
 await seed('shema-recite','?discussionVoice=1');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 assert.equal(await card.count(),0);assert.equal(await done.count(),0);
 await say('Hear O Israel',true);
 await page.evaluate(()=>window.__speech.instances.at(-1).browserEnd());
 await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal((await mic()).instances,1,'Recall is not resumed: unchanged behaviour');
 console.log('PASS recall: unchanged with the flag.');

 assert.equal(practiceCalls,0,'Classroom never called /api/practice/*');
 assert.deepEqual(errors,[]);
 await browser.close();
 console.log('PASS discussion-voice browser checks (no /api/practice calls, no page errors).');
})().catch(e=>{console.error(e);process.exit(1);});
