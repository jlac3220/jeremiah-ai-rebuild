// Jeremiah Live mock owner screen: real screenshots of each truthful state at
// 390px and desktop, plus a browser check that the screen makes no microphone,
// WebRTC or network request (issue #91, assignment #81 7381987874).
// Run against a preview-style build:
//   VITE_LIVE_MOCK_PREVIEW=true npx vite build --outDir dist-live && npx vite preview --outDir dist-live --port 4193
//   SHOTS=<dir> node scripts/capture-live-mock.cjs
const {chromium}=require('playwright');
const base=process.env.JEREMIAH_REVIEW_URL||'http://127.0.0.1:4193';
const out=process.env.SHOTS||'docs/screenshots/jeremiah-live-mock';
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 const sizes=[['390',{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true}],['desktop',{viewport:{width:1366,height:900},deviceScaleFactor:1}]];
 const problems=[];
 for(const [label,opts] of sizes){
  const ctx=await browser.newContext({...opts,reducedMotion:'reduce'});
  // Trip-wires: any microphone, peer connection or API request is a failure.
  await ctx.addInitScript(()=>{
   window.__liveViolations=[];
   const trip=name=>function(){window.__liveViolations.push(name);throw new Error(name+' blocked in mock');};
   if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=trip('getUserMedia');
   window.RTCPeerConnection=trip('RTCPeerConnection');
  });
  const requests=[];
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.startsWith('/api/')||!/^(127\.0\.0\.1|localhost)$/.test(u.hostname))requests.push(u.href);return /^(127\.0\.0\.1|localhost)$/.test(u.hostname)?r.continue():r.abort();});
  const page=await ctx.newPage();page.on('pageerror',e=>problems.push(label+' pageerror: '+e.message));
  const shot=async name=>{
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
   if(overflow)problems.push(`${label} ${name}: horizontal overflow`);
   await page.screenshot({path:`${out}/${label}-${name}.png`,fullPage:true});
  };
  const status=()=>page.locator('.jl-status');
  const waitPhase=async p=>page.locator(`.jl-stage.jl-phase-${p}`).waitFor({timeout:15000});
  await page.goto(base+'/#live-mock');await page.locator('.jl').waitFor();
  await shot('01-consent');
  await page.getByLabel(/I understand/).check();
  await page.getByRole('button',{name:'Start conversation'}).click();
  await waitPhase('connecting');await shot('02-connecting');
  await waitPhase('jeremiah-speaking');await page.waitForFunction(()=>(document.querySelector('.jl-jeremiah .jl-text')?.textContent||'').split(' ').length>=9);
  await shot('03-jeremiah-speaking');
  await page.getByRole('button',{name:'Speak over Jeremiah'}).click();
  await waitPhase('overlap');await shot('04-interrupted-overlap');
  await waitPhase('thinking');await shot('05-thinking');
  await waitPhase('listening');
  await page.getByRole('button',{name:'Ask about the Shema'}).click();
  await page.locator('.jl-source').waitFor();await waitPhase('listening');await shot('06-kjv-answer-captions');
  await page.getByRole('button',{name:'Stay quiet (standby)'}).click();await waitPhase('standby');await shot('07-standby');
  await page.getByRole('button',{name:'Mute'}).click();await page.locator('.jl-chip-muted').waitFor();await shot('08-muted');
  await page.getByRole('button',{name:'Unmute'}).click();
  await page.getByRole('button',{name:'Drop the connection'}).click();await waitPhase('ended');
  if(!/Nothing is still listening/.test(await status().textContent()))problems.push(label+': connection-lost text');
  await shot('09-connection-lost');
  await page.getByRole('button',{name:'Start again'}).click();await waitPhase('connecting');
  await page.getByRole('button',{name:'Cancel'}).click();await waitPhase('ended');
  if(!/Cancelled before connecting/.test(await status().textContent()))problems.push(label+': cancel text');
  await page.waitForTimeout(2500);
  if(await page.locator('.jl-stage.jl-phase-ended').count()!==1||await page.locator('.jl-jeremiah').count())problems.push(label+': activity after cancel');
  await shot('10-cancelled');
  await page.getByLabel('Captions').uncheck();
  const violations=await page.evaluate(()=>window.__liveViolations);
  if(violations.length)problems.push(label+' violations: '+violations.join(','));
  if(requests.length)problems.push(label+' requests: '+requests.join(','));
  await ctx.close();
 }
 await browser.close();
 if(problems.length){console.error(problems.join('\n'));process.exit(1);}
 console.log('Jeremiah Live mock capture: 20 screenshots, no overflow, no microphone/WebRTC/API/external requests, no page errors');
})().catch(e=>{console.error(e);process.exit(1);});
