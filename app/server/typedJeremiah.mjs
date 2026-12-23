// Typed Ask Jeremiah runs on Live Jeremiah's own mind (owner, Dec 23 2026:
// "shouldn't live and ask be using the same engine"). Same instructions
// (server/jeremiahMind.mjs), same model setting, same published standards and
// the same read_standards tool. Only the way in and out is different: words on
// a screen instead of a voice. Change how he teaches in jeremiahMind.mjs and
// both change together.
//
// One thing typing allows that a live voice cannot: a quotation is checked
// against the KJV wording in the standards BEFORE anyone sees it.
import {openAIRequest,logResponseUsage} from './openaiService.mjs';
import {brainInstructions,talkCorpus,readStandards,checkSpoken,READ_TOOL} from './liveTalkHandler.mjs';
import {corpusLibrary} from '../prototypes/jeremiah-live/safety/conversation.mjs';
import {normalizeWords} from '../prototypes/jeremiah-live/safety/scripture.mjs';
import {TYPED_NOTE} from './jeremiahMind.mjs';

const MAX_ROUNDS=4; // reading twice, answering, and one correction
const fail=(message,status)=>Object.assign(new Error(message),{status});
export const mindModel=env=>env.JEREMIAH_LIVE_TALK_BRAIN_MODEL||env.JEREMIAH_OPENAI_MODEL_FAST||'';
// Upper bound for one call in micro-dollars (about 20,000 tokens in, 1,500
// out), from OpenAI's price page on Dec 23 2026. An unlisted model holds more.
const HOLDS=Object.freeze({'gpt-6-luna':5_000,'gpt-6.1-terra':30_000,'gpt-6.2-sol':60_000});
export const typedHold=model=>HOLDS[model]||60_000;

export function cleanTurns(history){
 return (Array.isArray(history)?history:[]).filter(t=>['user','assistant'].includes(t?.role)&&typeof t.text==='string'&&t.text.trim())
  .slice(-12).map(t=>({role:t.role,text:t.text.trim().slice(0,1200)}));
}
const say=t=>({role:t.role,content:[{type:t.role==='assistant'?'output_text':'input_text',text:t.text}]});
const textOf=d=>(d?.output||[]).flatMap(o=>o?.content||[]).filter(c=>c?.type==='output_text').map(c=>c.text||'').join('').trim();

// A quotation that is neither exact KJV from the standards nor the learner's own words.
export function misquotes(answer,turns=[]){
 if(!checkSpoken(answer).issues.includes('quote-not-approved'))return false;
 const theirs=normalizeWords(turns.filter(t=>t.role==='user').map(t=>t.text).join(' '));
 return [...answer.matchAll(/["\u201c]([^"\u201c\u201d]{3,400})["\u201d]/g)]
  .some(m=>checkSpoken(`"${m[1]}"`).issues.includes('quote-not-approved')&&!theirs.includes(normalizeWords(m[1])));
}

export async function answerTyped(payload,{env=process.env,fetcher=fetch,request=openAIRequest}={}){
 const question=String(payload?.question||'').trim();
 if(!question||question.length>1600)throw fail('question',400);
 const model=mindModel(env);
 if(!env.OPENAI_API_KEY||!model)throw fail('not configured',503);
 const corpus=talkCorpus(),turns=[...cleanTurns(payload.history),{role:'user',text:question}];
 const input=turns.map(say),read=new Map();let corrected=false;
 const instructions=brainInstructions(corpusLibrary(corpus,'adult'))+'\n'+TYPED_NOTE;
 for(let round=0;round<MAX_ROUNDS;round++){
  const last=round===MAX_ROUNDS-1;
  const r=await request('https://api.openai.com/v1/responses',{method:'POST',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.OPENAI_API_KEY},
   body:JSON.stringify({model,store:false,instructions,input,tools:[READ_TOOL],tool_choice:last||corrected?'none':'auto',parallel_tool_calls:false,max_output_tokens:1500})},
   {service:'ask',fetcher});
  let data;try{data=await r.json();}catch{throw fail('unreadable',503);}
  logResponseUsage('ask',data);
  const calls=(data.output||[]).filter(o=>o?.type==='function_call');
  if(calls.length){
   for(const c of calls){
    const output=c.name==='read_standards'?readStandards(c.arguments):JSON.stringify({error:'Not available in typed chat.'});
    for(const s of JSON.parse(output).standards||[])read.set(s.id,s.title);
    input.push({type:'function_call',call_id:c.call_id,name:c.name,arguments:c.arguments},{type:'function_call_output',call_id:c.call_id,output});
   }
   continue;
  }
  const answer=textOf(data).replace(/<[^>]*>/g,'').slice(0,1600);
  if(!answer)throw fail('empty',503);
  if(misquotes(answer,turns)){
   if(corrected||last)throw fail('misquote',503);
   corrected=true;
   input.push(say({role:'assistant',text:answer}),{role:'developer',content:[{type:'input_text',text:'A quotation in that reply is not word for word from the standards you read. Write the same reply again with every quotation copied exactly, or without that quotation. Do not mention this correction.'}]});
   continue;
  }
  return {status:'answered',source:'openai',answer,sources:[...read].slice(0,4).map(([id,title])=>({id,title,studyId:id.split('.')[0]}))};
 }
 throw fail('no answer',503);
}
