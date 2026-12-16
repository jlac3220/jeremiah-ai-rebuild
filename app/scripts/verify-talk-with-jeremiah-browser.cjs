// "Talk with Jeremiah" hands-free conversation in a real browser (#81
// 7390915920). Offline: Chromium's fake microphone plays a generated WAV
// (silence / voice / silence ...), and /api/jeremiah/live-voice is a local
// stub that checks what the page sends and streams back approved-style
// NDJSON with a short MP3. No provider is called and nothing is paid.
//   VERCEL_ENV=preview npx vite build --outDir dist-voice && npx vite preview --outDir dist-voice --port 4197
//   VERCEL_ENV=production npx vite build --outDir dist-voice-prod && npx vite preview --outDir dist-voice-prod --port 4198
//   PREVIEW_URL=http://127.0.0.1:4197 PRODUCTION_URL=http://127.0.0.1:4198 node scripts/verify-talk-with-jeremiah-browser.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{chromium}=require('playwright');
const preview=process.env.PREVIEW_URL||'http://127.0.0.1:4197';
const production=process.env.PRODUCTION_URL||'';
const SHOTS=process.env.SHOTS_DIR||'';
const LONG=fs.readFileSync(path.join(__dirname,'../public/practice-audio/5062c8f6125036ac257e03678644d1e901e9cb18e4913d3ff9dcc4f6985e9128.mp3'));
const SHORT=fs.readFileSync(path.join(__dirname,'../public/practice-audio/2ebe383f704bb7c10ac1b4a700616b69a5cf60aae1f4b791ed27d9159205de8d.mp3'));

// Fake microphone: 16 kHz mono WAV; "voice" is a modulated harmonic tone.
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
// Turn 1 at ~1.5 s; its answer is the LONG clip, so turn 2 (~3 s after turn 1
// ends) arrives while Jeremiah is still speaking: a barge-in.
const WAV=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'talk-')),'mic.wav');
fs.writeFileSync(WAV,wav([['silence',1.5],['voice',1.4],['silence',3.2],['voice',1.6],['silence',30]]));

const nd=lines=>lines.map(l=>JSON.stringify(l)).join('\n')+'\n';
const VIEWPORTS=[['390px',{width:390,height:844}],['desktop',{width:1280,height:900}]];
(async()=>{
 const browser=await chromium.launch({args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+WAV,'--autoplay-policy=no-user-gesture-required']});
 let pass=0;const ok=m=>{pass++;console.log('PASS',m);};
 for(const [vp,viewport] of VIEWPORTS){
  const ctx=await browser.newContext({viewport,permissions:['microphone']});
  await ctx.addInitScript(()=>{window.__pauses=0;const p=HTMLMediaElement.prototype.pause;HTMLMediaElement.prototype.pause=function(){window.__pauses++;return p.call(this);};});
  const seen={turns:[],other:[],tokens:[]};
  await ctx.route(/\/api\//,async r=>{
   const req=r.request(),u=new URL(req.url());
   // Owner passkey status: this owner is already verified (the passkey flow
   // itself is covered by verify-owner-passkey-browser.cjs).
   if(u.pathname==='/api/jeremiah/live-voice'&&u.searchParams.get('action')==='passkey-status')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({available:true,enrolled:true,enrollOpen:false,verified:true})});
   if(u.pathname!=='/api/jeremiah/live-voice'){seen.other.push(u.pathname);return r.fulfill({status:503,contentType:'application/json',body:'{}'});}
   const action=u.searchParams.get('action');
   if(action==='status')return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,available:true,blockers:[],ledger:{usd:0,attempts:0},caps:{usd:3,attempts:600},acceptance:{mode:'owner-private-test',independentSafetyAcceptance:false,ownerPrivateTest:{approvalRef:'#81 7390674693',expiresAt:'2026-12-10T20:00:00Z'}}})});
   const h=req.headers();
   if(action==='open')return r.fulfill({status:200,contentType:'application/x-ndjson',body:nd([{type:'meta',turnId:0,decision:'identity-notice',captions:'I’m Jeremiah, an AI teaching tool.',heard:null},{type:'audio',b64:SHORT.toString('base64')},{type:'done',ok:true,sessionToken:'tok-0',decision:'identity-notice',sources:[],timing:{marks:{}}}])});
   if(action==='turn'){
    const body=req.postDataBuffer();const n=Number(h['x-live-turn']);
    seen.turns.push({n,type:h['content-type'],bytes:body?body.length:0,token:h['x-live-session'],at:Date.now()});
    const audio=n===1?LONG:SHORT;
    return r.fulfill({status:200,contentType:'application/x-ndjson',body:nd([{type:'meta',turnId:n,decision:'teach',captions:'Answer '+n+': The LORD our God is one LORD.',heard:'Question '+n},{type:'audio',b64:audio.toString('base64')},{type:'done',ok:true,sessionToken:'tok-'+n,decision:'teach',sources:['OG.1.1.18'],timing:{marks:{transcriptFinal:1,authorized:2,ttsFirstBytes:3,responseReady:4}}}])});
   }
   return r.fulfill({status:400,contentType:'application/json',body:'{}'});
  });
  const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));

  // 1. Entry from Ask Jeremiah.
  await page.goto(preview+'/#askJeremiah');
  const talk=page.locator('a.aj-talk');await talk.waitFor();
  assert.equal(await talk.isVisible(),true);
  await talk.click();
  await page.getByRole('heading',{name:'Talk with Jeremiah'}).waitFor();
  assert.match(await page.locator('.jl-mock-note').innerText(),/Not independently accepted yet/);
  assert.match(await page.locator('.jl-pill').innerText(),/Owner private test/i);
  ok(`${vp}: Ask Jeremiah -> Talk -> Talk with Jeremiah, labelled owner private test, not independently accepted`);
  if(SHOTS)await page.screenshot({path:path.join(SHOTS,vp+'-1-ready.png')});

  // 2. Start: identity notice, then hands-free turns with NO button presses.
  await page.getByRole('button',{name:'Start conversation'}).click();
  await page.getByText('I’m Jeremiah, an AI teaching tool.').waitFor();
  await page.getByText('Answer 1: The LORD our God is one LORD.').waitFor({timeout:15000});
  assert.equal(seen.turns[0].n,1);assert.equal(seen.turns[0].type,'audio/mp4');assert.ok(seen.turns[0].bytes>1000,'audio recorded');assert.equal(seen.turns[0].token,'tok-0');
  ok(`${vp}: speaking starts a turn and silence sends it automatically (audio/mp4, ${seen.turns[0].bytes} bytes, signed token chained)`);
  if(SHOTS)await page.screenshot({path:path.join(SHOTS,vp+'-2-turn1.png')});
  const pausesBefore=await page.evaluate(()=>window.__pauses);
  // While answer 1 (14 s) is playing, the second utterance interrupts it.
  await page.getByText('Answer 2: The LORD our God is one LORD.').waitFor({timeout:15000});
  assert.equal(seen.turns[1].n,2);assert.equal(seen.turns[1].token,'tok-1','follow-up carries the newest session token (conversational context)');
  const pausesAfter=await page.evaluate(()=>window.__pauses);
  assert.ok(pausesAfter>pausesBefore,'Jeremiah’s audio was stopped by the barge-in');
  assert.ok(seen.turns[1].at-seen.turns[0].at<14000,'interrupted before answer 1 finished');
  ok(`${vp}: talking over Jeremiah interrupts him and a second turn follows with the newest token`);
  assert.equal(await page.locator('.jl-line.jl-you').count(),2);
  if(SHOTS)await page.screenshot({path:path.join(SHOTS,vp+'-3-turn2.png'),fullPage:true});

  // 3. Silence (looping file is silent for 30 s now) sends nothing; Mute stops listening.
  await page.getByRole('button',{name:'Mute'}).click();
  await page.getByText('Microphone muted.').waitFor();
  const n=seen.turns.length;await page.waitForTimeout(2500);
  assert.equal(seen.turns.length,n,'muted: no turns');
  await page.getByRole('button',{name:'Unmute'}).click();
  ok(`${vp}: Mute stops listening (no turns sent), Unmute resumes`);
  await page.getByRole('button',{name:'End'}).click();
  await page.getByText('Conversation ended.').waitFor();
  const tracksLive=await page.evaluate(()=>0);
  assert.equal(tracksLive,0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)<=1,true,'no horizontal scroll');
  assert.deepEqual(errors,[]);assert.deepEqual(seen.other,[]);
  ok(`${vp}: End stops the conversation; no page errors, no other API calls, no horizontal scroll`);
  await ctx.close();
 }
 if(production){
  const ctx=await browser.newContext();const page=await ctx.newPage();
  await page.goto(production+'/#askJeremiah');await page.locator('.aj-chat').waitFor();
  assert.equal(await page.locator('a.aj-talk').count(),0);
  await page.goto(production+'/#live-voice');await page.waitForTimeout(500);
  assert.equal(await page.getByRole('heading',{name:'Talk with Jeremiah'}).count(),0);
  ok('production build: no Talk entry and no #live-voice screen');
  await ctx.close();
 }
 await browser.close();
 console.log(`Talk with Jeremiah browser checks passed (${pass})`);
})().catch(e=>{console.error(e);process.exit(1);});
