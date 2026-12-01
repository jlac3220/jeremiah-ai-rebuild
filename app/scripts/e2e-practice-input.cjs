// Browser check for the in-session typing toggle (Playwright, phone viewport).
// Not part of npm test: start a dev server first, then run this file:
//   VITE_PRACTICE_WITH_JEREMIAH=true npx vite --port 5174 --strictPort &   node scripts/e2e-practice-input.cjs
// Speech recognition, the Bible route and transcription are mocked: no network, no paid calls.
const {chromium,devices}=require('playwright');
const assert=require('assert');
const BASE='http://localhost:5174/';
const results=[];
const ok=(n)=>{results.push(n);console.log('ok -',n);};
async function page(b,q){
 const ctx=await b.newContext({...devices['iPhone 13'],permissions:['microphone']});
 const p=await ctx.newPage();
 await p.addInitScript(()=>{
  localStorage.setItem('jeremiah.practice.consent.v1',JSON.stringify({role:'adult'}));
  localStorage.setItem('jeremiah.practice.upload-consent.v1',JSON.stringify({adult:true}));
  window.__rec={starts:0,aborts:0,live:null,next:null};
  class R{start(){const r=this;window.__rec.starts++;window.__rec.live=r;setTimeout(()=>{r.onstart?.();r.onaudiostart?.();r.onsoundstart?.();
    const iv=setInterval(()=>{if(window.__rec.live!==r){clearInterval(iv);return;}const t=window.__rec.next;if(t){window.__rec.next=null;clearInterval(iv);const res=[Object.assign([{transcript:t,confidence:.95}],{isFinal:true})];r.onresult?.({results:res});}},50);},30);}
   stop(){setTimeout(()=>{if(window.__rec.live===this)window.__rec.live=null;this.onend?.();},10);}
   abort(){window.__rec.aborts++;if(window.__rec.live===this)window.__rec.live=null;setTimeout(()=>this.onend?.(),5);}}
  R.available=async()=>'available';
  window.webkitSpeechRecognition=R;window.SpeechRecognition=R;
  // persistent path: count live mic tracks
  window.__mic={opens:0,tracks:[]};
  const gum=navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
  if(gum)navigator.mediaDevices.getUserMedia=async c=>{window.__mic.opens++;const s=await gum(c);window.__mic.tracks.push(...s.getTracks());return s;};
  window.__liveTracks=()=>window.__mic.tracks.filter(t=>t.readyState==='live').length;
 });
 await p.route('**/api/bible/chapter**',r=>r.fulfill({json:{translation:'kjv',source:'mock',verses:[{verse:16,text:'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.'},{verse:17,text:'For God sent not his Son into the world to condemn the world; but that the world through him might be saved.'}]}}));
 let transcribe=0;
 await p.route('**/api/practice/transcribe',r=>{transcribe++;return r.fulfill({json:{text:'Hear O Israel'}});});
 p.transcribeCount=()=>transcribe;
 p.on('pageerror',e=>console.log('PAGEERROR',e.message));
 await p.goto(BASE+q+'#practice');
 await p.waitForSelector('.pwj-today');
 return p;
}
const mood=p=>p.locator('.pwj-mood').textContent();
async function untilListening(p){await p.waitForFunction(()=>/Your turn/.test(document.querySelector('.pwj-mood')?.textContent||''),null,{timeout:20000});}
async function muteNow(p){await p.getByRole('button',{name:'Mute'}).click();}
async function typeAnswer(p,text){const t=p.locator('#pwj-typed');await t.fill(text);await p.getByRole('button',{name:'Check'}).click();}
const verseText=async p=>p.evaluate(async()=>{const m=await import('/src/core/practice/og1Practice.js');return Object.fromEntries(m.OG1_PRACTICE_ITEMS.map(i=>[i.reference,i.kjvText]));});

(async()=>{
 const b=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 // ---------- Home: one entry per card ----------
 let p=await page(b,'?mic=off');
 const texts=await p.locator('button').allTextContents();
 assert.ok(!texts.some(t=>/typing/i.test(t)),'no typing buttons on home: '+texts.filter(t=>/typ/i.test(t)));
 ok('home has no "by typing" buttons');
 const V=await verseText(p);
 // ---------- Daily verse: voice -> type mid-turn -> two typed turns -> done ----------
 const ref=(await p.locator('#pwj-today-title').textContent()).trim();
 await p.getByRole('button',{name:'Practice with Jeremiah'}).first().click();
 await muteNow(p);await untilListening(p);
 assert.match(await mood(p),/say it/);
 await p.waitForFunction(()=>window.__rec.live);
 const starts=await p.evaluate(()=>window.__rec.starts);
 await p.getByRole('button',{name:'Type your answer instead'}).click();
 assert.equal(await p.evaluate(()=>!window.__rec.live&&window.__rec.aborts>=1),true,'recognizer aborted on switch');
 assert.equal(await p.evaluate(()=>document.activeElement?.id),'pwj-typed','typed field focused in the tap');
 assert.match(await mood(p),/type it/);
 assert.equal((await p.locator('.pwj-ref').textContent()).trim(),ref,'same passage');
 ok('daily: switching to typing mid-turn aborts the listen, focuses the field, keeps the passage');
 await typeAnswer(p,'and the wrong words');
 await untilListening(p);
 assert.equal(await p.locator('#pwj-typed').count(),1,'still typing on the next turn');
 assert.equal(await p.evaluate(()=>window.__rec.starts),starts,'no recognizer started while typing');
 await typeAnswer(p,V[ref]);
 await p.waitForSelector('.pwj-result',{timeout:20000});
 assert.match(await p.locator('.pwj-result').textContent(),/Word for word/);
 const after=await p.locator('button').allTextContents();
 assert.ok(!after.some(t=>/typing/i.test(t)),'completion screen has no typing buttons');
 ok('daily: two typed turns graded (hint, then exact), round complete, no typing buttons on completion');
 // ---------- Lesson: type -> back to voice -> voice answer ----------
 await p.getByRole('button',{name:'Review lesson verses'}).click();
 await muteNow(p);await untilListening(p);
 const lref=(await p.locator('.pwj-ref').textContent()).replace(' lesson excerpt','').trim();
 await p.getByRole('button',{name:'Type your answer instead'}).click();
 await p.locator('#pwj-typed').fill('draft');
 const s0=await p.evaluate(()=>window.__rec.starts);
 await p.getByRole('button',{name:'Answer by voice'}).click();
 assert.equal(await p.evaluate(()=>window.__rec.starts),s0+1,'voice listens in the same tap');
 assert.equal(await p.locator('#pwj-typed').count(),0);
 await p.evaluate(t=>{window.__rec.next=t;},V[lref]||'x');
 await p.waitForFunction(()=>/Verse 2 of/.test(document.querySelector('.pwj-progress')?.textContent||'')||document.querySelector('.pwj-result'),null,{timeout:20000});
 ok('lesson: typing then back to voice; recognizer starts in the tap; spoken answer advances');
 // pause/resume while typing
 await untilListening(p);
 await p.getByRole('button',{name:'Type your answer instead'}).click();
 await p.getByRole('button',{name:'Pause'}).click();
 assert.equal(await p.locator('#pwj-typed').count(),0);
 await p.getByRole('button',{name:'Resume'}).click();
 await untilListening(p);
 assert.equal(await p.locator('#pwj-typed').count(),1,'resume returns to typing');
 assert.equal(await p.evaluate(()=>!window.__rec.live),true,'no mic after resume while typing');
 await p.getByRole('button',{name:'Stop'}).click();
 await p.waitForSelector('.pwj-today');
 ok('pause/resume while typing stays in typing with no mic; stop returns home');
 // ---------- Topic (OG.1 verified passage) ----------
 await p.getByRole('button',{name:/OG\.1/}).click();
 await p.getByRole('button',{name:'Deuteronomy 6:4'}).click();
 await p.locator('.pwj-preview').getByRole('button',{name:'Practice with Jeremiah'}).click();
 await muteNow(p);await untilListening(p);
 await p.getByRole('button',{name:'Type your answer instead'}).click();
 await typeAnswer(p,V['Deuteronomy 6:4']);
 await p.waitForSelector('.pwj-result',{timeout:20000});
 ok('topic: OG.1 Deuteronomy 6:4 typed answer graded exact');
 // ---------- Custom passage ----------
 await p.getByRole('button',{name:'Choose your own Scripture'}).click();
 await p.getByRole('button',{name:'New Testament'}).click();
 await p.getByRole('button',{name:'John',exact:true}).click();
 await p.getByRole('button',{name:'Chapter 3',exact:true}).click();
 await p.getByRole('button',{name:'Verse 16',exact:true}).click();
 const pk=await p.locator('.pwj-picker button').allTextContents();
 assert.ok(!pk.some(t=>/typing/i.test(t)),'picker has one start button');
 await p.getByRole('button',{name:'Practice with Jeremiah'}).click();
 await muteNow(p);await untilListening(p);
 await p.getByRole('button',{name:'Type your answer instead'}).click();
 await typeAnswer(p,'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.');
 await p.waitForSelector('.pwj-result',{timeout:20000});
 assert.match(await p.locator('.pwj-result').textContent(),/John 3:16/);
 ok('custom: John 3:16 from the picker, typed and graded');
 await p.screenshot({path:require('os').tmpdir()+'/pwj-home-after.png'});
 await p.context().close();

 // ---------- Persistent mic: typing releases the mic, voice re-opens it ----------
 p=await page(b,'?mic=persistent');
 await p.getByRole('button',{name:'Practice with Jeremiah'}).first().click();
 await muteNow(p);await untilListening(p);
 await p.waitForFunction(()=>window.__liveTracks()>0,null,{timeout:10000});
 const opens=await p.evaluate(()=>window.__mic.opens);
 await p.getByRole('button',{name:'Type your answer instead'}).click();
 await p.waitForFunction(()=>window.__liveTracks()===0,null,{timeout:5000});
 const tc=p.transcribeCount();
 await p.screenshot({path:require('os').tmpdir()+'/pwj-session-typing.png'});
 await typeAnswer(p,'wrong words here');
 await untilListening(p);
 assert.equal(await p.evaluate(()=>window.__liveTracks()),0,'mic stays off on the next turn');
 assert.equal(await p.evaluate(()=>window.__mic.opens),opens,'mic not reopened while typing');
 assert.equal(p.transcribeCount(),tc,'nothing sent for transcription while typing');
 ok('persistent: typing turns the microphone off and keeps it off across turns; nothing uploaded');
 await p.getByRole('button',{name:'Answer by voice'}).click();
 await p.waitForFunction(()=>window.__liveTracks()>0,null,{timeout:10000});
 assert.equal(await p.evaluate(()=>window.__mic.opens),opens+1);
 await p.screenshot({path:require('os').tmpdir()+'/pwj-session-voice.png'});
 ok('persistent: "Answer by voice" re-opens the microphone in the tap');
 await p.context().close();
 await b.close();
 console.log(`\n${results.length} browser checks passed`);
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
