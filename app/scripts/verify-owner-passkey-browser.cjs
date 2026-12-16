// Owner passkey in a real browser (#81 7391842487, owner-approved bootstrap 7392317926): Chromium's virtual
// authenticator (user verification on) against the REAL server code in
// server/ownerPasskey.mjs, on a simulated https *.vercel.app preview host.
// Offline: pages come from the local preview build, no network, no Redis
// (in-memory store), no provider.
//   VERCEL_ENV=preview npx vite build --outDir dist-voice
//   DIST=dist-voice node scripts/verify-owner-passkey-browser.cjs
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const DIST=path.resolve(__dirname,'..',process.env.DIST||'dist-voice');
const HOST='jeremiah-ai-rebuild-git-claude-owner-test.vercel.app',ORIGIN='https://'+HOST,BRANCH='claude/modest-knuth-e0frkw';
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.mp3':'audio/mpeg','.woff2':'font/woff2','.webp':'image/webp'};

(async()=>{
 const pk=await import('../server/ownerPasskey.mjs');
 const {VOICE_PREVIEW_OPT_IN}=await import('../prototypes/jeremiah-live/voice/voicePreviewGate.mjs');
 const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:BRANCH,VERCEL_BRANCH_URL:HOST,JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:BRANCH,
  JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'60',JEREMIAH_OWNER_PASSKEY_ENROLL_UNTIL:new Date(Date.now()+3600_000).toISOString()};
 const store=pk.memoryPasskeyStore();
 const seen={voiceStatus:[]};
 async function serverCall(handler,req){
  const h=req.headers();const out={status:200,headers:{}};let body='';
  const res={setHeader:(k,v)=>{out.headers[k.toLowerCase()]=v;},getHeader:k=>out.headers[k.toLowerCase()],set statusCode(s){out.status=s;},get statusCode(){return out.status;},end(b){body=b||'';}};
  const post=req.postData();
  await handler({method:req.method(),url:new URL(req.url()).pathname+new URL(req.url()).search,headers:{...h,host:HOST},body:post?JSON.parse(post):undefined},res);
  const headers={'content-type':out.headers['content-type']||'application/json'};if(out.headers['set-cookie'])headers['set-cookie']=out.headers['set-cookie'];
  return {status:out.status,headers,body};
 }
 const browser=await chromium.launch();
 let pass=0;const ok=m=>{pass++;console.log('PASS',m);};
 const ctx=await browser.newContext({viewport:{width:390,height:844}});
 await ctx.route(ORIGIN+'/**',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.pathname==='/api/jeremiah/live-voice'&&(u.searchParams.get('action')||'').startsWith('passkey-'))return r.fulfill(await serverCall((q,s)=>pk.handleOwnerPasskey(q,s,{env,store}),req));
  if(u.pathname==='/api/jeremiah/live-voice'){
   // Stand-in for the voice route's owner gate: the real session verifier.
   const v=await pk.verifyOwnerPasskeySession({headers:{host:HOST,cookie:req.headers().cookie||''}},{env,store});
   seen.voiceStatus.push(v.owner);
   return r.fulfill(v.owner?{status:200,contentType:'application/json',body:JSON.stringify({ok:true,available:true,blockers:[],ledger:{usd:0,attempts:0},caps:{usd:3,attempts:60},acceptance:{mode:'owner-private-test',independentSafetyAcceptance:false,ownerPrivateTest:{approvalRef:'#81 7390674693',expiresAt:'2026-12-10T20:00:00Z'}}})}
    :{status:503,contentType:'application/json',body:JSON.stringify({error:'The pilot is closed while services are verified.',reason:'signing_missing'})});
  }
  if(u.pathname.startsWith('/api/'))return r.fulfill({status:503,contentType:'application/json',body:'{}'});
  let f=path.join(DIST,decodeURIComponent(u.pathname));if(!f.startsWith(DIST)||!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(DIST,'index.html');
  return r.fulfill({status:200,contentType:TYPES[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
 });
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const cdp=await ctx.newCDPSession(page);
 await cdp.send('WebAuthn.enable');
 await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});

 await page.goto(ORIGIN+'/#live-voice');
 await page.getByRole('heading',{name:'Owner check needed'}).waitFor();
 const setup=page.getByRole('button',{name:'Set up owner passkey on this device'});
 await setup.waitFor();await page.screenshot({path:path.resolve(__dirname,'../docs/screenshots/owner-passkey-setup-390.png')});assert.equal(await page.getByLabel(/password/i).count(),0,'no password field');
 ok('locked preview offers one-time owner passkey setup; no password field');
 await setup.click();
 const fpEl=page.getByTestId('owner-fingerprint');await fpEl.waitFor();
 const fp=(await fpEl.textContent()).trim();assert.match(fp,/^[0-9a-f]{4}(-[0-9a-f]{4}){7}$/);
 assert.equal((await ctx.cookies(ORIGIN+'/api/jeremiah/live-voice')).some(x=>x.name==='jeremiah_owner_pk'),false,'staging grants no cookie');
 assert.equal(await page.getByRole('button',{name:'Start conversation'}).count(),0,'staging does not unlock Talk');
 await page.screenshot({path:path.resolve(__dirname,'../docs/screenshots/owner-passkey-pending-390.png')});
 ok('passkey staged with user verification: fingerprint shown, no cookie, Talk stays locked');

 // A different (attacker) fingerprint approved: the owner's staged key is not promoted.
 env.JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT='0000-0000-0000-0000-0000-0000-0000-0000';
 await page.reload();const verify0=page.getByRole('button',{name:'Verify it’s you (passkey)'});await verify0.waitFor();await verify0.click();
 await page.getByRole('alert').waitFor();assert.match(await page.getByRole('alert').textContent(),/not-enrolled/);
 ok('a non-matching approved fingerprint activates nothing (not-enrolled)');

 // Owner approves THIS device's fingerprint (Vercel variable + redeploy, simulated).
 env.JEREMIAH_OWNER_PASSKEY_APPROVED_FINGERPRINT=fp;
 await page.reload();
 const verify1=page.getByRole('button',{name:'Verify it’s you (passkey)'});await verify1.waitFor();await verify1.click();
 await page.getByRole('button',{name:'Start conversation'}).waitFor();
 const cookies=await ctx.cookies(ORIGIN+'/api/jeremiah/live-voice');
 const c=cookies.find(x=>x.name==='jeremiah_owner_pk');
 assert.ok(c&&c.httpOnly&&c.secure&&c.sameSite==='Strict'&&c.path==='/api/jeremiah');
 assert.equal(await page.evaluate(()=>document.cookie.includes('jeremiah_owner_pk')),false,'page script cannot read the owner cookie');
 ok('owner-approved fingerprint activates once; HttpOnly Secure SameSite=Strict owner cookie; Talk unlocks');

 await ctx.clearCookies();await page.reload();
 const verify=page.getByRole('button',{name:'Verify it’s you (passkey)'});
 await verify.waitFor();
 assert.equal(await page.getByRole('button',{name:'Set up owner passkey on this device'}).count(),0,'enrollment is closed after activation');
 await verify.click();
 await page.getByRole('button',{name:'Start conversation'}).waitFor();
 ok('new session: setup is closed; passkey verification alone unlocks Talk');

 // Any further enrollment is refused by the server.
 const reg=await serverCall((q,s)=>pk.handleOwnerPasskey(q,s,{env,store}),{headers:()=>({origin:ORIGIN}),method:()=>'POST',url:()=>ORIGIN+'/api/jeremiah/live-voice?action=passkey-register-options',postData:()=>null});
 assert.equal(reg.status,403);assert.equal(JSON.parse(reg.body).reason,'enroll-closed');
 ok('a second enrollment attempt is refused (enroll-closed)');
 assert.deepEqual(errors,[]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)<=1,true);
 ok('no page errors, no horizontal scroll at 390px');
 await page.screenshot({path:path.resolve(__dirname,'../docs/screenshots/owner-passkey-verified-390.png')});
 await browser.close();
 console.log(`Owner passkey browser checks passed (${pass})`);
})().catch(e=>{console.error(e);process.exit(1);});
