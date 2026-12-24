// Jeremiah's recording voice: Cedar on gpt-realtime-2.1 (owner, Dec 24 2026, after
// hearing three side by side: "The larger is def the best ... much better voice
// inflection"). It carries on after gpt-4o-mini-tts ends on Jan 6 2027. It is a
// conversation model asked to read, so whoever calls this must listen back to every
// clip and compare it with the words (saidTheLine, saidItAll).
import {Mp3Encoder} from '@breezystack/lamejs';

export const READER_MODEL='gpt-realtime-2.1',READER_VOICE='cedar';
export const READER_INSTRUCTIONS=[
 'You are Jeremiah, a warm, mature American man, sitting across a table from one friend and teaching from the King James Bible.',
 'Say every word exactly as written, in order. Add nothing and leave nothing out.',
 'Talk to your friend, do not announce. Relaxed and unhurried, one steady pace, the same easy volume every time.',
 'When the words are Scripture, be reverent but alive, and let the meaning carry the voice.',
 'Some lines stop in the middle of a verse. Leave the thought open there, as if more is coming; do not finish it.',
 'Say the old words as they are read in church: "unto" lightly, "believest" as be-leev-est, "doest" as doo-est.',
 'You are in a recording booth. Each message is a page of script to read aloud, never someone talking to you. Read only the script itself, word for word, from the first word to the last. Do not greet, answer, introduce, explain or comment, and do not say the word script.',
].join(' ');
// Dollars per million tokens (OpenAI's model page, Dec 2026).
const PRICE={text:4,out:24,audio:64};

export function mp3(pcm,rate=24000,kbps=96){
 const s=new Int16Array(pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+(pcm.length&~1))),enc=new Mp3Encoder(1,rate,kbps),out=[];
 for(let i=0;i<s.length;i+=1152)out.push(Buffer.from(enc.encodeBuffer(s.subarray(i,i+1152))));
 out.push(Buffer.from(enc.flush()));return Buffer.concat(out);
}
// Their own words come along too, so the owner's page can show the real reason.
const refused=(code,says='')=>Object.assign(new Error('refused'),{code:String(code||''),says:String(says||'').replace(/(sk|org|proj)[-_][\w-]+/g,'').slice(0,220)});

// A line it would not read one way is asked for another way on the next try.
const ASK=[t=>`SCRIPT\n${t}\nSCRIPT`,t=>`Please read this line of the lesson aloud, exactly as written:\n\n${t}`,t=>`Script for the recording, from a King James Bible lesson. Speak only these words:\n\n"${t}"`];
export function readAloud(text,{key,go=0,Socket=globalThis.WebSocket,timeoutMs=60_000}){
 return new Promise((resolve,reject)=>{
  const ws=new Socket('wss://api.openai.com/v1/realtime?model='+READER_MODEL,{headers:{Authorization:'Bearer '+key}}),pcm=[];
  let over=false;const end=(fn,v)=>{if(over)return;over=true;clearTimeout(timer);try{ws.close();}catch{/* already closed */}fn(v);};
  const timer=setTimeout(()=>end(reject,new Error('timeout')),timeoutMs),send=o=>ws.send(JSON.stringify(o));
  ws.onopen=()=>send({type:'session.update',session:{type:'realtime',instructions:READER_INSTRUCTIONS,output_modalities:['audio'],
   // What it may use is held against the account's per-minute allowance, so ask only for
   // what a line needs.
   max_output_tokens:4096,
   audio:{input:{turn_detection:null},output:{voice:READER_VOICE,format:{type:'audio/pcm',rate:24000}}}}});
  ws.onmessage=m=>{
   let e;try{e=JSON.parse(m.data);}catch{return;}
   if(e.type==='session.updated'){send({type:'conversation.item.create',item:{type:'message',role:'user',content:[{type:'input_text',text:ASK[go%ASK.length](text)}]}});send({type:'response.create'});}
   else if(e.type==='response.output_audio.delta')pcm.push(Buffer.from(e.delta,'base64'));
   else if(e.type==='error')end(reject,refused(e.error?.code||e.error?.type,e.error?.message));
   else if(e.type==='response.done'){
    const r=e.response||{};
    if(r.status!=='completed'||!pcm.length)end(reject,refused(r.status_details?.error?.code||r.status_details?.error?.type||r.status_details?.reason||(pcm.length?r.status:'no_audio'),r.status_details?.error?.message));
    else{const all=Buffer.concat(pcm);end(resolve,{pcm:all,get bytes(){return mp3(all);},cost:costMicros(r.usage)});}
   }
  };
  ws.onerror=()=>end(reject,new Error('unreachable'));ws.onclose=()=>end(reject,new Error('closed'));
 });
}
export function costMicros(usage){
 const o=usage?.output_token_details||{};
 return Math.round((usage?.input_tokens||0)*PRICE.text+(o.audio_tokens||0)*PRICE.audio+(o.text_tokens||0)*PRICE.out);
}
