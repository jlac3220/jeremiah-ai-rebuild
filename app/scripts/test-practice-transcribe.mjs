// Persistent-mic + transcription prototype: offline tests. No network, no mic,
// no paid calls: fetch, Redis and OpenAI are all fakes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EventEmitter} from 'node:events';
import {CAPTURE_DEFAULTS,FRAME_MS,createEndpointer} from '../src/core/practice/voiceEndpointer.js';
import {DEFAULTS as SPIKE} from '../public/mic-spike/spikeCore.js';
import {AUDIO_CONSTRAINTS,createWebVoiceCapture,createServerTranscriber,createCaptureListener,persistentMicWanted} from '../src/features/practice/persistentVoice.js';
import {createTranscribeHandler,previewNoLogin,TRANSCRIBE_VOCABULARY,TRANSCRIBE_LIMITS,TEST_LEDGER,transcriptionReservation,ownerOnly} from '../server/practiceTranscribeHandler.mjs';
import {mp4DurationMs} from '../server/audioDuration.mjs';
import {openAIRequest} from '../server/openaiService.mjs';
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
 assert.deepEqual(await fail.transcribe(blob,{ms:1}),{error:'transcribe-unavailable',status:503,reason:'-'});
 const limit=createServerTranscriber({fetcher:async()=>new Response('{}',{status:429})});
 assert.deepEqual(await limit.transcribe(blob,{ms:1}),{error:'transcribe-limit',status:429,reason:'-'});
 // The trace carries only the status and a fixed safe code; anything else becomes '-'.
 const why=createServerTranscriber({fetcher:async()=>new Response(JSON.stringify({reason:'not_owner'}),{status:403})});
 assert.deepEqual(await why.transcribe(blob,{ms:1}),{error:'transcribe-unavailable',status:403,reason:'not_owner'});
 const junk=createServerTranscriber({fetcher:async()=>new Response(JSON.stringify({reason:'sk-abc DEF key'}),{status:503})});
 assert.equal((await junk.transcribe(blob,{ms:1})).reason,'-');
});
await test('listen(): raw transcript reaches the controller unchanged; errors are surfaced',async()=>{
 const capture={open:async()=>({ok:true}),recordTurn:async()=>({blob:new Blob([new Uint8Array(2000)]),mime:'audio/mp4',ms:3000})};
 const raw='Hear O Israel the LORD our God is two LORDs';
 const listen=createCaptureListener({capture,transcriber:{transcribe:async()=>({text:raw})}});
 assert.deepEqual(await listen(),{transcript:raw});
 const bad=createCaptureListener({capture,transcriber:{transcribe:async()=>({error:'transcribe-unavailable'})}});
 assert.deepEqual(await bad(),{error:'transcribe-unavailable'});
 const lines=[];
 const traced=createCaptureListener({capture,transcriber:{transcribe:async()=>({error:'transcribe-unavailable',status:401,reason:'-'})},onDiag:l=>lines.push(l)});
 await traced();
 assert.ok(lines.includes('#1 done transcribe-unavailable status=401 reason=-'),lines.join('|'));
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
// Minimal MP4 writer for tests. fragmented=true mimics Safari MediaRecorder:
// mvhd/mdhd durations 0, real length only in moof/trun sample durations.
const box=(type,...parts)=>{const body=Buffer.concat(parts.map(p=>Buffer.isBuffer(p)?p:Buffer.from(p)));const h=Buffer.alloc(8);h.writeUInt32BE(8+body.length);h.write(type,4,'latin1');return Buffer.concat([h,body]);};
const u32=(...n)=>{const b=Buffer.alloc(4*n.length);n.forEach((v,i)=>b.writeUInt32BE(v>>>0,i*4));return b;};
function mp4(ms,{fragmented=true,scale=48000,pad=5000}={}){
 const total=Math.round(ms*scale/1000),n=Math.ceil(total/1024),dur=fragmented?0:total;
 const mvhd=box('mvhd',u32(0,0,0,1000,fragmented?0:Math.round(ms)),Buffer.alloc(80));
 const mdhd=box('mdhd',u32(0,0,0,scale,dur),Buffer.alloc(4));
 const moov=box('moov',mvhd,box('trak',box('mdia',mdhd)),...(fragmented?[box('mvex',box('trex',u32(0,1,1,0,0,0)))]:[]));
 const frags=[];
 if(fragmented){let left=total;while(left>0){const k=Math.min(n,50);const durs=[];for(let i=0;i<k&&left>0;i++){const d=Math.min(1024,left);durs.push(d);left-=d;}
  frags.push(box('moof',box('traf',box('tfhd',u32(0x020000,1)),box('trun',u32(0x000100,durs.length),u32(...durs)))));}}
 return Buffer.concat([box('ftyp','M4A ',u32(0)),moov,...frags,box('mdat',Buffer.alloc(pad,1))]);
}
function req({method='POST',host='preview.vercel.app',type='audio/mp4',ms='4000',audio=mp4(4000),bytes,headers={}}={}){
 const body=bytes===undefined?audio:Buffer.alloc(bytes,1);
 const r=new EventEmitter();
 r.method=method;r.headers={host,'content-type':type,'x-recording-ms':ms,'content-length':String(body.length),...headers};
 setImmediate(()=>{r.emit('data',body);r.emit('end');});return r;
}
function res(){const r={statusCode:0,headers:{},body:'',setHeader(k,v){this.headers[k]=v;},end(b){this.body=b||'';this.done=true;},writeHead(s){this.statusCode=s;}};return r;}
const PRICES=JSON.stringify({'whisper-1':{transcriptionUsdPerMinute:0.006}});
const ENV={PRACTICE_TRANSCRIBE_ENABLED:'true',OPENAI_API_KEY:'sk-test',PILOT_MODEL_PRICING_JSON:PRICES};
function rig(env=ENV,{capHit=0,owner=true,context=true,request}={}){
 const seen={forms:[],reserves:[],evals:[]};
 const handler=createTranscribeHandler({env,isOwner:()=>owner,hasBudgetContext:()=>context,sessionOf:()=>({id:'s1',scope:'verify'}),
  evalFn:async(script,keys,args)=>{seen.evals.push({keys,args});return typeof capHit==='function'?capHit(keys):capHit;},
  reserve:async o=>{seen.reserves.push(o);},
  request:request||(async(url,opts,meta)=>{await meta.reserve();seen.forms.push(opts.body);seen.url=url;return new Response(JSON.stringify({text:'  Hear,  O Israel  '}),{status:200});})});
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
 for(const [opts,status] of [[{type:'audio/wav'},415],[{type:'audio/webm'},415],[{ms:'30001'},413],[{ms:'abc'},413],[{bytes:1_000_001},413],[{bytes:10},400],[{method:'PUT'},405]]){
  const r=res();await handler(req(opts),r);assert.equal(r.statusCode,status,JSON.stringify(opts));
 }
 assert.equal(seen.forms.length,0);assert.equal(seen.reserves.length,0);
});
await test('owner only: participants, unauthenticated and non-enforced deployments are refused before any call',async()=>{
 for(const [owner,context,status] of [[false,true,403],[true,false,503]]){
  const {handler,seen}=rig(ENV,{owner,context});const r=res();await handler(req(),r);
  assert.equal(r.statusCode,status);assert.equal(seen.forms.length+seen.reserves.length+seen.evals.length,0);
 }
 const yes=()=>true,no=()=>false;
 assert.equal(ownerOnly({},{enforced:no,owner:yes,sessionOf:()=>({scope:'verify'})}),false,'never without enforced access');
 assert.equal(ownerOnly({},{enforced:yes,owner:no,sessionOf:()=>({scope:'invite'})}),false,'invite session refused');
 assert.equal(ownerOnly({},{enforced:yes,owner:no,sessionOf:()=>({scope:'link'})}),false,'link session refused');
 assert.equal(ownerOnly({},{enforced:yes,owner:no,sessionOf:()=>null}),false);
 assert.equal(ownerOnly({},{enforced:yes,owner:no,sessionOf:()=>({scope:'verify'})}),true);
 assert.equal(ownerOnly({},{enforced:yes,owner:yes,sessionOf:()=>null}),true);
});
await test('every refusal carries a fixed, safe reason code for the client trace',async()=>{
 const cases=[[rig({}),{},'disabled'],[rig(ENV,{owner:false}),{},'not_owner'],[rig(ENV,{context:false}),{},'missing_budget_context'],
  [rig({...ENV,OPENAI_API_KEY:''}),{},'missing_api_key'],[rig({...ENV,PILOT_MODEL_PRICING_JSON:''}),{},'pricing_not_configured'],
  [rig(),{type:'audio/webm'},'type'],[rig(),{bytes:5000},'duration_unverified'],[rig(ENV,{capHit:1}),{},'cap']];
 const info=console.info;console.info=()=>{};
 try{for(const [{handler},opts,reason] of cases){const r=res();await handler(req(opts),r);assert.equal(json(r).reason,reason);assert.match(reason,/^[a-z0-9_]{1,40}$/);}}
 finally{console.info=info;}
 const warn=console.warn;console.warn=()=>{};console.info=()=>{};
 try{
  const fake=status=>async()=>new Response('{"error":{"code":"invalid_api_key","message":"sk-secret"}}',{status});
  for(const [status,reason] of [[401,'provider_authentication'],[400,'provider_request_rejected']]){
   const {handler}=rig(ENV,{request:(url,opts,meta)=>openAIRequest(url,opts,{...meta,fetcher:fake(status),sleep:async()=>{}})});
   const r=res();await handler(req(),r);assert.equal(r.statusCode,503);assert.equal(json(r).reason,reason);assert.doesNotMatch(r.body,/sk-/);
  }
 }finally{console.warn=warn;console.info=info;}
});
await test('duration is read from the MP4 itself, not the header (fragmented Safari-style and plain)',async()=>{
 for(const ms of [800,4000,29_500])assert.ok(Math.abs(mp4DurationMs(mp4(ms))-ms)<=25,'fragmented '+ms);
 assert.ok(Math.abs(mp4DurationMs(mp4(12_000,{fragmented:false}))-12_000)<=25,'plain');
 assert.equal(mp4DurationMs(Buffer.alloc(5000,1)),null,'not an MP4');
 assert.equal(mp4DurationMs(mp4(4000).subarray(0,200)),null,'truncated header');
 const {handler,seen}=rig();
 let r=res();await handler(req({ms:'4000',audio:mp4(45_000)}),r);
 assert.equal(r.statusCode,413,'header says 4 s, audio is 45 s');
 r=res();await handler(req({bytes:5000}),r);
 assert.equal(r.statusCode,422,'unverifiable length is refused');
 assert.equal(seen.forms.length+seen.evals.length,0);
});
await test('cumulative ceiling ($2 / 300 attempts, never resets) is charged per attempt, retries included',async()=>{
 assert.equal(TEST_LEDGER.maxAttempts,300);assert.equal(TEST_LEDGER.maxMicros,2_000_000);
 let calls=0;const seenEval=[];
 const fakeFetch=async()=>{calls++;return calls===1?new Response('{}',{status:503}):new Response(JSON.stringify({text:'ok'}),{status:200});};
 const {handler,seen}=rig(ENV,{capHit:keys=>{seenEval.push(keys);return 0;},request:(url,opts,meta)=>openAIRequest(url,opts,{...meta,fetcher:fakeFetch,sleep:async()=>{}})});
 const warn=console.warn;console.warn=()=>{};const r=res();try{await handler(req(),r);}finally{console.warn=warn;}
 assert.equal(r.statusCode,200);assert.equal(calls,2);
 const ledger=seen.evals.filter(e=>e.keys[0].includes(':ledger:'));
 assert.equal(ledger.length,2,'one ledger charge per provider attempt');
 assert.deepEqual(ledger[0].args,[300,TEST_LEDGER.ttlSeconds,1,2_000_000,TEST_LEDGER.ttlSeconds,3100]);
 assert.ok(!ledger[0].keys.some(k=>/\d{4}-\d{2}/.test(k)),'ledger keys carry no day/month: no reset');
 assert.equal(seen.reserves.length,2,'pilot budget also charged per attempt');
 const over=rig(ENV,{capHit:keys=>keys[0].includes(':ledger:')?1:0});const r2=res();await over.handler(req(),r2);
 assert.equal(r2.statusCode,429);assert.equal(over.seen.forms.length,0);assert.equal(over.seen.reserves.length,0);
 const raised=rig({...ENV,PRACTICE_TRANSCRIBE_TEST_MAX_ATTEMPTS:'1000',PRACTICE_TRANSCRIBE_TEST_BUDGET_CENTS:'5000'});await raised.handler(req(),res());
 const a=raised.seen.evals.find(e=>e.keys[0].includes(':ledger:')).args;assert.deepEqual([a[0],a[3]],[300,2_000_000],'env cannot raise the ceiling');
 const other=rig({...ENV,PRACTICE_TRANSCRIBE_MODEL:'gpt-4o-mini-transcribe'});const r3=res();await other.handler(req(),r3);
 assert.equal(r3.statusCode,503,'only whisper-1 is approved');
});
await test('endpoint: no verified price means no call; caps are 300/day and 60/session',async()=>{
 const {handler,seen}=rig({...ENV,PILOT_MODEL_PRICING_JSON:'{}'});const r=res();await handler(req(),r);
 assert.equal(r.statusCode,503);assert.equal(seen.forms.length,0);
 const capped=rig(ENV,{capHit:1});const r2=res();await capped.handler(req(),r2);
 assert.equal(r2.statusCode,429);assert.equal(capped.seen.forms.length,0);
 assert.deepEqual([capped.seen.evals[0].args[0],capped.seen.evals[0].args[3]],[300,60]);
 const raised=rig({...ENV,PRACTICE_TRANSCRIBE_MAX_DAILY:'5000',PRACTICE_TRANSCRIBE_MAX_PER_SESSION:'999'});await raised.handler(req(),res());
 assert.deepEqual([raised.seen.evals[0].args[0],raised.seen.evals[0].args[3]],[300,60],'env cannot raise the caps');
 assert.equal(transcriptionReservation('whisper-1',ENV),3100,'31 s at $0.006/min = $0.0031 reserved per attempt');
});
await test('endpoint: forwards only audio + fixed settings; returns raw text; logs no words or audio',async()=>{
 const {handler,seen}=rig();const logs=[];const orig=console.info;console.info=m=>logs.push(m);
 const r=res();try{await handler(req(),r);}finally{console.info=orig;}
 assert.equal(r.statusCode,200);assert.deepEqual(json(r),{text:'Hear, O Israel'});
 assert.equal(seen.url,'https://api.openai.com/v1/audio/transcriptions');
 const form=seen.forms[0];
 assert.deepEqual([...form.keys()].sort(),['file','language','model','prompt','response_format']);
 assert.equal(form.get('prompt'),TRANSCRIBE_VOCABULARY);assert.equal(form.get('model'),'whisper-1');
 assert.deepEqual(seen.reserves,[{costMicros:3100}]);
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

await test('shared pilot gate: transcribe refusals carry a fixed reason code; other services unchanged; no secrets',async()=>{
 const {withPilotService}=await import('../server/pilotSecurity.mjs');
 const {handlePracticeTranscribe}=await import('../server/practiceTranscribeHandler.mjs');
 const saved={...process.env},realFetch=globalThis.fetch,info=console.info,lines=[];
 const SECRET='gate-sentinel-signing-secret-0123456789abcdef',PW='gate-sentinel-owner-password-0123456789abcd',TOKEN='gate-sentinel-redis-token';
 const mk=()=>({headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v},end(b){this.body=b},writeHead(st,h){this.statusCode=st;for(const [k,v] of Object.entries(h||{}))this.setHeader(k,v)}});
 const req=(auth=true)=>({method:'POST',url:'/api/practice/transcribe',headers:{host:'preview.vercel.app',...(auth?{authorization:'Basic '+Buffer.from('owner:'+PW).toString('base64')}:{})},socket:{remoteAddress:'127.0.0.1'}});
 const run=async(fn,auth=true)=>{const r=mk();await fn(req(auth),r);return {status:r.statusCode,body:JSON.parse(r.body||'{}')};};
 const transcribe=(rq,r)=>handlePracticeTranscribe(rq,r);
 try{
  console.info=l=>lines.push(String(l));
  for(const k of Object.keys(process.env))if(/^(PILOT_|UPSTASH_|KV_|PRACTICE_)/.test(k))delete process.env[k];
  Object.assign(process.env,{PILOT_ACCESS_ENFORCED:'true',PILOT_OWNER_PASSWORD:PW});
  const expect=async(code,status=503)=>{const out=await run(transcribe);assert.equal(out.status,status,code);assert.equal(out.body.reason,code);assert.match(out.body.reason,/^[a-z0-9_]+$/);return out;};
  await expect('signing_missing');
  process.env.PILOT_SESSION_SECRET='short';await expect('signing_short');
  process.env.PILOT_SESSION_SECRET=SECRET;await expect('mode_unset');
  process.env.PILOT_ACCESS_MODE='verify ';await expect('mode_invalid');
  process.env.PILOT_ACCESS_MODE='invite';await expect('mode_not_released');
  process.env.PILOT_ACCESS_MODE='verify';
  {const out=await run(transcribe,false);assert.equal(out.status,401);assert.equal(out.body.reason,'no_session');}
  await expect('redis_config');
  process.env.UPSTASH_REDIS_REST_TOKEN=TOKEN;process.env.UPSTASH_REDIS_REST_URL='redis://default@host:6379';await expect('redis_url_not_https');
  process.env.UPSTASH_REDIS_REST_URL='https://redis.invalid';
  globalThis.fetch=async()=>new Response('{"error":"'+TOKEN+'"}',{status:401});await expect('redis_http_401');
  globalThis.fetch=async()=>{throw Object.assign(new Error(TOKEN),{name:'TimeoutError'});};await expect('redis_timeout');
  globalThis.fetch=async()=>{throw new TypeError('fetch failed '+TOKEN);};await expect('redis_network');
  globalThis.fetch=async()=>new Response('not json');await expect('redis_response');
  globalThis.fetch=async()=>Response.json({error:'ERR '+TOKEN});await expect('redis_error');
  globalThis.fetch=async()=>Response.json({result:0});process.env.PILOT_MAX_DAILY_SERVICE_REQUESTS='abc';await expect('limits_config');
  delete process.env.PILOT_MAX_DAILY_SERVICE_REQUESTS;globalThis.fetch=async()=>Response.json({result:1});await expect('gate_limit',429);
  // Past the gate, the handler's own reason is unchanged (transcription off).
  globalThis.fetch=async()=>Response.json({result:0});{const out=await run(transcribe);assert.equal(out.body.reason,'disabled');}
  // Other pilot services: same status and body as before, no reason field.
  delete process.env.PILOT_ACCESS_MODE;{const out=await run((rq,r)=>withPilotService(rq,r,'ask',()=>{throw new Error('must not run')}));assert.equal(out.status,503);assert.deepEqual(out.body,{error:'The pilot is closed while services are verified.'});}
  process.env.PILOT_ACCESS_MODE='verify';globalThis.fetch=async()=>new Response('',{status:500});{const out=await run((rq,r)=>withPilotService(rq,r,'ask',()=>{throw new Error('must not run')}));assert.equal(out.status,503);assert.equal(out.body.reason,undefined);}
  const gateLogs=lines.filter(l=>l.includes('"pilot_gate"'));assert.ok(gateLogs.length>=14);
  for(const l of gateLogs)assert.match(JSON.parse(l).reason,/^[a-z0-9_]+$/);
  for(const l of lines)for(const bad of [SECRET,PW,TOKEN,'gate-sentinel'])assert.ok(!l.includes(bad),'log leaks '+bad);
 }finally{console.info=info;globalThis.fetch=realFetch;for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});

await test('password-free preview: only on the configured Vercel preview branch, from server env, never production or the pilot host',()=>{
 const E={PRACTICE_TRANSCRIBE_PREVIEW_NO_LOGIN:'true',PRACTICE_TRANSCRIBE_PREVIEW_BRANCH:'claude/x',VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'claude/x',VERCEL_URL:'app-abc123.vercel.app',VERCEL_BRANCH_URL:'app-git-claude-x.vercel.app'};
 const at=host=>({headers:{host}});
 assert.equal(previewNoLogin(at('app-abc123.vercel.app'),E),true);
 assert.equal(previewNoLogin(at('APP-GIT-CLAUDE-X.vercel.app:443'),E),true);
 for(const [patch,why] of [[{PRACTICE_TRANSCRIBE_PREVIEW_NO_LOGIN:'1'},'flag must be exactly true'],[{PRACTICE_TRANSCRIBE_PREVIEW_NO_LOGIN:undefined},'off by default'],
  [{VERCEL_ENV:'production'},'never production'],[{VERCEL_ENV:'development'},'never dev'],[{VERCEL:undefined},'never off Vercel'],
  [{VERCEL_GIT_COMMIT_REF:'main'},'other branch'],[{PRACTICE_TRANSCRIBE_PREVIEW_BRANCH:''},'branch required'],[{PRACTICE_TRANSCRIBE_PREVIEW_BRANCH:undefined,VERCEL_GIT_COMMIT_REF:undefined},'both unset'],
  [{PILOT_RELEASE_APPROVED:'true'},'never with a released pilot']])
  assert.equal(previewNoLogin(at('app-abc123.vercel.app'),{...E,...patch}),false,why);
 for(const host of ['pilot.jeremiah.app','jeremiah.app','evil.vercel.app','app-abc123.vercel.app.evil.com',''])assert.equal(previewNoLogin(at(host),E),false,host);
});
await test('password-free preview: passes the shared gate only in verify mode; closed, Redis and ledger gates still apply; other services unaffected',async()=>{
 const {withPilotService}=await import('../server/pilotSecurity.mjs');
 const saved={...process.env},realFetch=globalThis.fetch;
 const mk=()=>({headers:{},setHeader(k,v){this.headers[k.toLowerCase()]=v},end(b){this.body=b},writeHead(st){this.statusCode=st}});
 const rq={method:'POST',headers:{host:'app-abc123.vercel.app'},socket:{remoteAddress:'127.0.0.1'}};
 const run=async(service,trusted)=>{const r=mk();let reached=false;await withPilotService(rq,r,service,()=>{reached=true;r.statusCode=200;},{trustedOwner:()=>trusted});return {status:r.statusCode,reached};};
 try{
  for(const k of Object.keys(process.env))if(/^(PILOT_|UPSTASH_|KV_|PRACTICE_)/.test(k))delete process.env[k];
  Object.assign(process.env,{PILOT_ACCESS_ENFORCED:'true',PILOT_SESSION_SECRET:'x'.repeat(40),PILOT_ACCESS_MODE:'verify',UPSTASH_REDIS_REST_URL:'https://r.invalid',UPSTASH_REDIS_REST_TOKEN:'t'});
  globalThis.fetch=async()=>Response.json({result:0});
  assert.deepEqual(await run('transcribe',true),{status:200,reached:true});
  assert.deepEqual(await run('transcribe',false),{status:401,reached:false});
  {const r=mk();let reached=false;await withPilotService(rq,r,'ask',()=>{reached=true;});assert.equal(reached,false,'no predicate: unchanged');assert.equal(r.statusCode,401);}
  globalThis.fetch=async()=>new Response('',{status:401});assert.deepEqual(await run('transcribe',true),{status:503,reached:false});
  globalThis.fetch=async()=>Response.json({result:0});
  delete process.env.PILOT_ACCESS_MODE;assert.deepEqual(await run('transcribe',true),{status:503,reached:false});
  process.env.PILOT_ACCESS_MODE='invite';process.env.PILOT_RELEASE_APPROVED='true';assert.deepEqual(await run('transcribe',true),{status:401,reached:false},'only verify mode');
 }finally{globalThis.fetch=realFetch;for(const k of Object.keys(process.env))if(!(k in saved))delete process.env[k];Object.assign(process.env,saved);}
});
await test('GET readiness diagnostic: free (no audio, no provider call), owner only, reports Redis and ledger',async()=>{
 const get=()=>req({method:'GET'});
 {const {handler,seen}=rig(ENV,{owner:false});const r=res();await handler(get(),r);assert.equal(r.statusCode,403);assert.equal(seen.evals.length,0);}
 {const {handler,seen}=rig(ENV);seen.evals.length=0;const h=createTranscribeHandler({env:ENV,isOwner:()=>true,hasBudgetContext:()=>true,evalFn:async()=>['3','74400'],request:async()=>{throw new Error('must not call provider');}});
  const r=res();await h(get(),r);const b=json(r);assert.equal(r.statusCode,200);assert.equal(b.ready,true);assert.deepEqual(b.ledger,{attempts:3,usd:0.0744,maxAttempts:300,maxUsd:2});}
 {const h=createTranscribeHandler({env:ENV,isOwner:()=>true,hasBudgetContext:()=>true,evalFn:async()=>{throw Object.assign(new Error('x'),{code:'redis_http_401'});}});
  const r=res();await h(get(),r);const b=json(r);assert.equal(b.ready,false);assert.equal(b.checks.redis,false);assert.equal(b.checks.redisReason,'redis_http_401');}
 {const h=createTranscribeHandler({env:{},isOwner:()=>true,hasBudgetContext:()=>false,evalFn:async()=>['0','0']});
  const r=res();await h(get(),r);const b=json(r);assert.equal(b.ready,false);assert.deepEqual({e:b.checks.enabled,k:b.checks.apiKey,p:b.checks.pricing,c:b.checks.budgetContext},{e:false,k:false,p:false,c:false});assert.doesNotMatch(r.body,/sk-/);}
});

console.log(`\n${passed} transcription prototype tests passed (offline, no paid calls).`);
