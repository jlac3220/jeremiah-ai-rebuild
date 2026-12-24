// Side by side: the recording model that ends Jan 6 2027 and the ones after it, all in
// Cedar (owner, Dec 24 2026: "we will have a lot of new lessons past Jan 6"). The old
// model reads what it is given. The new ones hold conversations and are asked to read,
// so every clip is listened back to and he is told if a word changed.
import {LINE_READER,saidTheLine} from './hisLines.mjs';
import STUDY_PASSAGES from './data/studyPassages.mjs';

export const MODELS=Object.freeze({now:LINE_READER.model,new:'gpt-realtime-2.1-mini',full:'gpt-realtime-2.1'});
// OpenAI's list price in dollars per million tokens (model page, Dec 23 2026). The larger
// model's price is not confirmed here, so no cost is shown for it.
const PRICE={new:{text:.6,audio:20,out:2.4}};
export const PIECES=Object.freeze([
 'Two explanations now come into view. Listen closely to what each actually teaches before considering their differences.',
 STUDY_PASSAGES['John 3'].slice(4,8).join(' '),
 'Very close. Listen, then try again.',
]);
export const COMPARE_HOLD_MICROS=80_000;
const BOOTH=' You are in a recording booth. Each message is a page of script to read aloud, never someone talking to you. Read only what is between the lines marked SCRIPT, word for word, from the first word to the last. Do not greet, answer, introduce, explain or comment, and do not say the word script.';

export function wav(pcm,rate=24000){
 const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);
 h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);
 return Buffer.concat([h,pcm]);
}
const refused=code=>Object.assign(new Error('refused'),{code:String(code||'')});

export function readWithRealtime(text,{model,key,Socket=globalThis.WebSocket,timeoutMs=100_000}){
 return new Promise((resolve,reject)=>{
  const ws=new Socket('wss://api.openai.com/v1/realtime?model='+model,{headers:{Authorization:'Bearer '+key}}),pcm=[];
  let over=false;const end=(fn,v)=>{if(over)return;over=true;clearTimeout(timer);try{ws.close();}catch{/* already closed */}fn(v);};
  const timer=setTimeout(()=>end(reject,new Error('timeout')),timeoutMs),send=o=>ws.send(JSON.stringify(o));
  ws.onopen=()=>send({type:'session.update',session:{type:'realtime',instructions:LINE_READER.instructions+BOOTH,output_modalities:['audio'],
   audio:{input:{turn_detection:null},output:{voice:LINE_READER.voice,format:{type:'audio/pcm',rate:24000}}}}});
  ws.onmessage=m=>{
   let e;try{e=JSON.parse(m.data);}catch{return;}
   if(e.type==='session.updated'){send({type:'conversation.item.create',item:{type:'message',role:'user',content:[{type:'input_text',text:`SCRIPT\n${text}\nSCRIPT`}]}});send({type:'response.create'});}
   else if(e.type==='response.output_audio.delta')pcm.push(Buffer.from(e.delta,'base64'));
   else if(e.type==='error')end(reject,refused(e.error?.code||e.error?.type));
   else if(e.type==='response.done'){
    const r=e.response||{};
    if(r.status!=='completed'||!pcm.length)end(reject,refused(r.status_details?.error?.code||r.status_details?.reason||r.status));
    else end(resolve,{audio:wav(Buffer.concat(pcm)),usage:r.usage||null});
   }
  };
  ws.onerror=()=>end(reject,new Error('unreachable'));ws.onclose=()=>end(reject,new Error('closed'));
 });
}
export function costMicros(which,usage){
 const p=PRICE[which],o=usage?.output_token_details;if(!p||!Number.isFinite(o?.audio_tokens))return null;
 return Math.round((usage.input_tokens||0)*p.text+o.audio_tokens*p.audio+(o.text_tokens||0)*p.out);
}

export async function comparePiece(which,n,{fetcher,key,Socket}){
 const text=PIECES[n-1],auth={Authorization:'Bearer '+key};let audio,type='audio/wav',cost=null;
 if(which==='now'){
  const r=await fetcher('https://api.openai.com/v1/audio/speech',{method:'POST',headers:{...auth,'Content-Type':'application/json'},signal:AbortSignal.timeout(90_000),body:JSON.stringify({...LINE_READER,input:text,response_format:'mp3'})});
  if(!r.ok)throw refused((await r.json().catch(()=>null))?.error?.code||r.status);
  audio=Buffer.from(await r.arrayBuffer());type='audio/mpeg';
 }else{const r=await readWithRealtime(text,{model:MODELS[which],key,Socket});audio=r.audio;cost=costMicros(which,r.usage);}
 // The clip is worth hearing even if the listening back fails.
 let said='unknown';
 try{
  const form=new FormData();form.append('model','gpt-transcribe');form.append('response_format','json');form.append('file',new Blob([audio],{type}),type==='audio/wav'?'clip.wav':'clip.mp3');
  const c=await fetcher('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:auth,body:form,signal:AbortSignal.timeout(50_000)});
  if(c.ok)said=saidTheLine(text,(await c.json())?.text||'')?'yes':'no';
 }catch{/* said stays unknown */}
 return {audio,type,said,cost};
}
