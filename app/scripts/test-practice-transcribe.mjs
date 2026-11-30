// Persistent-mic + transcription prototype: offline tests. No network, no mic,
// no paid calls: fetch, Redis and OpenAI are all fakes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EventEmitter} from 'node:events';
import {CAPTURE_DEFAULTS,FRAME_MS,createEndpointer} from '../src/core/practice/voiceEndpointer.js';
import {DEFAULTS as SPIKE} from '../public/mic-spike/spikeCore.js';
import {AUDIO_CONSTRAINTS,createWebVoiceCapture,createServerTranscriber,createCaptureListener,persistentMicWanted} from '../src/features/practice/persistentVoice.js';
import {createTranscribeHandler,TRANSCRIBE_VOCABULARY,TRANSCRIBE_LIMITS,transcriptionReservation} from '../server/practiceTranscribeHandler.mjs';
import {OG1_PRACTICE_LINES,OG1_PRACTICE_ITEMS} from '../src/core/practice/og1Practice.js';
import {createPracticeController} from '../src/core/practice/practiceController.js';

let passed=0;
const test=async(name,fn)=>{await fn();passed++;console.log('ok -',name);};
const QUIET=-70,SPEECH=-30;

await test('capture values are pinned to the spike that passed on iPhone (88ff462)',()=>{
 for(const k of Object.keys(CAPTURE_DEFAULTS))assert.equal(CAPTURE_DEFAULTS[k],SPIKE[k],k);
 assert.deepEqual({...AUDIO_CONSTRAINTS},{echoCancellation:true,noiseSuppression:true,autoGainControl:true});
 assert.equal(CAPTURE_DEFAULTS.maxMs,TRANSCRIBE_LIMITS.maxMs,'client and server share the 30 s cap');
});
await test('endpointer: short pauses never cut an answer; 2 s after speech ends it',()=>{
 const ep=createEndpointer();let r=null;
 const feed=(db,ms)=>{for(let t=0;t<ms&&!r;t+=FRAME_MS)r=ep.push(db);return r;};
 feed(QUIET,3000);feed(SPEECH,1500);feed(QUIET,1900);feed(SPEECH,1000);
 assert.equal(r,null);feed(QUIET,2000);assert.equal(r,'hang');
});

// ---- fake browser audio for the web VoiceCapture ----
function fakeBrowser({levels=[],permission=true}={}){
 const opened={gum:0,ctx:0};let i=0;
 const track={readyState:'live',muted:false,stop(){this.readyState='ended';}};
 const stream={getAudioTracks:()=>[track],getTracks:()=>[track]};
 class Ctx{constructor(){opened.ctx++;this.state='running';}resume(){return Promise.resolve();}close(){this.state='closed';}
  createMediaStreamSource(){return {connect(){}};}
  createAnalyser(){return {fftSize:0,getFloatTimeDomainData(buf){const db=levels[Math.min(i++,levels.length-1)]??QUIET;buf.fill(Math.pow(10,db/20));}};}}
 class Rec{constructor(){this.state='inactive';this.mimeType='audio/mp4';}start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable({data:new Blob([new Uint8Array(4000)])});this.onstop();}}
 const timers=[];
 return {opened,track,
  deps:{mediaDevices:{getUserMedia:async c=>{opened.gum++;opened.constraints=c;if(!permission)throw Object.assign(new Error(),{name:'NotAllowedError'});return stream;}},
   AudioContextClass:Ctx,MediaRecorderClass:Rec,
   setIntervalFn:fn=>{const t={fn,on:true};timers.push(t);queueMicrotask(function loop(){if(t.on){fn();if(t.on)queueMicrotask(loop);}});return t;},
   clearIntervalFn:t=>{t.on=false;}}};
}
const frames=(db,ms)=>Array(Math.round(ms/FRAME_MS)).fill(db);

await test('capture: the mic opens ONCE for many turns (never per turn)',async()=>{
 const b=fakeBrowser({levels:[...frames(QUIET,500),...frames(SPEECH,1000),...frames(QUIET,2100),...frames(QUIET,500),...frames(SPEECH,800),...frames(QUIET,2100)]});
 const cap=createWebVoiceCapture(b.deps);
 assert.deepEqual(await cap.open(),{ok:true});
 const a=await cap.recordTurn();await cap.open();const c=await cap.recordTurn();
 assert.equal(b.opened.gum,1);assert.equal(b.opened.ctx,1);
 assert.equal(a.end,'hang');assert.equal(c.end,'hang');assert.ok(a.blob.size>0);assert.equal(a.mime,'audio/mp4');
 cap.close();assert.equal(b.track.readyState,'ended','Stop releases the mic');
 assert.deepEqual(await cap.recordTurn(),{error:'not-capturing'});
});
await test('capture: silence past the thinking window is no-speech (nothing sent); denial is not-allowed',async()=>{
 const b=fakeBrowser({levels:frames(QUIET,9000)});const cap=createWebVoiceCapture(b.deps);await cap.open();
 assert.deepEqual(await cap.recordTurn(),{noSpeech:true});
 const d=fakeBrowser({permission:false});assert.deepEqual(await createWebVoiceCapture(d.deps).open(),{error:'not-allowed'});
});
await test('capture: Done tap and cancel end the turn',async()=>{
 const b=fakeBrowser({levels:frames(SPEECH,20000)});
 const cap=createWebVoiceCapture({...b.deps,setIntervalFn:setInterval,clearIntervalFn:clearInterval});await cap.open();
 const p=cap.recordTurn();await new Promise(r=>setTimeout(r,700));cap.finishTurn();
 assert.equal((await p).end,'done-tap');
 const ac=new AbortController();const q=cap.recordTurn({signal:ac.signal});ac.abort();
 assert.deepEqual(await q,{noSpeech:true,cancelled:true});
});

await test('transcriber sends ONLY the audio and its length (no verse, reference or expected words)',async()=>{
 const calls=[];
 const t=createServerTranscriber({fetcher:async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify({text:'Hear O Israel'}),{status:200});}});
 const blob=new Blob([new Uint8Array(3000)],{type:'audio/mp4'});
 assert.deepEqual(await t.transcribe(blob,{ms:4200,mime:'audio/mp4'}),{text:'Hear O Israel'});
 assert.equal(calls[0].url,'/api/practice/transcribe');
 assert.deepEqual(Object.keys(calls[0].init.headers).sort(),['Content-Type','X-Recording-Ms']);
 assert.equal(calls[0].init.body,blob);
 const fail=createServerTranscriber({fetcher:async()=>new Response('{}',{status:503})});
 assert.deepEqual(await fail.transcribe(blob,{ms:1}),{error:'transcribe-unavailable'});
 const limit=createServerTranscriber({fetcher:async()=>new Response('{}',{status:429})});
 assert.deepEqual(await limit.transcribe(blob,{ms:1}),{error:'transcribe-limit'});
});
await test('listen(): raw transcript reaches the controller unchanged; errors are surfaced',async()=>{
 const capture={open:async()=>({ok:true}),recordTurn:async()=>({blob:new Blob([new Uint8Array(2000)]),mime:'audio/mp4',ms:3000})};
 const raw='Hear O Israel the LORD our God is two LORDs';
 const listen=createCaptureListener({capture,transcriber:{transcribe:async()=>({text:raw})}});
 assert.deepEqual(await listen(),{transcript:raw});
 const bad=createCaptureListener({capture,transcriber:{transcribe:async()=>({error:'transcribe-unavailable'})}});
 assert.deepEqual(await bad(),{error:'transcribe-unavailable'});
});
await test('doctrinal guardrail: a wrong recitation is graded wrong, not corrected toward KJV',async()=>{
 const shema=OG1_PRACTICE_ITEMS.find(i=>/Deuteronomy 6:4/.test(i.reference));assert.ok(shema);
 const capture={open:async()=>({ok:true}),recordTurn:async()=>({blob:new Blob([new Uint8Array(2000)]),mime:'audio/mp4',ms:3000})};
 const listen=createCaptureListener({capture,transcriber:{transcribe:async()=>({text:'Hear, O Israel: The LORD our God is two LORDs.'})}});
 const outcomes=[];let n=0;
 const c=createPracticeController({items:[shema],welcome:false,speak:async()=>'ended',listen:o=>(++n>1?Promise.resolve({noSpeech:true,cancelled:true}):listen(o)),onOutcome:(id,o)=>outcomes.push(o)});
 c.start();for(let k=0;k<50&&!c.state?.lastCheck;k++)await new Promise(r=>setTimeout(r,0));
 const check=c.state.lastCheck;assert.ok(check,'graded');assert.notEqual(check.status,'exact');
 c.stop();
});
await test('activation: off by default; ?mic=persistent or the iOS build flag turns it on',()=>{
 assert.equal(persistentMicWanted({search:'',buildFlag:undefined,ua:'iPhone'}),false);
 assert.equal(persistentMicWanted({search:'?mic=persistent',buildFlag:undefined,ua:'X'}),true);
 assert.equal(persistentMicWanted({search:'',buildFlag:'ios',ua:'Mozilla (iPhone)'}),true);
 assert.equal(persistentMicWanted({search:'',buildFlag:'ios',ua:'Windows'}),false);
 assert.equal(persistentMicWanted({search:'?mic=off',buildFlag:'ios',ua:'iPhone'}),false);
});

// ---- server endpoint (fakes only) ----
function req({method='POST',host='preview.vercel.app',type='audio/mp4',ms='4000',bytes=5000,headers={}}={}){
 const r=new EventEmitter();
 r.method=method;r.headers={host,'content-type':type,'x-recording-ms':ms,'content-length':String(bytes),...headers};
 setImmediate(()=>{r.emit('data',Buffer.alloc(bytes,1));r.emit('end');});return r;
}
function res(){const r={statusCode:0,headers:{},body:'',setHeader(k,v){this.headers[k]=v;},end(b){this.body=b||'';this.done=true;},writeHead(s){this.statusCode=s;}};return r;}
const PRICES=JSON.stringify({'whisper-1':{transcriptionUsdPerMinute:0.006}});
const ENV={PRACTICE_TRANSCRIBE_ENABLED:'true',OPENAI_API_KEY:'sk-test',PILOT_MODEL_PRICING_JSON:PRICES};
function rig(env=ENV,{capHit=0}={}){
 const seen={forms:[],reserves:[],evals:[]};
 const handler=createTranscribeHandler({env,
  evalFn:async(script,keys,args)=>{seen.evals.push({keys,args});return capHit;},
  reserve:async o=>{seen.reserves.push(o);},
  request:async(url,opts,meta)=>{await meta.reserve();seen.forms.push(opts.body);seen.url=url;return new Response(JSON.stringify({text:'  Hear,  O Israel  '}),{status:200});}});
 return {handler,seen};
}
const json=r=>JSON.parse(r.body);

await test('endpoint: off by default (kill switch) and never on the live pilot host',async()=>{
 const {handler,seen}=rig({});let r=res();await handler(req(),r);
 assert.equal(r.statusCode,503);assert.equal(json(r).fallback,'tap');
 const on=rig();r=res();await on.handler(req({host:'pilot.jeremiah.app'}),r);
 assert.equal(r.statusCode,404);assert.equal(on.seen.forms.length+seen.forms.length,0);
});
await test('endpoint: hard limits on type, length and size, before any paid call',async()=>{
 const {handler,seen}=rig();
 for(const [opts,status] of [[{type:'audio/wav'},415],[{ms:'30001'},413],[{ms:'abc'},413],[{bytes:1_000_001},413],[{bytes:10},400],[{method:'GET'},405]]){
  const r=res();await handler(req(opts),r);assert.equal(r.statusCode,status,JSON.stringify(opts));
 }
 assert.equal(seen.forms.length,0);assert.equal(seen.reserves.length,0);
});
await test('endpoint: no verified price means no call; caps are 300/day and 60/session',async()=>{
 const {handler,seen}=rig({...ENV,PILOT_MODEL_PRICING_JSON:'{}'});const r=res();await handler(req(),r);
 assert.equal(r.statusCode,503);assert.equal(seen.forms.length,0);
 const capped=rig(ENV,{capHit:1});const r2=res();await capped.handler(req(),r2);
 assert.equal(r2.statusCode,429);assert.equal(capped.seen.forms.length,0);
 assert.deepEqual([capped.seen.evals[0].args[0],capped.seen.evals[0].args[3]],[300,60]);
 const raised=rig({...ENV,PRACTICE_TRANSCRIBE_MAX_DAILY:'5000',PRACTICE_TRANSCRIBE_MAX_PER_SESSION:'999'});await raised.handler(req(),res());
 assert.deepEqual([raised.seen.evals[0].args[0],raised.seen.evals[0].args[3]],[300,60],'env cannot raise the caps');
 assert.equal(transcriptionReservation('whisper-1',ENV),3000,'30 s at $0.006/min = $0.003 reserved per call');
});
await test('endpoint: forwards only audio + fixed settings; returns raw text; logs no words or audio',async()=>{
 const {handler,seen}=rig();const logs=[];const orig=console.info;console.info=m=>logs.push(m);
 const r=res();try{await handler(req(),r);}finally{console.info=orig;}
 assert.equal(r.statusCode,200);assert.deepEqual(json(r),{text:'Hear, O Israel'});
 assert.equal(seen.url,'https://api.openai.com/v1/audio/transcriptions');
 const form=seen.forms[0];
 assert.deepEqual([...form.keys()].sort(),['file','language','model','prompt','response_format']);
 assert.equal(form.get('prompt'),TRANSCRIBE_VOCABULARY);assert.equal(form.get('model'),'whisper-1');
 assert.deepEqual(seen.reserves,[{costMicros:3000}]);
 assert.equal(logs.length,1);assert.deepEqual(Object.keys(JSON.parse(logs[0])).sort(),['bytes','event','model','ms','status']);
 assert.ok(!logs[0].includes('Hear'));
});
await test('the fixed vocabulary prompt contains no practice line, reference or doctrinal claim',()=>{
 const p=TRANSCRIBE_VOCABULARY.toLowerCase();
 for(const line of OG1_PRACTICE_LINES)assert.ok(!p.includes(String(line).toLowerCase().slice(0,24)),line);
 for(const w of ['lord','god','one','israel','jesus','father','son','spirit'])assert.ok(!new RegExp('\\b'+w+'\\b').test(p),w);
 assert.ok(!/\d/.test(p),'no references');
});
await test('no audio persistence: the handler never touches disk or Blob storage',()=>{
 const src=fs.readFileSync(new URL('../server/practiceTranscribeHandler.mjs',import.meta.url),'utf8');
 for(const bad of ['node:fs','writeFile','@vercel/blob','put('])assert.ok(!src.includes(bad),bad);
});

console.log(`\n${passed} transcription prototype tests passed (offline, no paid calls).`);
