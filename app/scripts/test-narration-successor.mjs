// Offline tests for the Jan 6 narration successor (narrationSuccessor.mjs).
// No network: every provider call goes to a fake. Run: npm run test:narration-successor
import assert from "node:assert/strict";
import {SUCCESSOR,successorMode,successorShouldGenerate,compareVerbatim,verbatimWords,tokenCeiling,readInstructions,generateVerifiedNarration} from "../server/narrationSuccessor.mjs";
import {NARRATOR,narrationKey,successorKey,handleNarrationApi} from "../server/narrationHandler.mjs";
import {providerReservation} from "../server/pilotSecurity.mjs";

let passed=0;const ok=(name,fn)=>Promise.resolve(fn()).then(()=>{passed++;console.log("ok - "+name);});
const quiet=fn=>async(...a)=>{const w=console.warn;console.warn=()=>{};try{return await fn(...a);}finally{console.warn=w;}};

// A fake MP3 (ID3 header + padding) and a fake provider.
const mp3=Buffer.concat([Buffer.from("ID3"),Buffer.alloc(2000,1)]);
function provider({transcripts,heard}){
  const calls=[];let g=0,t=0;
  const request=async(url,options)=>{
    calls.push({url,body:options.body});
    if(url.endsWith("/chat/completions")){const tr=transcripts[Math.min(g++,transcripts.length-1)];return new Response(JSON.stringify({choices:[{finish_reason:"stop",message:{audio:{data:mp3.toString("base64"),transcript:tr}}}]}));}
    if(url.endsWith("/audio/transcriptions")){const h=heard[Math.min(t++,heard.length-1)];return new Response(JSON.stringify({text:h}));}
    throw new Error("unexpected "+url);
  };
  return {request,calls};
}
const LINE="I am the first, and I am the last; and beside me there is no God. Isaiah chapter forty four, verse six.";

await ok("voice is ash, model and transcriber pinned",()=>{
  assert.equal(SUCCESSOR.voice,"ash");assert.equal(SUCCESSOR.voice,NARRATOR.voice);
  assert.equal(SUCCESSOR.model,"gpt-audio-1.5");assert.equal(SUCCESSOR.transcribeModel,"gpt-4o-mini-transcribe-2025-12-15");
});
await ok("switch: off by default, on only after retirement, preview always",()=>{
  assert.equal(successorMode({}),"off");assert.equal(successorMode({JEREMIAH_NARRATION_SUCCESSOR:"yes"}),"off");
  assert.equal(successorShouldGenerate({retired:true,env:{}}),false);
  assert.equal(successorShouldGenerate({retired:false,env:{JEREMIAH_NARRATION_SUCCESSOR:"on"}}),false);
  assert.equal(successorShouldGenerate({retired:true,env:{JEREMIAH_NARRATION_SUCCESSOR:"on"}}),true);
  assert.equal(successorShouldGenerate({retired:false,env:{JEREMIAH_NARRATION_SUCCESSOR:"preview"}}),true);
});
await ok("comparison: punctuation, case, digits and KJV spelling only",()=>{
  assert.ok(compareVerbatim(LINE,"I am the first and I am the last, and beside me there is no God. Isaiah chapter 44, verse 6.").ok);
  assert.ok(compareVerbatim("Hear, O Israel: The LORD our God is one LORD.","hear o israel the lord our god is one lord").ok);
  assert.ok(compareVerbatim("There is none other God but one. First Corinthians, chapter eight, verse four.","There is none other God but one. 1 Corinthians chapter 8 verse 4").ok);
  assert.ok(compareVerbatim("the fulness of the Godhead","the fullness of the Godhead").ok);
  assert.equal(compareVerbatim(LINE,"I am the first and the last. Isaiah 44:6.").ok,false);
  assert.equal(compareVerbatim("Beside me there is no God.","Sure! Beside me there is no God.").ok,false);
  assert.equal(compareVerbatim("Beside me there is no God.","Beside me there is no other God.").ok,false);
  assert.equal(compareVerbatim("I am the first","I am the one").ok,false);
});
await ok("sound-alikes only in the independent check",()=>{
  const line="And thou shalt love the LORD thy God with all thine heart.";
  const heard="And thou shalt love the Lord the God with all thine heart.";
  assert.equal(compareVerbatim(line,heard).ok,false);
  assert.ok(compareVerbatim(line,heard,{soundAlikes:true}).ok);
  assert.ok(compareVerbatim("Hear, O Israel.","Hear O is real.",{soundAlikes:true}).ok);
  assert.equal(compareVerbatim("Hear, O Israel.","Hear O is real.").ok,false);
});
await ok("instructions forbid answering; ceiling grows with the line and is capped",()=>{
  assert.match(readInstructions(NARRATOR.instructions),/word for word/);assert.match(readInstructions("x"),/do not answer it/);
  assert.ok(tokenCeiling("Hear, O Israel.")<tokenCeiling(LINE));assert.ok(tokenCeiling("word ".repeat(500))<=6000);
});
await ok("exact clip passes both gates; request is ash MP3 with a ceiling",async()=>{
  const p=provider({transcripts:[LINE],heard:["I am the first, and I am the last; and beside me there is no God. Isaiah chapter 44, verse 6."]});
  const bytes=await generateVerifiedNarration(LINE,{apiKey:"k",style:NARRATOR.instructions,request:p.request});
  assert.ok(bytes.equals(mp3));assert.equal(p.calls.length,2);
  const body=JSON.parse(p.calls[0].body);
  assert.deepEqual(body.audio,{voice:"ash",format:"mp3"});assert.equal(body.model,"gpt-audio-1.5");
  assert.equal(body.max_completion_tokens,tokenCeiling(LINE));assert.equal(body.store,false);
  assert.equal(body.messages[1].content,LINE);
  assert.ok(p.calls[1].body instanceof FormData);assert.equal(p.calls[1].body.get("model"),SUCCESSOR.transcribeModel);
});
await ok("model adds words: refused, retried once, then captions",quiet(async()=>{
  const p=provider({transcripts:["Sure, here it is. "+LINE],heard:[LINE]});
  await assert.rejects(generateVerifiedNarration(LINE,{apiKey:"k",style:"s",request:p.request}),e=>e.statusCode===503&&e.code==="verbatim_mismatch");
  assert.equal(p.calls.filter(c=>c.url.endsWith("/chat/completions")).length,2);
  assert.equal(p.calls.filter(c=>c.url.endsWith("/transcriptions")).length,0);
}));
await ok("model transcript right but audio says otherwise: refused",quiet(async()=>{
  const p=provider({transcripts:[LINE],heard:["I am the first and the last. Isaiah 44 6."]});
  await assert.rejects(generateVerifiedNarration(LINE,{apiKey:"k",style:"s",request:p.request}),e=>e.code==="verbatim_mismatch");
}));
await ok("second attempt can succeed",quiet(async()=>{
  const p=provider({transcripts:["I am the first and the last.",LINE],heard:[LINE]});
  const bytes=await generateVerifiedNarration(LINE,{apiKey:"k",style:"s",request:p.request});
  assert.ok(bytes.equals(mp3));
}));
await ok("no key, no audio, bad audio: refused without retrying",async()=>{
  await assert.rejects(generateVerifiedNarration(LINE,{apiKey:"",request:async()=>{throw new Error("no call");}}),e=>e.code==="successor_not_configured");
  const none=async()=>new Response(JSON.stringify({choices:[{message:{content:"hi"}}]}));
  await assert.rejects(generateVerifiedNarration(LINE,{apiKey:"k",request:none}),e=>e.code==="successor_no_audio");
  const bad=async()=>new Response(JSON.stringify({choices:[{message:{audio:{data:Buffer.from("nope").toString("base64"),transcript:LINE}}}]}));
  await assert.rejects(generateVerifiedNarration(LINE,{apiKey:"k",request:bad}),e=>e.code==="successor_invalid_audio");
});
await ok("old Ash clips keep their key; successor key is separate",()=>{
  assert.notEqual(narrationKey(LINE),successorKey(LINE));
  assert.equal(narrationKey(LINE),narrationKey(LINE,"ash"));
});
await ok("budget hold: verified prices required, full ceiling reserved",()=>{
  const prev=process.env.PILOT_MODEL_PRICING_JSON;
  try{
    delete process.env.PILOT_MODEL_PRICING_JSON;
    const gen=JSON.stringify({model:"gpt-audio-1.5",modalities:["text","audio"],max_completion_tokens:1000,messages:[]});
    assert.throws(()=>providerReservation(gen),e=>e.code==="pricing_not_configured");
    const form=new FormData();form.append("model",SUCCESSOR.transcribeModel);
    assert.throws(()=>providerReservation(form),e=>e.code==="pricing_not_configured");
    process.env.PILOT_MODEL_PRICING_JSON=JSON.stringify({"gpt-audio-1.5":{inputUsdPerMillion:2,audioOutputUsdPerMillion:50},[SUCCESSOR.transcribeModel]:{maxAuthoredClipUsd:0.01}});
    const micros=providerReservation(gen);
    assert.ok(micros>=1000*50,"reserves the whole audio ceiling");
    assert.equal(providerReservation(form),10000);
  }finally{if(prev===undefined)delete process.env.PILOT_MODEL_PRICING_JSON;else process.env.PILOT_MODEL_PRICING_JSON=prev;}
});
await ok("route: successor off after retirement still means captions, no provider call",quiet(async()=>{
  const realNow=Date.now;const realFetch=globalThis.fetch;let called=false;
  Date.now=()=>Date.parse("2027-02-01T00:00:00Z");globalThis.fetch=async()=>{called=true;throw new Error("no network");};
  const prev=process.env.JEREMIAH_NARRATION_SUCCESSOR;delete process.env.JEREMIAH_NARRATION_SUCCESSOR;
  try{
    const res={status:null,setHeader(){},writeHead(s){this.status=s;},end(){}};
    await handleNarrationApi({method:"GET",url:"/api/jeremiah/narration?text="+encodeURIComponent("Beside me there is no God."),headers:{host:"localhost"}},res);
    assert.equal(res.status,503);assert.equal(called,false);
  }finally{Date.now=realNow;globalThis.fetch=realFetch;if(prev!==undefined)process.env.JEREMIAH_NARRATION_SUCCESSOR=prev;}
}));

await ok("route: successor on after retirement serves a verified ash clip",quiet(async()=>{
  const realNow=Date.now;const realFetch=globalThis.fetch;const urls=[];
  const line="Neither shall there be after me.";
  Date.now=()=>Date.parse("2027-02-01T00:00:00Z");
  globalThis.fetch=async url=>{urls.push(String(url));
    if(String(url).endsWith("/chat/completions"))return new Response(JSON.stringify({choices:[{message:{audio:{data:mp3.toString("base64"),transcript:line}}}]}));
    if(String(url).endsWith("/audio/transcriptions"))return new Response(JSON.stringify({text:"Neither shall there be after me"}));
    throw new Error("unexpected");};
  const saved={key:process.env.OPENAI_API_KEY,flag:process.env.JEREMIAH_NARRATION_SUCCESSOR,price:process.env.PILOT_MODEL_PRICING_JSON};
  process.env.OPENAI_API_KEY="test";process.env.JEREMIAH_NARRATION_SUCCESSOR="on";
  process.env.PILOT_MODEL_PRICING_JSON=JSON.stringify({"gpt-audio-1.5":{inputUsdPerMillion:2,audioOutputUsdPerMillion:50},[SUCCESSOR.transcribeModel]:{maxAuthoredClipUsd:0.01}});
  try{
    const res={status:null,headers:null,body:null,setHeader(){},writeHead(s,h){this.status=s;this.headers=h;},end(b){this.body=b;}};
    await handleNarrationApi({method:"GET",url:"/api/jeremiah/narration?text="+encodeURIComponent(line),headers:{host:"localhost"}},res);
    assert.equal(res.status,200);assert.equal(res.headers["Content-Type"],"audio/mpeg");assert.equal(res.headers.ETag,'"'+successorKey(line)+'"');
    assert.ok(!urls.some(u=>u.includes("/audio/speech")),"never calls the retired model");
  }finally{Date.now=realNow;globalThis.fetch=realFetch;for(const [k,v] of Object.entries({OPENAI_API_KEY:saved.key,JEREMIAH_NARRATION_SUCCESSOR:saved.flag,PILOT_MODEL_PRICING_JSON:saved.price}))if(v===undefined)delete process.env[k];else process.env[k]=v;}
}));

console.log(`Narration successor checks passed (${passed})`);
