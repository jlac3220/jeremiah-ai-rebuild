// Typed Ask Jeremiah (Chat). Same model setting, same published standards and
// the same tools as Live. Since Dec 23 2026 he is the teacher the owner wrote in
// April (aprilJeremiah.mjs: "Can Chat not be that?"). Live still uses
// jeremiahMind.mjs; if the owner prefers this one, Live moves to it, so there is
// one Jeremiah again ("ask and live are one and the same").
//
// One thing typing allows that a live voice cannot: a quotation is checked
// against the KJV wording in the standards BEFORE anyone sees it.
import {openAIRequest,logResponseUsage} from './openaiService.mjs';
import {talkCorpus,readStandards,readPassage,checkSpoken,MIND_TOOLS} from './liveTalkHandler.mjs';
import {corpusLibrary} from '../prototypes/jeremiah-live/safety/conversation.mjs';
import {normalizeWords} from '../prototypes/jeremiah-live/safety/scripture.mjs';
import {versesFor} from './verseReferences.mjs';
import {cleanTurns,turnItem} from './turns.mjs';
import {aprilInstructions,keyVerses} from './aprilJeremiah.mjs';
import {BEYOND,cleanRounds,coachNote,loadExamples} from './coaching.mjs';

const MAX_ROUNDS=6; // standards, a passage or two, answering, and one correction
const fail=(message,status)=>Object.assign(new Error(message),{status});
export const mindModel=env=>env.JEREMIAH_LIVE_TALK_BRAIN_MODEL||env.JEREMIAH_OPENAI_MODEL_FAST||'';
// Upper bound for one call in micro-dollars (about 20,000 tokens in, 1,500
// out), from OpenAI's price page on Dec 23 2026. An unlisted model holds more.
const HOLDS=Object.freeze({'gpt-6-luna':5_000,'gpt-6.1-terra':30_000,'gpt-6.2-sol':60_000});
export const typedHold=model=>HOLDS[model]||60_000;

export {cleanTurns};
const say=turnItem;
const textOf=d=>(d?.output||[]).flatMap(o=>o?.content||[]).filter(c=>c?.type==='output_text').map(c=>c.text||'').join('').trim();

// A quotation that is neither exact KJV from the standards nor the learner's own words.
export function misquotes(answer,turns=[]){
 if(!checkSpoken(answer).issues.includes('quote-not-approved'))return false;
 const theirs=normalizeWords(turns.filter(t=>t.role==='user').map(t=>t.text).join(' '));
 return [...answer.matchAll(/["\u201c]([^"\u201c\u201d]{3,400})["\u201d]/g)]
  .some(m=>checkSpoken(`"${m[1]}"`).issues.includes('quote-not-approved')&&!theirs.includes(normalizeWords(m[1])));
}

const wholeVerse=reference=>(JSON.parse(readPassage({reference})).verses||[]).map(v=>v.kjv).join(' ');

export async function answerTyped(payload,{env=process.env,fetcher=fetch,request=openAIRequest,owner=false,coaching}={}){
 const question=String(payload?.question||'').trim();
 if(!question||question.length>1600)throw fail('question',400);
 const model=mindModel(env);
 if(!env.OPENAI_API_KEY||!model)throw fail('not configured',503);
 const corpus=talkCorpus(),turns=[...cleanTurns(payload.history),{role:'user',text:question}];
 const input=turns.map(say),read=new Map(),opened=[];let corrected=false;
 // The owner's coaching on this one reply. Only his passkey can send it.
 const rounds=owner?cleanRounds(payload.coach):[];
 for(const r of rounds)input.push(say({role:'assistant',text:r.answer}),{role:'developer',content:[{type:'input_text',text:coachNote(r.note)}]});
 const examples=await loadExamples(coaching);
 const instructions=aprilInstructions(corpusLibrary(corpus,'adult'),keyVerses(corpus,words=>checkSpoken(`"${words}"`).ok,wholeVerse))+(examples?'\n\n'+examples:'');
 for(let round=0;round<MAX_ROUNDS;round++){
  const last=round===MAX_ROUNDS-1;
  const r=await request('https://api.openai.com/v1/responses',{method:'POST',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.OPENAI_API_KEY},
   body:JSON.stringify({model,store:false,instructions,input,tools:MIND_TOOLS,tool_choice:last||corrected?'none':'auto',parallel_tool_calls:false,max_output_tokens:1500})},
   {service:'ask',fetcher});
  let data;try{data=await r.json();}catch{throw fail('unreadable',503);}
  logResponseUsage('ask',data);
  const calls=(data.output||[]).filter(o=>o?.type==='function_call');
  if(calls.length){
   for(const c of calls){
    const output=c.name==='read_standards'?readStandards(c.arguments):c.name==='read_passage'?readPassage(c.arguments):JSON.stringify({error:'Not available in typed chat.'});
    const got=JSON.parse(output);for(const s of got.standards||[])read.set(s.id,s.title);if(got.passage)opened.push(got.passage);
    input.push({type:'function_call',call_id:c.call_id,name:c.name,arguments:c.arguments},{type:'function_call_output',call_id:c.call_id,output});
   }
   continue;
  }
  const answer=textOf(data).replace(/<[^>]*>/g,'').slice(0,1600);
  if(!answer)throw fail('empty',503);
  if(rounds.length&&answer.startsWith(BEYOND))return {status:'beyond',source:'openai',answer:answer.slice(BEYOND.length).trim(),verses:[],sources:[]};
  if(misquotes(answer,turns)){
   if(corrected||last)throw fail('misquote',503);
   corrected=true;
   input.push(say({role:'assistant',text:answer}),{role:'developer',content:[{type:'input_text',text:'A quotation in that reply is not word for word from the standards you read. Write the same reply again with every quotation copied exactly, or without that quotation. Do not mention this correction.'}]});
   continue;
  }
  return {status:'answered',source:'openai',answer,verses:versesFor(answer,opened),sources:[...read].slice(0,4).map(([id,title])=>({id,title,studyId:id.split('.')[0]}))};
 }
 throw fail('no answer',503);
}
