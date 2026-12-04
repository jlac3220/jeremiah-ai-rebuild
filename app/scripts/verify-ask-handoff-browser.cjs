// Lesson / Practice -> Ask Jeremiah handoff (#127; owner direction #91
// 7422538188), in a real browser. Offline: /api/jeremiah/ask and
// /api/jeremiah/live-voice are local stubs that record exactly what the page
// sends. Every turn here is TYPED (typed fallback; this also runs where the
// browser cannot record AAC). No provider is called; nothing is paid.
//   VERCEL_ENV=preview npx vite build --outDir dist-voice && npx vite preview --outDir dist-voice --port 4197
//   VERCEL_ENV=production npx vite build --outDir dist-voice-prod && npx vite preview --outDir dist-voice-prod --port 4198
//   PREVIEW_URL=http://127.0.0.1:4197 PRODUCTION_URL=http://127.0.0.1:4198 [SHOTS_DIR=...] node scripts/verify-ask-handoff-browser.cjs
const assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright');
const preview=process.env.PREVIEW_URL||'http://127.0.0.1:4197';
const production=process.env.PRODUCTION_URL||'';
const SHOTS=process.env.SHOTS_DIR||'';
const CONSENT_KEY='jeremiah.practice.consent.v1';
const CONSENT=JSON.stringify({role:'adult',at:'2026-12-01T00:00:00.000Z'});
const SHEMA_DAY=new Date('2026-12-05T12:00:00');
const VIEWPORT={width:390,height:844};
const REDIRECT='I don’t discuss that subject. Let’s return to what we’re learning.';
const HOLD='Let’s finish your recall first, and then we can talk about it.';
const OUT_OF_SCOPE="That subject isn't part of my teaching right now. Feel free to ask another question.";
const BROADER='What does it mean to be born again?';
const LESSON_KEY='jeremiah-learning-state:classroom-test:OG.1.LESSON.18:direct';
const nd=lines=>lines.map(l=>JSON.stringify(l)).join('\n')+'\n';
let pass=0;const ok=m=>{pass++;console.log('PASS',m);};

// Stubs. Ask answers in-scope questions and gives its fixed out-of-scope
// line otherwise. Live follows the server rules (askHandoffFor): a broader,
// in-scope question outside the lesson/passage is the SAME redirect plus
// askHandoff; holds never carry it, unless `rogueFlag` (a misbehaving server)
// is set, to prove the page still withholds the handoff during recall.
function stub(ctx,{live=true,rogueFlag=false}={}){
 const seen={ask:[],opens:[],turns:[]};
 return ctx.route(/\/api\//,async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.pathname==='/api/jeremiah/ask'){
   const body=JSON.parse(req.postData()||'{}');seen.ask.push(body);
   const inScope=/born again|baptiz|holy ghost|repent|matter|one lord|god/i.test(body.question);
   return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(inScope?{status:'answered',answer:'Ask answer: '+body.question,sources:[{id:'NB.6.4.18',title:'The New Birth'}]}:{status:'not_covered',answer:OUT_OF_SCOPE,sources:[]})});
  }
  if(u.pathname!=='/api/jeremiah/live-voice')return r.fulfill({status:503,contentType:'application/json',body:'{}'});
  if(!live)return r.fulfill({status:404,contentType:'application/json',body:'{"ok":false}'});
  const action=u.searchParams.get('action');
  if(action==='passkey-status')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({available:true,enrolled:true,enrollOpen:false,verified:true})});
  if(action==='status')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,available:true,blockers:[],ledger:{usd:0,attempts:0},caps:{usd:3,attempts:600},
   surfaces:{ask:{available:true},lesson:{lessons:['OG.1.LESSON.18'],steps:['teach','assessment']},practice:{passages:['Deuteronomy 6:4'],modes:['study','recall']}}})});
  if(action==='open'){const body=JSON.parse(req.postData()||'{}');const n=seen.opens.push(body);
   return r.fulfill({status:200,contentType:'application/x-ndjson',body:nd([{type:'meta',turnId:0,decision:'identity-notice',captions:'I’m Jeremiah, an AI teaching tool.',heard:null},{type:'done',ok:true,sessionToken:'s'+n+'-tok-0',decision:'identity-notice'}])});}
  if(action==='turn'){
   const n=Number(req.headers()['x-live-turn']);const typed=req.postDataBuffer().toString('utf8');
   const surface=seen.opens[seen.opens.length-1]?.surface||{kind:'ask'};seen.turns.push({n,typed,surface});
   const hold=surface.step==='assessment'||surface.mode==='recall';
   const broader=/born again|baptiz/i.test(typed),outside=/weather/i.test(typed);
   const decision=hold?'assessment-hold':broader||outside?'redirect':'teach';
   const captions=hold?HOLD:decision==='redirect'?REDIRECT:`Lesson answer ${n}: The LORD our God is one LORD.`;
   const askHandoff=(rogueFlag&&broader)||(!hold&&broader&&surface.kind!=='ask');
   return r.fulfill({status:200,contentType:'application/x-ndjson',body:nd([{type:'meta',turnId:n,decision,captions,heard:typed,...(askHandoff?{askHandoff:true}:{})},{type:'done',ok:true,sessionToken:'s'+seen.opens.length+'-tok-'+n,decision}])});
  }
  return r.fulfill({status:400,contentType:'application/json',body:'{}'});
 }).then(()=>seen);
}
async function newContext(browser,{seed={},session={},date=null}={}){
 const ctx=await browser.newContext({viewport:VIEWPORT,deviceScaleFactor:SHOTS?2:1});
 await ctx.addInitScript(({seed,session})=>{try{for(const [k,v] of Object.entries(seed))localStorage.setItem(k,v);for(const [k,v] of Object.entries(session))if(!sessionStorage.getItem('__seeded')){sessionStorage.setItem(k,typeof v==='function'?v():v);}sessionStorage.setItem('__seeded','1');}catch{/* optional */}},{seed,session});
 const page=await ctx.newPage();if(date)await page.clock.setFixedTime(date);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 return {ctx,page,errors};
}
const shot=async(page,name)=>{if(SHOTS)await page.screenshot({path:path.join(SHOTS,name+'.png')});};
const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
const place=page=>page.evaluate(()=>{const s=document.querySelector('.ogp-stage');return (s?.getAttribute('aria-label')||'')+' | '+(s?.innerText||'').slice(0,80).replace(/\s+/g,' ');});
const move=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'{}').currentMoveId,LESSON_KEY);
// Everything the handoff keeps (jeremiah.ask.*). Practice's own tab state is separate.
const handoffStorage=page=>page.evaluate(()=>JSON.stringify(Object.fromEntries(Object.entries({...sessionStorage}).filter(([k])=>k.startsWith('jeremiah.ask.')&&k!=='jeremiah.ask.messages.v1'))));
// Into the lesson, then to a place INSIDE a step: Chapter 1, second scene, two phrases revealed.
async function lessonAtPlace(page){
 await page.goto(preview+'/?classroomTest=fresh#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
 await page.getByRole('button',{name:/Skip preview/}).click();
 for(let i=0;i<3;i++){await page.locator('main .ogp-action:visible').first().click();await page.waitForTimeout(250);}
 const here=await place(page);assert.match(here,/EXPLORE/);assert.match(here,/03 \/ 03/);assert.equal(await move(page),'shema-show');
 return here;
}
async function typedLive(scope,text){
 await scope.getByRole('textbox',{name:/type to Jeremiah/i}).fill(text);
 await scope.getByRole('button',{name:'Ask',exact:true}).click();
}

(async()=>{
 const browser=await chromium.launch();

 // ---------- Lesson + Live (typed): in-context, out-of-scope, broader -> Ask -> follow-up -> back ----------
 {const {ctx,page,errors}=await newContext(browser);const seen=await stub(ctx);
  const here=await lessonAtPlace(page);
  await page.getByRole('button',{name:/Talk with Jeremiah about this lesson/}).click();
  const sheet=page.getByRole('dialog',{name:'Talk with Jeremiah'});
  await sheet.getByRole('button',{name:'Type instead'}).click();
  await sheet.getByText('I’m Jeremiah, an AI teaching tool.').waitFor();
  await typedLive(sheet,'What does one LORD mean here?');
  await sheet.getByText(/Lesson answer 1/).waitFor();
  assert.equal(await sheet.getByTestId('live-handoff').count(),0);
  assert.deepEqual(seen.turns[0].surface,{kind:'lesson',lessonId:'OG.1.LESSON.18',step:'teach'});
  ok('lesson: an in-context clarification is answered in the lesson (lesson surface, no handoff offered)');
  await typedLive(sheet,'What is the weather today?');
  await sheet.getByText(REDIRECT).waitFor();
  assert.equal(await sheet.getByTestId('live-handoff').count(),0);
  ok('lesson: an ordinary out-of-scope question gets the one fixed redirect and NO handoff');
  await typedLive(sheet,BROADER);
  await sheet.getByTestId('live-handoff').waitFor();
  assert.equal(await sheet.getByText(REDIRECT).count(),2,'the same approved redirect is spoken');
  await shot(page,'1-lesson-live-handoff-offer');
  assert.equal(seen.ask.length,0,'nothing goes to Ask until the learner chooses');
  await sheet.getByRole('button',{name:'Continue in Ask Jeremiah'}).click();
  await page.locator('#aj-question').waitFor();
  await page.getByText('Ask answer: '+BROADER).waitFor();
  assert.equal(seen.ask.length,1);assert.deepEqual(seen.ask[0],{question:BROADER,history:[]},'Ask receives only the chosen question');
  const ret=page.getByTestId('ask-return');assert.match(await ret.innerText(),/From your lesson · One God/);
  assert.ok(!/one LORD mean|weather|Lesson answer/.test(await handoffStorage(page)),'no lesson captions or other turns are kept');
  await shot(page,'2-ask-after-lesson-handoff');
  ok('lesson -> Ask: the learner chose Continue; Ask received exactly {question, history: []} and answered; the way back is shown');
  await page.locator('#aj-question').fill('Why does that matter?');await page.getByRole('button',{name:'Send question'}).click();
  await page.getByText('Ask answer: Why does that matter?').waitFor();
  assert.equal(seen.ask[1].question,'Why does that matter?');assert.deepEqual(seen.ask[1].history.map(m=>m.role),['user','assistant']);
  assert.equal(seen.ask[1].history[0].text,BROADER);
  ok('Ask: a broad follow-up continues the same Ask discussion with its own history');
  await page.reload();await page.getByTestId('ask-return').waitFor();await page.waitForTimeout(300);
  assert.equal(seen.ask.length,2,'a reload never re-sends the handed-off question');
  await page.getByRole('button',{name:/Back to your lesson/}).click();
  await page.locator('.ogp-page').waitFor();await page.waitForTimeout(300);
  assert.equal(await place(page),here);assert.equal(await move(page),'shema-show');
  assert.ok(await overflow(page)<=1);assert.deepEqual(errors,[]);
  await shot(page,'3-back-in-lesson');
  ok('back to the lesson: same step, same scene, same revealed phrases; a reload of Ask never re-sends; no errors, no sideways scroll');
  await ctx.close();}

 // ---------- Lesson, voice unavailable: typed Continue in Ask Jeremiah and back ----------
 {const {ctx,page,errors}=await newContext(browser);const seen=await stub(ctx,{live:false});
  const here=await lessonAtPlace(page);
  await page.getByRole('button',{name:/Have a broader question/}).click();
  const form=page.getByRole('form',{name:'Continue in Ask Jeremiah'});
  await form.getByRole('textbox').fill('  Why should I be baptized   in Jesus name? ');
  await shot(page,'4-lesson-typed-handoff');
  await form.getByRole('button',{name:'Continue in Ask Jeremiah'}).click();
  await page.getByText('Ask answer: Why should I be baptized in Jesus name?').waitFor();
  assert.deepEqual(seen.ask,[{question:'Why should I be baptized in Jesus name?',history:[]}]);
  await page.getByRole('button',{name:/Back to your lesson/}).click();await page.locator('.ogp-page').waitFor();await page.waitForTimeout(300);
  assert.equal(await place(page),here);
  // "Stay here" keeps the learner in the lesson and hands nothing off.
  await page.getByRole('button',{name:/Have a broader question/}).click();
  await page.getByRole('form',{name:'Continue in Ask Jeremiah'}).getByRole('textbox').fill('What is repentance?');
  await page.getByRole('button',{name:'Stay here'}).click();
  assert.equal(await page.getByRole('form',{name:'Continue in Ask Jeremiah'}).count(),0);
  assert.ok(!(await handoffStorage(page)).includes('repentance'));assert.equal(seen.ask.length,1);
  assert.deepEqual(errors,[]);
  ok('lesson, voice unavailable: typed Continue in Ask Jeremiah carries only the cleaned question, and Back returns to the same place; Stay here hands nothing off');
  await ctx.close();}

 // ---------- Lesson assessment: handoff withheld ----------
 {const {ctx,page,errors}=await newContext(browser);const seen=await stub(ctx);
  await page.goto(preview+'/?classroomTest=fresh#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
  await page.evaluate(k=>{const s=JSON.parse(localStorage.getItem(k));s.currentMoveId='shema-recite';localStorage.setItem(k,JSON.stringify(s));},LESSON_KEY);
  await page.goto(preview+'/?classroomTest=1#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
  await page.getByTestId('ask-handoff-held').waitFor();
  assert.equal(await page.getByRole('button',{name:/Have a broader question/}).count(),0);
  await page.getByRole('button',{name:/Talk with Jeremiah about this lesson/}).click();
  const sheet=page.getByRole('dialog',{name:'Talk with Jeremiah'});
  assert.match(await sheet.getByTestId('live-context').innerText(),/assessment in progress/);
  await sheet.getByRole('button',{name:'Type instead'}).click();await sheet.getByText('I’m Jeremiah, an AI teaching tool.').waitFor();
  await typedLive(sheet,BROADER);await sheet.getByText(HOLD).waitFor();
  assert.equal(await sheet.getByTestId('live-handoff').count(),0);assert.equal(seen.ask.length,0);
  assert.deepEqual(seen.turns[0].surface,{kind:'lesson',lessonId:'OG.1.LESSON.18',step:'assessment'});
  await shot(page,'5-lesson-assessment-held');assert.deepEqual(errors,[]);
  ok('lesson assessment: Continue in Ask is withheld (stated plainly); Live holds; nothing reaches Ask');
  await ctx.close();}

 // ---------- Practice: handoff from the passage, back; protected recall ----------
 {const {ctx,page,errors}=await newContext(browser,{seed:{[CONSENT_KEY]:CONSENT},date:SHEMA_DAY});const seen=await stub(ctx,{rogueFlag:true});
  await page.goto(preview+'/#practice');await page.locator('#pwj-today-title').waitFor();
  assert.match(await page.locator('#pwj-today-title').innerText(),/Deuteronomy 6:4/);
  await page.getByRole('button',{name:/Have a broader question/}).click();
  await page.getByRole('form',{name:'Continue in Ask Jeremiah'}).getByRole('textbox').fill('What is the Holy Ghost?');
  await page.getByRole('form',{name:'Continue in Ask Jeremiah'}).getByRole('button',{name:'Continue in Ask Jeremiah'}).click();
  await page.getByText('Ask answer: What is the Holy Ghost?').waitFor();
  assert.deepEqual(seen.ask,[{question:'What is the Holy Ghost?',history:[]}]);
  assert.match(await page.getByTestId('ask-return').innerText(),/From Practice · Deuteronomy 6:4/);
  assert.ok(!(await handoffStorage(page)).includes('Hear, O Israel'),'the passage text never goes with the handoff');
  assert.ok(!JSON.stringify(seen.ask).includes('Hear, O Israel'));
  await page.getByRole('button',{name:/Back to Practice/}).click();
  await page.getByTestId('practice-welcome-back').waitFor();
  assert.match(await page.getByTestId('practice-welcome-back').innerText(),/Deuteronomy 6:4 is ready/);
  await shot(page,'6-practice-welcome-back');
  ok('practice -> Ask -> back: only the question went to Ask; Practice welcomes the learner back to Deuteronomy 6:4');
  // Recall: start practicing by typing; the handoff is withheld, even if a server wrongly flags one.
  await page.locator('.pwj-body').getByRole('button',{name:/Practice with Jeremiah/}).first().click();
  await page.getByRole('button',{name:/^Type instead$|Type your answer instead/}).first().click();
  await page.locator('#pwj-typed').waitFor();
  await page.getByTestId('ask-handoff-held').waitFor();
  assert.equal(await page.getByRole('button',{name:/Have a broader question/}).count(),0);
  await page.getByRole('button',{name:/Talk with Jeremiah/}).click();
  const recall=page.getByRole('dialog',{name:'Talk with Jeremiah'});
  await recall.getByRole('button',{name:'Type instead'}).click();await recall.getByText('I’m Jeremiah, an AI teaching tool.').waitFor();
  await typedLive(recall,BROADER);await recall.getByText(HOLD).waitFor();
  assert.equal(await recall.getByTestId('live-handoff').count(),0,'no handoff during recall even when flagged');
  assert.deepEqual(seen.turns[seen.turns.length-1].surface,{kind:'practice',passage:'Deuteronomy 6:4',mode:'recall'});
  await shot(page,'7-practice-recall-protected');
  await recall.getByRole('button',{name:'Done'}).click();await page.getByRole('button',{name:'Resume'}).waitFor();
  assert.equal(seen.ask.length,1);
  ok('practice recall (protected): Continue in Ask is withheld on the page and in Live, even against a flagged reply; nothing reaches Ask');
  // Reading the passage first ("Read before you try") is not an assessment: the handoff is offered.
  await page.getByRole('button',{name:'Resume'}).click();
  await page.getByRole('button',{name:/Read before you try/}).click();
  await page.locator('.pwj-study').getByRole('button',{name:/Have a broader question/}).waitFor();
  assert.ok(await overflow(page)<=1);assert.deepEqual(errors,[]);
  ok('practice study: while reading the passage, Continue in Ask is offered again; no errors, no sideways scroll');
  await ctx.close();}

 // ---------- production build: Ask receives a handoff; no Live anywhere ----------
 if(production){const {ctx,page,errors}=await newContext(browser,{session:{'jeremiah.ask.handoff.v1':JSON.stringify({v:1,question:'What is repentance?',from:{kind:'lesson',lessonId:'OG.1.LESSON.18',title:'One God: the confession through Scripture',moveId:'shema-show',moment:1,reveal:0},at:Date.now()})}});
  const seen=await stub(ctx);
  await page.goto(production+'/#askJeremiah');await page.getByText('Ask answer: What is repentance?').waitFor();
  assert.deepEqual(seen.ask,[{question:'What is repentance?',history:[]}]);
  assert.match(await page.getByTestId('ask-return').innerText(),/From your lesson/);
  assert.equal(await page.locator('a.aj-talk').count(),0);
  assert.match(await page.locator('.aj-voice-note').innerText(),/not available yet/);
  await page.getByRole('button',{name:/Hide the way back/}).click();assert.equal(await page.getByTestId('ask-return').count(),0);
  assert.deepEqual(errors,[]);
  ok('production build: typed Ask receives the handed-off question once, shows (and can hide) the way back; no Live entry');
  await ctx.close();}

 await browser.close();
 console.log(`Ask handoff browser checks passed (${pass})`);
})().catch(e=>{console.error(e);process.exit(1);});
