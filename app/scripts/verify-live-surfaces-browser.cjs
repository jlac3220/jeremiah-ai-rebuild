// Live Jeremiah inside Ask, Lessons and Scripture Practice (#81 7412625248,
// brief #91 7412509786), in a real browser. Offline: Chromium's fake
// microphone plays a generated WAV, and /api/jeremiah/live-voice is a local
// stub that records what each surface sends (surface context, voice vs typed
// turns, the signed-token chain) and streams back approved-style NDJSON with
// a short MP3, imitating the server's surface rules (assessment / recall
// hold, surface-unavailable). The real server rules are tested offline in
// prototypes/jeremiah-live/test-voice.mjs. No provider is called; nothing is
// paid.
//   VERCEL_ENV=preview npx vite build --outDir dist-voice && npx vite preview --outDir dist-voice --port 4197
//   VERCEL_ENV=production npx vite build --outDir dist-voice-prod && npx vite preview --outDir dist-voice-prod --port 4198
//   PREVIEW_URL=http://127.0.0.1:4197 PRODUCTION_URL=http://127.0.0.1:4198 [SHOTS_DIR=...] node scripts/verify-live-surfaces-browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{chromium}=require('playwright');
const preview=process.env.PREVIEW_URL||'http://127.0.0.1:4197';
const production=process.env.PRODUCTION_URL||'';
const SHOTS=process.env.SHOTS_DIR||'';
const LONG=fs.readFileSync(path.join(__dirname,'../public/practice-audio/5062c8f6125036ac257e03678644d1e901e9cb18e4913d3ff9dcc4f6985e9128.mp3'));
const SHORT=fs.readFileSync(path.join(__dirname,'../public/practice-audio/2ebe383f704bb7c10ac1b4a700616b69a5cf60aae1f4b791ed27d9159205de8d.mp3'));
const CONSENT_KEY='jeremiah.practice.consent.v1';
const CONSENT=JSON.stringify({role:'adult',at:'2026-12-01T00:00:00.000Z'});
const HOLD='Let’s finish your recall first, and then we can talk about it.';
// Today's verse is Deuteronomy 6:4 on this date (standardsPractice.todaysVerse).
const SHEMA_DAY=new Date('2026-12-05T12:00:00');

function wav(segments){
 const sr=16000,total=segments.reduce((a,[,s])=>a+Math.round(s*sr),0),buf=Buffer.alloc(44+total*2);
 buf.write('RIFF',0);buf.writeUInt32LE(36+total*2,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);
 buf.writeUInt32LE(sr,24);buf.writeUInt32LE(sr*2,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(total*2,40);
 let o=44,n=0;
 for(const [kind,secs] of segments)for(let i=0;i<Math.round(secs*sr);i++,n++){
  const t=n/sr;let v=0;
  if(kind==='voice')v=(0.35*Math.sin(2*Math.PI*180*t)+0.2*Math.sin(2*Math.PI*360*t)+0.1*Math.sin(2*Math.PI*720*t))*(0.6+0.4*Math.sin(2*Math.PI*4*t));
  else v=(Math.random()-0.5)*0.004;
  buf.writeInt16LE(Math.max(-32768,Math.min(32767,Math.round(v*32767))),o);o+=2;
 }
 return buf;
}
// Turn 1 at ~1.5 s (answered with the LONG clip), turn 2 while Jeremiah is
// still speaking (barge-in), then a long silence for typing, mute and end.
const WAV=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'live-surfaces-')),'mic.wav');
fs.writeFileSync(WAV,wav([['silence',1.5],['voice',1.4],['silence',3.2],['voice',1.6],['silence',60]]));
const nd=lines=>lines.map(l=>JSON.stringify(l)).join('\n')+'\n';
const VIEWPORT={width:390,height:844};

let pass=0;const ok=m=>{pass++;console.log('PASS',m);};

// Stub of /api/jeremiah/live-voice that follows the server's surface rules.
function stub(ctx,{status={},openFails=null}={}){
 const seen={opens:[],turns:[],other:[]};
 const surfaces={ask:{available:true},lesson:{lessons:['OG.1.LESSON.18'],steps:['teach','assessment']},practice:{passages:['Deuteronomy 6:4'],modes:['study','recall']}};
 return ctx.route(/\/api\//,async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.pathname==='/api/jeremiah/live-voice'&&u.searchParams.get('action')==='passkey-status')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({available:true,enrolled:true,enrollOpen:false,verified:true})});
  if(u.pathname!=='/api/jeremiah/live-voice'){seen.other.push(u.pathname);return r.fulfill({status:503,contentType:'application/json',body:'{}'});}
  const action=u.searchParams.get('action');
  if(action==='status')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,available:true,blockers:[],ledger:{usd:0,attempts:0},caps:{usd:3,attempts:600},acceptance:{mode:'owner-private-test',independentSafetyAcceptance:false,ownerPrivateTest:{approvalRef:'#81 7390674693',expiresAt:'2026-12-10T20:00:00Z'}},surfaces,...status})});
  const h=req.headers();
  if(action==='open'){
   const body=JSON.parse(req.postData()||'{}');const n=seen.opens.push(body);
   if(openFails)return r.fulfill({status:openFails.status,contentType:'application/json',body:JSON.stringify({ok:false,reason:openFails.reason})});
   return r.fulfill({status:200,contentType:'application/x-ndjson',body:nd([{type:'meta',turnId:0,decision:'identity-notice',captions:'I’m Jeremiah, an AI teaching tool.',heard:null},{type:'audio',b64:SHORT.toString('base64')},{type:'done',ok:true,sessionToken:'s'+n+'-tok-0',decision:'identity-notice',sources:[],timing:{marks:{}}}])});
  }
  if(action==='turn'){
   const n=Number(h['x-live-turn']);const type=String(h['content-type']||'').split(';')[0];
   const body=req.postDataBuffer();const typed=type==='text/plain'?body.toString('utf8'):null;
   const surface=seen.opens[seen.opens.length-1]?.surface||{kind:'ask'};
   seen.turns.push({n,type,bytes:body?body.length:0,token:h['x-live-session'],typed,surface,at:Date.now()});
   const sid='s'+seen.opens.length;
   const hold=surface.step==='assessment'||surface.mode==='recall';
   const captions=hold?HOLD:`Answer ${n} (${surface.kind}): The LORD our God is one LORD.`;
   const audio=n===1&&!typed?LONG:SHORT;
   return r.fulfill({status:200,contentType:'application/x-ndjson',body:nd([{type:'meta',turnId:n,decision:hold?'assessment-hold':'teach',captions,heard:typed||('Question '+n)},{type:'audio',b64:audio.toString('base64')},{type:'done',ok:true,sessionToken:sid+'-tok-'+n,decision:hold?'assessment-hold':'teach',sources:hold?[]:['OG.1.1.18'],timing:{marks:{}}}])});
  }
  return r.fulfill({status:400,contentType:'application/json',body:'{}'});
 }).then(()=>seen);
}
async function newContext(browser,{seed={},denyMic=false,date=null}={}){
 const ctx=await browser.newContext({viewport:VIEWPORT,deviceScaleFactor:SHOTS?2:1,permissions:['microphone']});
 await ctx.addInitScript(({seed,denyMic})=>{
  window.__pauses=0;const p=HTMLMediaElement.prototype.pause;HTMLMediaElement.prototype.pause=function(){window.__pauses++;return p.call(this);};
  try{for(const [k,v] of Object.entries(seed))localStorage.setItem(k,v);}catch{/* optional */}
  // Unavailable-voice recovery: the microphone refuses until the test allows it.
  window.__denyMic=denyMic;
  const md=navigator.mediaDevices,gum=md&&md.getUserMedia.bind(md);
  if(md)md.getUserMedia=c=>window.__denyMic?Promise.reject(new DOMException('denied','NotAllowedError')):gum(c);
 },{seed,denyMic});
 const page=await ctx.newPage();
 if(date)await page.clock.setFixedTime(date);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 return {ctx,page,errors};
}
const shot=async(page,name)=>{if(SHOTS)await page.screenshot({path:path.join(SHOTS,name+'.png')});};
const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
const waitTurns=(seen,count,timeout=20000)=>new Promise((res,rej)=>{const t0=Date.now();const i=setInterval(()=>{if(seen.turns.length>=count){clearInterval(i);res();}else if(Date.now()-t0>timeout){clearInterval(i);rej(new Error('timed out waiting for '+count+' turns; got '+seen.turns.length));}},50);});

// The full back-and-forth on one surface: spoken turn, interruption,
// follow-up, typed follow-up in the same session, mute, end and restart.
async function conversation(label,page,seen,scope,expectSurface){
 const root=scope;
 await root.getByRole('button',{name:'Start conversation'}).click();
 await root.getByText('I’m Jeremiah, an AI teaching tool.').waitFor();
 assert.deepEqual(seen.opens[seen.opens.length-1].surface,expectSurface,'open carries the surface context');
 ok(`${label}: learner chooses voice -> session opens with surface ${JSON.stringify(expectSurface)}; AI identity notice first`);
 await root.getByText(new RegExp(`Answer 1 \\(${expectSurface.kind}\\)`)).waitFor({timeout:15000});
 const t1=seen.turns[0];assert.equal(t1.type,'audio/mp4');assert.ok(t1.bytes>1000);assert.equal(t1.token,'s'+seen.opens.length+'-tok-0');
 ok(`${label}: spoken turn sent hands-free (audio/mp4, ${t1.bytes} bytes) and answered`);
 await waitTurns(seen,2);
 const t2=seen.turns[1];assert.equal(t2.n,2);assert.equal(t2.token,'s'+seen.opens.length+'-tok-1','follow-up chains the newest signed token');
 assert.ok(await page.evaluate(()=>window.__pauses)>0,'Jeremiah’s audio was stopped by the interruption');
 await root.getByText(new RegExp(`Answer 2 \\(${expectSurface.kind}\\)`)).waitFor({timeout:15000});
 ok(`${label}: talking over Jeremiah interrupts him; the spoken follow-up continues the same session`);
 await shot(page,label+'-1-conversation');
 // Typed follow-up in the same gated session.
 const box=root.getByRole('textbox',{name:/type to Jeremiah/i});
 await box.fill('Why does that matter for me?');
 await root.getByRole('button',{name:'Ask',exact:true}).click();
 await root.getByText(new RegExp(`Answer 3 \\(${expectSurface.kind}\\)`)).waitFor({timeout:15000});
 const t3=seen.turns[2];assert.equal(t3.type,'text/plain');assert.equal(t3.typed,'Why does that matter for me?');assert.equal(t3.token,'s'+seen.opens.length+'-tok-2');
 ok(`${label}: typed follow-up goes into the same gated session (text/plain, chained token) and is answered`);
 // Mute: nothing is sent while muted; Unmute resumes listening.
 await root.getByRole('button',{name:'Mute'}).click();
 await root.getByText(/Microphone muted/).waitFor();
 const before=seen.turns.length;await page.waitForTimeout(1200);assert.equal(seen.turns.length,before);
 await root.getByRole('button',{name:'Unmute'}).click();
 ok(`${label}: Mute stops listening (no turns sent), Unmute resumes`);
 await root.getByRole('button',{name:'End',exact:true}).click();
 await root.getByText('Conversation ended.').waitFor();
 await root.getByRole('button',{name:'Start a new conversation'}).waitFor();
 ok(`${label}: End stops the conversation; a new one can be started`);
}

(async()=>{
 const launch=()=>chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+WAV,'--autoplay-policy=no-user-gesture-required']});

 // ---------- Ask Jeremiah ----------
 {const browser=await launch();const {ctx,page,errors}=await newContext(browser);const seen=await stub(ctx);
  await page.goto(preview+'/#askJeremiah');await page.locator('a.aj-talk').click();
  await page.getByRole('heading',{name:'Talk with Jeremiah'}).waitFor();
  await conversation('ask',page,seen,page,{kind:'ask'});
  assert.ok(await overflow(page)<=1);assert.deepEqual(errors,[]);
  // Back to typed Ask: the typed composer is still the primary path.
  await page.locator('a.jl-back').click();await page.locator('#aj-question').waitFor();
  ok('ask: back to Ask Jeremiah; the typed composer is intact; no page errors, no horizontal scroll');
  await browser.close();}

 // ---------- Lessons ----------
 {const browser=await launch();const {ctx,page,errors}=await newContext(browser);const seen=await stub(ctx);
  await page.goto(preview+'/?classroomTest=1#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
  const entry=page.getByRole('button',{name:/Talk with Jeremiah about this lesson/});await entry.waitFor();
  await shot(page,'lesson-0-entry');
  await entry.click();
  const sheet=page.getByRole('dialog',{name:'Talk with Jeremiah'});await sheet.waitFor();
  assert.match(await sheet.getByTestId('live-context').innerText(),/About this lesson/);
  await conversation('lesson',page,seen,sheet,{kind:'lesson',lessonId:'OG.1.LESSON.18',step:'teach'});
  await sheet.getByRole('button',{name:'Done'}).click();
  await sheet.waitFor({state:'detached'});await page.locator('.ogp-page').waitFor();
  assert.ok(await overflow(page)<=1);assert.deepEqual(errors,[]);
  ok('lesson: Done closes the sheet and returns to the same lesson; no page errors, no horizontal scroll');
  await browser.close();}

 // Unavailable-voice recovery inside a lesson: the microphone is refused,
 // the conversation continues by typing, then voice is tried again.
 {const browser=await launch();const {ctx,page,errors}=await newContext(browser,{denyMic:true});const seen=await stub(ctx);
  await page.goto(preview+'/?classroomTest=1#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
  await page.getByRole('button',{name:/Talk with Jeremiah about this lesson/}).click();
  const sheet=page.getByRole('dialog',{name:'Talk with Jeremiah'});
  await sheet.getByRole('button',{name:'Start conversation'}).click();
  await sheet.getByTestId('voice-off').waitFor();
  assert.match(await sheet.getByTestId('voice-off').innerText(),/microphone isn’t available/i);
  await sheet.getByText('I’m Jeremiah, an AI teaching tool.').waitFor();
  await shot(page,'lesson-2-voice-off');
  await sheet.getByRole('textbox',{name:/type to Jeremiah/i}).fill('What does one LORD mean?');
  await sheet.getByRole('button',{name:'Ask',exact:true}).click();
  await sheet.getByText(/Answer 1 \(lesson\)/).waitFor();
  assert.equal(seen.turns[0].type,'text/plain');
  ok('lesson: microphone refused -> voice off is stated plainly; typing continues the same conversation');
  await page.evaluate(()=>{window.__denyMic=false;});
  await sheet.getByRole('button',{name:'Try voice again'}).click();
  await sheet.getByTestId('voice-off').waitFor({state:'detached'});
  await waitTurns(seen,2);assert.equal(seen.turns[1].type,'audio/mp4');
  await sheet.getByText(/Answer 2 \(lesson\)/).waitFor({timeout:15000});
  assert.deepEqual(errors,[]);
  ok('lesson: Try voice again recovers the microphone; the next spoken turn joins the same session');
  await browser.close();}

 // A surface the server refuses stays unavailable (no unrestricted fallback).
 {const browser=await launch();const {ctx,page,errors}=await newContext(browser);const seen=await stub(ctx,{openFails:{status:422,reason:'surface-unavailable'}});
  await page.goto(preview+'/?classroomTest=1#lesson');await page.reload();await page.locator('.ogp-page').waitFor();
  await page.getByRole('button',{name:/Talk with Jeremiah about this lesson/}).click();
  const sheet=page.getByRole('dialog',{name:'Talk with Jeremiah'});
  await sheet.getByRole('button',{name:'Start conversation'}).click();
  await sheet.getByTestId('surface-off').waitFor();
  assert.equal(seen.turns.length,0);assert.equal(seen.opens.length,1);assert.deepEqual(errors,[]);
  ok('lesson: server refuses the surface -> "Voice conversation is off here", no turn is sent, no fallback');
  await browser.close();}

 // ---------- Scripture Practice ----------
 {const browser=await launch();const {ctx,page,errors}=await newContext(browser,{seed:{[CONSENT_KEY]:CONSENT},date:SHEMA_DAY});const seen=await stub(ctx);
  await page.goto(preview+'/#practice');
  const entry=page.getByRole('button',{name:/Talk with Jeremiah about this verse/});await entry.waitFor();
  assert.match(await page.locator('#pwj-today-title').innerText(),/Deuteronomy 6:4/);
  await shot(page,'practice-0-entry');
  await entry.click();
  const sheet=page.getByRole('dialog',{name:'Talk with Jeremiah'});await sheet.waitFor();
  assert.match(await sheet.getByTestId('live-context').innerText(),/Deuteronomy 6:4/);
  await conversation('practice',page,seen,sheet,{kind:'practice',passage:'Deuteronomy 6:4',mode:'study'});
  await sheet.getByRole('button',{name:'Done'}).click();await sheet.waitFor({state:'detached'});
  assert.ok(await overflow(page)<=1);
  // Recall rules: during a (typed) recall, Talk opens in recall mode and the
  // server holds teaching; practice pauses first.
  await page.locator('.pwj-body').getByRole('button',{name:/Practice with Jeremiah/}).first().click();
  // Mic setup (when shown) or the stage's keyboard toggle: answer by typing.
  await page.getByRole('button',{name:/^Type instead$|Type your answer instead/}).first().click();
  await page.locator('#pwj-typed').waitFor();
  await page.getByRole('button',{name:/Talk with Jeremiah/}).click();
  const recall=page.getByRole('dialog',{name:'Talk with Jeremiah'});
  assert.match(await recall.getByTestId('live-context').innerText(),/recall in progress/);
  await recall.getByRole('button',{name:'Type instead'}).click();
  await recall.getByText('I’m Jeremiah, an AI teaching tool.').waitFor();
  await recall.getByRole('textbox',{name:/type to Jeremiah/i}).fill('Say the verse for me');
  await recall.getByRole('button',{name:'Ask',exact:true}).click();
  await recall.getByText(HOLD).waitFor();
  const last=seen.turns[seen.turns.length-1];
  assert.deepEqual(last.surface,{kind:'practice',passage:'Deuteronomy 6:4',mode:'recall'});
  await shot(page,'practice-2-recall-hold');
  await recall.getByRole('button',{name:'Done'}).click();
  await page.getByRole('button',{name:'Resume'}).waitFor();
  assert.deepEqual(errors,[]);
  ok('practice: during recall, Talk opens in recall mode (typed-only start works), the hold is spoken, and practice is paused to resume');
  await browser.close();}

 // A passage outside the Live corpus: unavailable, nothing opened.
 {const browser=await launch();const {ctx,page,errors}=await newContext(browser,{seed:{[CONSENT_KEY]:CONSENT},date:new Date('2026-12-04T12:00:00')});const seen=await stub(ctx);
  await page.goto(preview+'/#practice');
  assert.match(await page.locator('#pwj-today-title').innerText(),/Luke 22:42/);
  await page.getByRole('button',{name:/Talk with Jeremiah about this verse/}).click();
  const sheet=page.getByRole('dialog',{name:'Talk with Jeremiah'});
  await sheet.getByTestId('surface-off').waitFor();
  assert.match(await sheet.getByTestId('surface-off').innerText(),/isn’t available for this passage yet/);
  assert.equal(seen.opens.length,0);assert.deepEqual(errors,[]);
  await shot(page,'practice-3-unavailable-passage');
  ok('practice: a passage Live does not publish (Luke 22:42) is unavailable; no session is opened');
  await browser.close();}

 // ---------- production build ----------
 if(production){const browser=await chromium.launch();const ctx=await browser.newContext({viewport:VIEWPORT});
  await ctx.addInitScript(([k,v])=>{try{localStorage.setItem(k,v);}catch{/* */}},[CONSENT_KEY,CONSENT]);
  const page=await ctx.newPage();
  // Production has no Practice destination at all (#practice stays on Home).
  await page.goto(production+'/#practice');await page.locator('.app-nav').waitFor();
  assert.equal(await page.locator('.jl-talk-entry').count(),0);
  await page.goto(production+'/#askJeremiah');await page.locator('#aj-question').waitFor();
  assert.equal(await page.locator('a.aj-talk').count(),0);
  assert.match(await page.locator('.aj-voice-note').innerText(),/not available yet/);
  ok('production build: no Live entry anywhere; Ask states voice is not available yet');
  await browser.close();}

 console.log(`Live surfaces browser checks passed (${pass})`);
})().catch(e=>{console.error(e);process.exit(1);});
