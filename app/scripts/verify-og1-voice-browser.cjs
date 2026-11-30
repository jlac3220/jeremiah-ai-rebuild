// OG.1 voice-first answers in a real browser with a scripted, Safari-like
// webkitSpeechRecognition (no audio; assessment, narration and Bible calls are stubbed).
// Requires a built local server, Playwright and Chromium. Synthetic data only.
// This does not replace verification on a real iPhone; see the PR handoff.
const assert=require('node:assert/strict'),{chromium,devices}=require('playwright');
const base=process.env.JEREMIAH_REVIEW_URL||'http://127.0.0.1:4184';
const key='jeremiah-learning-state:OG.1.LESSON.18:direct';
// Browser speech is a build-time default: on in preview builds, off in production.
// Run against a preview-style build (VERCEL_ENV=preview npm run build) for the full
// learner journey, and against a production build with OG1_VOICE_BUILD=production.
const production=process.env.OG1_VOICE_BUILD==='production';
const fakeSpeech=()=>{
 // Mimics iPhone Safari: no available()/processLocally, earlier finals re-delivered.
 window.__speech={instances:[],deny:false};
 class FakeRecognition{
  constructor(){window.__speech.instances.push(this);this.results=[];}
  start(){setTimeout(()=>{if(window.__speech.deny){this.onerror?.({error:'not-allowed'});this.onend?.();return;}this.onstart?.();if(!window.__speech.noAudio)setTimeout(()=>this.onaudiostart?.(),5);},10);}
  stop(){if(window.__speech.noEnd)return;setTimeout(()=>{if(this.ended)return;this.ended=true;if(window.__speech.lateWords){this.results=[...this.results,Object.assign([{transcript:' '+window.__speech.lateWords}],{isFinal:true})];this.onresult?.({resultIndex:0,results:this.results});}if(window.__speech.finalOnStop){this.results=this.results.map(r=>Object.assign([r[0]],{isFinal:true}));this.onresult?.({resultIndex:0,results:this.results});}this.onend?.();},120);}
  abort(){this.ended=true;this.onend?.();}
  say(text,isFinal){const r=Object.assign([{transcript:text}],{isFinal});this.results=[...this.results.filter(x=>x.isFinal),r];this.onresult?.({resultIndex:0,results:this.results});}
 }
 window.SpeechRecognition=undefined;window.webkitSpeechRecognition=FakeRecognition;
 // getUserMedia stands in for the browser's own permission prompt (gumDelay = time the learner takes).
 Object.assign(window.__speech,{gum:0,trackStops:0,gumDelay:0,gumError:null});
 if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{const s=window.__speech;s.gum++;s.gumAt=s.instances.length;if(s.gumDelay)await new Promise(r=>setTimeout(r,s.gumDelay));if(s.gumError)throw Object.assign(new Error('x'),{name:s.gumError});return {getTracks:()=>[{stop(){s.trackStops++;}}]};};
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
 async function seed(id,search=''){const state=createLearningState(content,'direct');state.currentMoveId=id;await page.evaluate(({key,state})=>{localStorage.setItem(key,JSON.stringify(state));localStorage.setItem('jeremiah.lesson.narration.enabled','false');Object.keys(sessionStorage).filter(k=>k.startsWith('og1.voice.')).forEach(k=>sessionStorage.removeItem(k));},{key,state});await page.goto(base+'/'+search+'#lesson');await page.reload();await page.locator('.og2-voice').waitFor();}
 const speak=page.locator('.og2-voice-speak'),box=page.getByRole('textbox');
 const say=(text,isFinal)=>page.evaluate(([t,f])=>window.__speech.instances.at(-1).say(t,f),[text,isFinal]);

 // 0. Discussion questions show the shared own-words guidance beneath the
 // prompt (linked to the answer box); the rote KJV recall item does not.
 {const text='Answer in your own words. Jeremiah evaluates your understanding, not your spelling, grammar, or sentence structure. Focus on communicating what you understand.';
 for(const id of ['isaiah-try','shema-try']){await seed(id);const g=page.locator('.og2-task-brief [data-answer-guidance=discussion]');assert.equal((await g.innerText()).replace(/\s+/g,' ').trim(),text,id+' shows the guidance');
  if(process.env.GUIDANCE_SHOTS)await page.locator('.og2-task-brief').screenshot({path:process.env.GUIDANCE_SHOTS+'/'+id+'.png'});}
 if(!production){await seed('isaiah-try');await page.getByRole('button',{name:'I’d rather type'}).click();assert.match(await box.getAttribute('aria-describedby'),/-guidance/,'answer box references the guidance');}
 await seed('shema-recite');assert.equal(await page.locator('[data-answer-guidance]').count(),0,'exact recall has no own-words guidance');}

 // 1. No learner-facing enable step anywhere, including the retired ?voice-test=browser link.
 for(const search of ['','?voice-test=browser']){
  await seed('shema-recite',search);
  assert.equal(await page.locator('.og2-voice-test').count(),0,'No owner-test panel');
  assert.equal(await page.getByRole('button',{name:/Turn (on|off)/}).count(),0,'No enable/disable switch');
  assert.equal(await page.evaluate(()=>window.__speech.gum+window.__speech.instances.length),0,'Nothing asks for the microphone on entry');
 }
 if(production){
  // Production build: vendor speech stays off; keyboard dictation path.
  await seed('shema-recite');
  assert.equal(await page.locator('.og2-voice').getAttribute('data-mode'),'keyboard');
  await speak.click();assert.equal(await page.evaluate(()=>window.__speech.instances.length),0,'No speech service starts in production');
  await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');assert.equal(await box.inputValue(),'','Keyboard dictation reveals the empty box and focuses it');
  console.log('PASS production build: vendor speech off, keyboard dictation path, no enable step.');
 }else{
 // 2. Preview default entry: the circular mic is live with no switch or query parameter; one tap records.
 await seed('shema-recite');
 assert.equal(await page.locator('.og2-voice').getAttribute('data-mode'),'browser-service','Voice on by default in preview');
 assert.equal(await page.getByRole('button',{name:'I’d rather type'}).count(),1,'Typing alternative visible');
 // Voice is primary: concise guidance, no empty text box until there are words or typing is chosen.
 assert.equal(await page.locator('.og2-voice-status').textContent(),'Tap to answer');
 assert.equal(await box.count(),0,'No empty text box by default');
 await page.getByRole('button',{name:'I’d rather type'}).click();
 await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
 await page.getByRole('button',{name:'Use my voice instead'}).click();
 assert.equal(await box.count(),0,'Back to voice with no words: box hidden again');
 assert.equal(await page.evaluate(()=>window.__speech.gum+window.__speech.instances.length),0,'No automatic mic activation');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 assert.equal(await speak.getAttribute('aria-pressed'),'true');
 assert.match(await page.locator('.og2-voice-status').textContent(),/Listening · 0:0\d/);
 await say('Hear O Israel',false);await page.locator('.og2-voice-interim',{hasText:'Hear, O Israel'}).waitFor();
 await say('Hear O Israel the Lord our God',true);
 await say('is one',false);
 assert.equal(await box.inputValue(),'Hear, O Israel the Lord our God');
 assert.equal(await box.evaluate(el=>el.readOnly),true,'Textbox is read-only only while recording');
 await say('is one Lord',true);
 assert.equal(await box.inputValue(),'Hear, O Israel the Lord our God is one Lord','Re-delivered finals are not duplicated');
 await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.evaluate(el=>el.readOnly),false);
 await box.fill('Hear, O Israel: The LORD our God is one LORD:');
 assert.equal((await stored()).experience.drafts['shema-recite'].responseText,'Hear, O Israel: The LORD our God is one LORD:','Edited transcript autosaves');
 console.log('PASS default entry: no enable step, one-tap record, live feedback, no duplicate words, editable transcript.');

 // 3. Submitting while recording finishes the words first, asks for confirmation, then submits once.
 await seed('shema-recite');
 await page.evaluate(()=>{window.__speech.finalOnStop=true;});
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('Hear O Israel the Lord our God',true);await say('is one Lord',false);
 const callsBefore=teachCalls;
 await page.locator('nav.ogp-controls button.ogp-action').click();
 await page.locator('.og2-voice-confirm').waitFor();
 assert.equal(await page.locator('.og2-voice-confirm blockquote').textContent(),'Hear, O Israel the Lord our God is one Lord','Confirmation shows the exact words to be graded');
 assert.equal(await page.locator('.og2-teacher').count(),0,'Nothing is graded before confirmation');
 await page.getByRole('button',{name:'Yes, check this answer'}).click();
 await page.locator('.og2-teacher').waitFor();
 const decision=(await stored()).experience.teachingDecision.decision;
 assert.equal(decision.verdict,'strong','Last words spoken before tapping Check are included');
 assert.equal(await box.inputValue(),'Hear, O Israel the Lord our God is one Lord');
 assert.equal(await page.evaluate(()=>window.__speech.instances.at(-1).ended),true);
 assert.equal(teachCalls,callsBefore,'KJV recall is checked locally');
 await page.evaluate(()=>{window.__speech.finalOnStop=false;});
 console.log('PASS submit while recording: recording stops, final words kept, confirmed, one submission.');

 // 3a. Live contextual transcription (real iPhone screenshot, Nov 30: "Here owe Israel ..."): the
 //     raw homophones are never shown while listening; an undecided word waits as "…".
 await seed('shema-recite');
 await page.evaluate(()=>{window.__live=[];new MutationObserver(()=>{const el=document.querySelector('.og2-voice-interim');const box=document.querySelector('textarea');window.__live.push((el?.textContent||'')+' | '+(box?.value||''));}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true});});
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('Here',false);await page.locator('.og2-voice-processing').waitFor();
 assert.equal((await page.locator('.og2-voice-interim').textContent()).trim(),'…','"Here" alone is held, not shown raw');
 await say('Here owe',false);
 await say('Here owe Israel',false);await page.locator('.og2-voice-interim',{hasText:'Hear, O Israel'}).waitFor();
 await say('Here owe Israel the Lord our God is',true);
 assert.equal(await box.inputValue(),'Hear, O Israel the Lord our God is','Final words land in the box already spelled');
 await say('won',false);await page.locator('.og2-voice-processing').waitFor();
 await say('won Lord',false);
 await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.inputValue(),'Hear, O Israel the Lord our God is one Lord');
 const live=await page.evaluate(()=>window.__live);
 assert.ok(live.length>3&&live.every(t=>!/\b(Here|here|owe|won)\b/.test(t)),'No raw homophone ever on screen: '+live.filter(t=>/\b(Here|here|owe|won)\b/.test(t)).join(' / '));
 // Review is the editable box, Re-record, and the lesson's Check button. No extra choices.
 for(const gone of ['Use the exact words heard','Remove last recording','Record it again','Clear my answer'])assert.equal(await page.getByRole('button',{name:gone}).count(),0,'Removed: '+gone);
 assert.equal(await page.locator('.og2-voice-more').count(),0,'No "More options"');
 assert.equal(await page.getByRole('button',{name:'Re-record'}).count(),1);
 assert.equal(await page.getByRole('button',{name:'I’d rather type'}).count(),1,'Typing still reachable');
 if(process.env.SHOT)await page.locator('.og2-writing-desk').screenshot({path:process.env.SHOT});
 assert.equal(await page.locator('.og2-teacher').count(),0,'Nothing graded before Check');
 await box.fill('here o israel the lord our god is won lord');
 assert.equal(await box.inputValue(),'here o israel the lord our god is won lord','Typed text is never normalized');
 console.log('PASS live transcription: homophones spelled in context while listening, undecided words held, simple review.');
 // 3b. "Here Israel" with no "O", still unfinalized at Stop: "Hear" from context; "O" is never inserted.
 //     A wrong answer stays wrong.
 await seed('shema-recite');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('Here Israel the Lord our God is a Lord',false);
 await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.inputValue(),'Hear Israel the Lord our God is a Lord','Hear fixed, missing O left missing, wrong word kept');
 console.log('PASS omitted O not inserted; incorrect answer unchanged.');

 // 3b. Trailing speech after Stop (TV, talking to someone) is not added.
 await seed('isaiah-try');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('The Lord is the first',true);await say('and the last',false);
 await page.evaluate(()=>{window.__speech.lateWords='and now the weather tonight';window.__speech.finalOnStop=true;});
 await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last','Words heard after Stop are dropped');
 await page.evaluate(()=>{window.__speech.lateWords='';window.__speech.finalOnStop=false;});
 // Re-record: a fresh attempt that REPLACES the answer (multi-sentence), not graded until Check.
 const gumBefore=await page.evaluate(()=>window.__speech.gum);
 await page.getByRole('button',{name:'Re-record'}).click();
 await page.locator('.og2-voice[data-state=listening]').waitFor();
 assert.equal(await box.count(),0,'Old words cleared at once during a fresh attempt');
 await say('The Lord is the first and the last. Beside him there is no God.',true);
 await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last. Beside him there is no God.','Re-record replaces, does not append');
 assert.equal(await page.evaluate(()=>window.__speech.gum),gumBefore,'Re-record asks for no new permission');
 assert.equal(await page.locator('.og2-teacher').count(),0,'Re-record never grades');
 // Re-record that hears nothing: the previous answer comes back.
 await page.getByRole('button',{name:'Re-record'}).click();
 await page.locator('.og2-voice[data-state=listening]').waitFor();
 await speak.click();await page.locator('.og2-voice-review-notice').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last. Beside him there is no God.','Nothing heard: previous answer kept');
 // Re-record refused by the browser's speech service: previous answer back, typing offered.
 await page.evaluate(()=>{window.__speech.deny=true;});
 await page.getByRole('button',{name:'Re-record'}).click();
 await page.locator('.og2-voice-error').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last. Beside him there is no God.','Re-record denied: previous answer kept');
 await page.evaluate(()=>{window.__speech.deny=false;});
 await page.getByRole('button',{name:'Try voice again'}).click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await speak.click();await page.locator('.og2-voice[data-phase=idle]').waitFor();
 // Re-record that fails part-way (microphone lost): the previous answer comes back, typing takes over.
 await page.getByRole('button',{name:'Re-record'}).click();
 await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('half a new',false);
 await page.evaluate(()=>{const r=window.__speech.instances.at(-1);r.onerror({error:'network'});r.ended=true;r.onend();});
 await page.locator('.og2-voice-error').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last. Beside him there is no God.','Failure: previous answer recovered');
 await page.getByRole('button',{name:'Try voice again'}).click();
 await page.locator('.og2-voice[data-state=listening]').waitFor();
 await speak.click();await page.locator('.og2-voice[data-phase=idle]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last. Beside him there is no God.','Retry after failure keeps the answer');
 // Clearing the box by hand returns to the microphone, no empty box.
 await box.fill('');
 assert.equal(await box.count(),0,'Cleared answer returns to the microphone, no empty box');
 assert.equal(await page.locator('.og2-voice-status').textContent(),'Tap to answer');
 console.log('PASS re-record: replaces, multi-sentence, no new permission, no grading; nothing heard or failure keeps the previous answer.');

 // 3c. Safari never fires onend: Stop still unlocks the textbox and keeps the words.
 await seed('isaiah-try');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('The Lord is the first and the last',true);
 await page.evaluate(()=>{window.__speech.noEnd=true;});
 await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor({timeout:4000});
 assert.equal(await box.evaluate(el=>el.readOnly),false,'Textbox unlocks even if Safari never ends');
 await say('late words from a stuck session',true);
 assert.equal(await box.inputValue(),'The Lord is the first and the last','A stuck session cannot write after Stop');
 await page.evaluate(()=>{window.__speech.noEnd=false;});
 console.log('PASS stuck recognizer: forced finish, textbox editable, no late writes.');

 // 3d. Multiple recitations: a quiet hint, never removed silently. Check after reviewing is the
 //     explicit submission; only the words in the box are graded.
 await seed('shema-recite');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('Hear O Israel the Lord our God is one Lord Hear O Israel the Lord our God is one Lord',true);
 await speak.click();await page.locator('.og2-voice-flags').waitFor();
 assert.match(await page.locator('.og2-voice-flags').textContent(),/said “Hear, O Israel the Lord our God is one Lord” twice/);
 assert.equal((await box.inputValue()).split('Hear').length-1,2,'Hint does not change the answer');
 await box.fill('Hear O Israel the Lord our God is a Lord');
 // Reload: draft survives in this tab.
 await page.reload();await page.locator('.og2-voice').waitFor();
 assert.equal(await box.inputValue(),'Hear O Israel the Lord our God is a Lord');
 assert.equal(await page.locator('.og2-teacher').count(),0);
 await page.locator('nav.ogp-controls button.ogp-action').click();
 await page.locator('.og2-teacher').waitFor();
 assert.equal(await page.locator('.og2-voice-confirm').count(),0,'Reviewed answer: Check submits once, no extra step');
 assert.equal((await stored()).experience.teachingDecision.decision.verdict,'weak','Only the words in the box are graded');
 console.log('PASS repeats hinted, reload keeps draft, Check after review submits the exact words.');

 // 3e. Typed-only answers keep the one-tap check (no regression).
 await seed('isaiah-try');await page.getByRole('button',{name:'I’d rather type'}).click();await box.fill('Typed only answer');
 await page.locator('nav.ogp-controls button.ogp-action').click();
 await page.locator('.og2-teacher').waitFor();
 assert.equal(await page.locator('.og2-voice-confirm').count(),0);
 console.log('PASS typed-only answers: no extra confirmation step.');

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

 // 5. Denied microphone: named reason, switches to typing, box focused, words kept, retry offered.
 await seed('isaiah-try');await page.getByRole('button',{name:'I’d rather type'}).click();await box.fill('Typed before trying voice');await page.getByRole('button',{name:'Use my voice instead'}).click();await page.evaluate(()=>{window.__speech.deny=true;});
 await speak.click();await page.locator('.og2-voice[data-input=type][data-issue=denied]').waitFor();
 assert.match(await page.locator('.og2-voice-error').textContent(),/Microphone access is blocked/);
 await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
 assert.equal(await box.inputValue(),'Typed before trying voice','Answer kept after denial');
 await box.fill('Typed after denial');assert.equal(await box.inputValue(),'Typed after denial');
 // Retry once the learner allows the microphone.
 await page.evaluate(()=>{window.__speech.deny=false;});
 await page.getByRole('button',{name:'Try voice again'}).click();
 await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('and beside me',true);await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.inputValue(),'Typed after denial and beside me','Voice after typing appends, nothing lost');
 console.log('PASS denied microphone: reason shown, typing focused, words kept, retry works.');

 // 5b. Permission already refused: Jeremiah does not ask the browser again.
 await seed('isaiah-try');
 await page.evaluate(()=>{window.__count=window.__speech.instances.length;navigator.permissions.query=async()=>({state:'denied'});});
 await speak.click();await page.locator('.og2-voice[data-issue=denied]').waitFor();
 assert.equal(await page.evaluate(()=>window.__speech.instances.length-window.__count),0,'No recognizer (no prompt) when permission is already denied');
 console.log('PASS already-denied permission: no new prompt, straight to typing.');

 // 5c. Missing vs busy microphone, told apart only when permission is already granted.
 for(const [name,issue,text] of [['NotReadableError','busy',/Another app is using the microphone/],['NotFoundError','missing',/No working microphone/]]){
  await seed('isaiah-try');
  await page.evaluate(n=>{navigator.permissions.query=async()=>({state:'granted'});navigator.mediaDevices.getUserMedia=async()=>{throw Object.assign(new Error('x'),{name:n});};},name);
  await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
  await say('The Lord is the first',true);
  await page.evaluate(()=>{const r=window.__speech.instances.at(-1);r.onerror({error:'audio-capture'});r.ended=true;r.onend();});
  await page.locator(`.og2-voice[data-issue=${issue}]`).waitFor();
  assert.match(await page.locator('.og2-voice-error').textContent(),text);
  assert.equal(await box.inputValue(),'The Lord is the first');
  assert.equal(await box.evaluate(el=>el.readOnly),false);
 }
 // Without granted permission the diagnostic is skipped (it would prompt): reported as missing.
 await seed('isaiah-try');
 await page.evaluate(()=>{window.__gum=0;navigator.permissions.query=async()=>({state:'prompt'});navigator.mediaDevices.getUserMedia=async()=>{window.__gum++;if(window.__gum>1)throw new Error('x');return {getTracks:()=>[{stop(){}}]};};});
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await page.evaluate(()=>{const r=window.__speech.instances.at(-1);r.onerror({error:'audio-capture'});r.ended=true;r.onend();});
 await page.locator('.og2-voice[data-issue=missing]').waitFor();
 assert.equal(await page.evaluate(()=>window.__gum),1,'Only the tap\'s permission step; no getUserMedia prompt from the diagnostic');
 console.log('PASS missing/busy microphone: named reason, words kept, no extra prompt.');

 // 5d. Runtime failures: start() throws, or the service fails mid-answer.
 await seed('isaiah-try');
 await page.evaluate(()=>{window.__startThrows=true;const R=window.webkitSpeechRecognition;const orig=R.prototype.start;R.prototype.start=function(){if(window.__startThrows)throw new Error('InvalidStateError');return orig.call(this);};});
 await speak.click();await page.locator('.og2-voice[data-issue=failed]').waitFor();
 await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
 await page.evaluate(()=>{window.__startThrows=false;});
 await page.getByRole('button',{name:'Try voice again'}).click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('The Lord is the first',true);
 await page.evaluate(()=>window.__speech.instances.at(-1).onerror({error:'network'}));
 await page.locator('.og2-voice[data-issue=failed]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first');
 console.log('PASS runtime failures: typing takes over, words kept, retry offered.');

 // 5e. Voluntary typing on iPhone: "I'd rather type" mid-recording keeps the words; switching back keeps them too.
 await seed('isaiah-try');
 await speak.click();await page.locator('.og2-voice[data-state=listening]').waitFor();
 await say('The Lord is the first',true);await say('and the last',false);
 await page.evaluate(()=>{window.__speech.finalOnStop=true;});
 await page.getByRole('button',{name:'I’d rather type'}).click();
 await page.locator('.og2-voice[data-input=type]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last','Words finished and kept when switching to typing');
 assert.equal(await box.evaluate(el=>el.readOnly),false);
 await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
 await page.evaluate(()=>{window.__speech.finalOnStop=false;});
 await box.press('End');await box.type(', saith the LORD');
 await page.reload();await page.locator('.og2-voice[data-input=type]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last, saith the LORD','Typing choice and answer survive reload');
 await page.getByRole('button',{name:'Use my voice instead'}).click();
 await page.locator('.og2-voice-speak').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first and the last, saith the LORD','Switching back to voice keeps the answer');
 console.log('PASS voluntary typing on iPhone: switch either way, answer kept, choice remembered in this tab.');

 // 5f. First-tap reliability: "Listening" only once audio really starts. A recognizer that
 // reports onstart but never captures is restarted once, silently; if still dead, the learner is told.
 await seed('isaiah-try');
 await page.evaluate(()=>{window.__speech.noAudio=true;window.__count=window.__speech.instances.length;});
 await speak.click();await page.locator('.og2-voice[data-phase=starting]').waitFor();
 await page.waitForTimeout(400);
 assert.equal(await page.locator('.og2-voice-status').textContent(),'Getting the microphone ready…','Not "Listening" before audio starts');
 assert.equal(await page.locator('.og2-voice[data-phase=listening]').count(),0);
 await page.evaluate(()=>{window.__speech.noAudio=false;});
 await page.locator('.og2-voice[data-phase=listening]').waitFor({timeout:6000});
 assert.equal(await page.evaluate(()=>window.__speech.instances.length-window.__count),2,'One silent restart');
 await say('The Lord is the first',true);await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first','Words captured after the restart');
 await seed('isaiah-try');
 await page.evaluate(()=>{window.__speech.noAudio=true;window.__count=window.__speech.instances.length;});
 await speak.click();
 await page.locator('.og2-voice-hint').waitFor({timeout:8000});
 assert.match(await page.locator('.og2-voice-hint').textContent(),/didn’t start\. Tap it again/);
 assert.equal(await page.locator('.og2-voice').getAttribute('data-phase'),'idle');
 assert.equal(await page.evaluate(()=>window.__speech.instances.length-window.__count),2,'Only one automatic restart, never a loop');
 assert.equal(await box.count(),0,'No words yet: no empty or locked box');
 await page.evaluate(()=>{window.__speech.noAudio=false;});
 await speak.click();await page.locator('.og2-voice[data-phase=listening]').waitFor();
 assert.equal(await page.locator('.og2-voice-hint').count(),0);
 await speak.click();await page.locator('.og2-voice[data-phase=idle]').waitFor();
 console.log('PASS first-tap readiness: no false "Listening", one silent restart, plain retry message.');

 // 5g. First grant (owner iPhone report, Nov 30): the tap asks for the microphone first; no recognizer
 // exists while the prompt is open (even past the readiness watchdog), then capture starts in the same tap.
 await seed('isaiah-try');
 await page.evaluate(()=>{Object.assign(window.__speech,{gum:0,trackStops:0,gumDelay:3200,noAudio:false});window.__count=window.__speech.instances.length;});
 await speak.click();await page.locator('.og2-voice[data-phase=permission]').waitFor();
 assert.equal(await page.locator('.og2-voice-status').textContent(),'Allow the microphone when your browser asks.');
 assert.equal(await speak.isDisabled(),true,'No second tap while the prompt is open');
 await page.waitForTimeout(2800);
 assert.equal(await page.evaluate(()=>window.__speech.instances.length-window.__count),0,'No recognizer (and no restart) during the prompt');
 assert.equal(await page.locator('.og2-voice[data-phase=listening]').count(),0,'Never "Listening" while asking');
 await page.locator('.og2-voice[data-phase=listening]').waitFor({timeout:4000});
 assert.equal(await page.evaluate(()=>window.__speech.instances.length-window.__count),1,'One recognizer, started after the grant, same tap');
 assert.equal(await page.evaluate(()=>[window.__speech.gum,window.__speech.trackStops].join()),'1,1','Permission stream released at once');
 await say('The Lord is the first',true);await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await box.inputValue(),'The Lord is the first','First tap after the grant captures words');
 // Later answers on this page: no second permission request from Jeremiah.
 await page.evaluate(()=>{window.__speech.gumDelay=0;});
 await speak.click();await page.locator('.og2-voice[data-phase=listening]').waitFor();
 await say('and the last',true);await speak.click();await page.locator('.og2-voice[data-state=reviewing]').waitFor();
 assert.equal(await page.evaluate(()=>window.__speech.gum),1,'Granted once per page load');
 // Denial at the prompt: named reason, no recognizer, typing; retry asks again and works.
 await seed('isaiah-try');
 await page.evaluate(()=>{Object.assign(window.__speech,{gum:0,gumError:'NotAllowedError'});window.__count=window.__speech.instances.length;});
 await speak.click();await page.locator('.og2-voice[data-issue=denied]').waitFor();
 assert.equal(await page.evaluate(()=>window.__speech.instances.length-window.__count),0,'Denied: no recognizer started');
 assert.equal(await box.evaluate(el=>el.readOnly),false);
 await page.evaluate(()=>{window.__speech.gumError=null;});
 await page.getByRole('button',{name:'Try voice again'}).click();await page.locator('.og2-voice[data-phase=listening]').waitFor();
 assert.equal(await page.evaluate(()=>window.__speech.gum),2,'Retry asks the browser again (learner chose it)');
 await speak.click();await page.locator('.og2-voice[data-phase=idle]').waitFor();
 console.log('PASS first grant: explicit permission step, capture in the same tap, no repeat request, denial and retry.');

 }
 assert.deepEqual(errors,[]);

 // 8. Desktop (no touch). Nothing asks for the microphone on load in any case.
 async function desktop(setup,label){
  const dctx=await browser.newContext({viewport:{width:1280,height:900}});
  await dctx.addInitScript(fakeSpeech);
  await dctx.addInitScript(setup);
  await dctx.addInitScript(()=>{window.__gum=0;window.__permQ=0;if(navigator.mediaDevices){const g=navigator.mediaDevices.getUserMedia?.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async(...a)=>{window.__gum++;return window.__gumImpl?window.__gumImpl(...a):g(...a);};}});
  const dpage=await dctx.newPage();dpage.on('pageerror',e=>errors.push(label+': '+e.message));
  await dpage.route(/\/api\/(jeremiah\/(teach|narration)|bible)/,r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"Offline voice test"}'}));
  await dpage.goto(base+'/#pilot');await dpage.getByRole('button',{name:'Start the lesson'}).waitFor();
  for(const select of await dpage.locator('select').all())await select.selectOption({index:1});
  for(const b of await dpage.getByRole('checkbox').all())await b.check();
  await dpage.getByRole('button',{name:'Start the lesson'}).click();
  const state=createLearningState(content,'direct');state.currentMoveId='isaiah-try';
  await dpage.evaluate(({key,state})=>{localStorage.setItem(key,JSON.stringify(state));localStorage.setItem('jeremiah.lesson.narration.enabled','false');},{key,state});
  await dpage.goto(base+'/#lesson');await dpage.reload();await dpage.locator('.og2-voice').waitFor();
  await dpage.waitForTimeout(300);
  assert.equal(await dpage.evaluate(()=>window.__gum+window.__speech.instances.length),0,label+': no microphone request before choosing voice');
  return {dctx,dpage,dbox:dpage.getByRole('textbox')};
 }
 // 8a. Browser without speech recognition (e.g. Firefox): typing from the start, reason shown, focus not stolen.
 {const {dctx,dpage,dbox}=await desktop(()=>{window.webkitSpeechRecognition=undefined;},'desktop unsupported');
  await dpage.locator('.og2-voice[data-input=type][data-issue=unsupported]').waitFor();
  assert.match(await dpage.locator('.og2-voice-error').textContent(),/not available in this browser/);
  assert.equal(await dpage.locator('.og2-voice-switch').count(),0,'No voice button where voice cannot work');
  assert.notEqual(await dpage.evaluate(()=>document.activeElement?.tagName),'TEXTAREA','Focus is not moved on load');
  await dbox.fill('Typed on desktop');assert.equal(await dbox.inputValue(),'Typed on desktop');
  await dctx.close();console.log('PASS desktop without speech: typing shown with reason, no prompt, no focus theft.');}
 // 8b. Desktop with a microphone and an on-device model: voice works, "I'd rather type" works.
 {const {dctx,dpage,dbox}=await desktop(()=>{window.webkitSpeechRecognition.available=async()=>'available';},'desktop mic');
  await dpage.locator(production?'.og2-voice[data-mode=on-device-unknown]':'.og2-voice[data-mode=browser-service]').waitFor();
  await dpage.locator('.og2-voice-speak').click();await dpage.locator('.og2-voice[data-state=listening]').waitFor();
  await dpage.evaluate(()=>window.__speech.instances.at(-1).say('The Lord is the first',true));
  await dpage.getByRole('button',{name:'I’d rather type'}).click();await dpage.locator('.og2-voice[data-input=type]').waitFor();
  assert.equal(await dbox.inputValue(),'The Lord is the first');
  await dpage.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
  await dctx.close();console.log('PASS desktop with microphone: records, voluntary typing keeps the words.');}
 // 8c. Desktop without a microphone: recognizer reports audio-capture; with permission granted the diagnostic says missing.
 {const {dctx,dpage,dbox}=await desktop(()=>{window.webkitSpeechRecognition.available=async()=>'available';navigator.permissions.query=async()=>({state:'granted'});window.__gumImpl=async()=>{throw Object.assign(new Error('x'),{name:'NotFoundError'});};},'desktop no mic');
  await dpage.getByRole('button',{name:'I’d rather type'}).click();await dbox.fill('Draft first');await dpage.getByRole('button',{name:'Use my voice instead'}).click();
  await dpage.locator('.og2-voice-speak').click();await dpage.locator('.og2-voice[data-state=listening]').waitFor();
  await dpage.evaluate(()=>{const r=window.__speech.instances.at(-1);r.onerror({error:'audio-capture'});r.ended=true;r.onend();});
  await dpage.locator('.og2-voice[data-issue=missing]').waitFor();
  await dpage.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
  assert.equal(await dbox.inputValue(),'Draft first');
  await dctx.close();console.log('PASS desktop without microphone: named reason, typing focused, draft kept.');}
 // 8d. Desktop Chrome without an on-device model: probe on tap, then typing with reason (vendor service stays off).
 if(production){const {dctx,dpage}=await desktop(()=>{window.webkitSpeechRecognition.available=async()=>'downloadable';},'desktop no model');
  await dpage.locator('.og2-voice-speak').click();
  await dpage.locator('.og2-voice[data-input=type][data-issue=unsupported]').waitFor();
  assert.equal(await dpage.evaluate(()=>window.__speech.instances.length),0);
  await dctx.close();console.log('PASS desktop without on-device speech: typing with reason, nothing sent to a vendor.');}
 assert.deepEqual(errors,[]);
 await browser.close();console.log('PASS OG.1 voice browser checks.');
})().catch(e=>{console.error(e);process.exit(1);});
