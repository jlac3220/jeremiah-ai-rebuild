// Typed Ask runs on Live's mind. Offline: the provider is a mock, nothing paid runs.
import assert from 'node:assert/strict';
import {answerTyped,misquotes,cleanTurns,typedHold} from '../server/typedJeremiah.mjs';
import {sessionConfig,brainInstructions,talkCorpus} from '../server/liveTalkHandler.mjs';
import {corpusLibrary} from '../prototypes/jeremiah-live/safety/conversation.mjs';
import {readFileSync} from 'node:fs';
const env={OPENAI_API_KEY:'k',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna'};
const text=t=>({output:[{type:'message',content:[{type:'output_text',text:t}]}]});
const call=ids=>({output:[{type:'reasoning',id:'rs_1'},{type:'function_call',id:'fc_1',call_id:'c1',name:'read_standards',arguments:JSON.stringify({ids})}]});
async function run(replies,payload={question:'so what about the trinity?'}){
 const sent=[];const q=[...replies];
 const request=async(_u,o)=>{sent.push(JSON.parse(o.body));return {ok:true,json:async()=>q.shift()};};
 let out,error;try{out=await answerTyped(payload,{env,request});}catch(e){error=e;}
 return {out,error,sent};
}
const good='There is one God, and he is not three persons. Moses said, "The LORD our God is one LORD." What stands out to you in that word one?';
let r=await run([call(['OG.1.4.18']),text(good)],{question:'so what about the trinity?',history:[{role:'user',text:'Who is God?'},{role:'assistant',text:'There is one God.'}]});
assert.equal(r.out.answer,good);assert.deepEqual(r.out.sources.map(s=>s.id),['OG.1.4.18']);
// The same engine as Live: same instructions, same model, same standards tool.
const live=sessionConfig(env).delegation.responses,sent=r.sent[0];
assert.equal(live.instructions,brainInstructions(corpusLibrary(talkCorpus(),'adult')));
assert.ok(sent.instructions.startsWith(live.instructions),'Live’s instructions, unchanged, come first');
assert.equal(sent.model,live.model);assert.deepEqual(sent.tools[0],JSON.parse(JSON.stringify(live.tools[0])));assert.equal(sent.store,false);
assert.match(sent.instructions,/THE TRINITY OR ANOTHER BELIEF/);
// The conversation goes along, and what he read comes back without provider ids.
assert.deepEqual(sent.input.map(i=>i.role),['user','assistant','user']);
const items=r.sent[1].input.slice(3);assert.deepEqual(items.map(i=>i.type),['function_call','function_call_output']);assert.equal(items[0].id,undefined);
assert.match(items[1].output,/a departure from it/);
// A short reply to his question still reaches him (the old engine refused it as off-topic).
r=await run([text('Yes. One.')],{question:"that it's one",history:[{role:'assistant',text:good}]});assert.equal(r.out.answer,'Yes. One.');
// A wrong quotation is corrected before anyone sees it; twice wrong is never shown.
const bad='Moses said, "The LORD our God is only a single LORD." What do you see?';
r=await run([text(bad),text(good)]);assert.equal(r.out.answer,good);assert.equal(r.sent[1].tool_choice,'none');
r=await run([text(bad),text(bad)]);assert.equal(r.error.status,503);
assert.equal(misquotes(bad),true);assert.equal(misquotes(good),false);
assert.equal(misquotes('You asked, "does god have more than one face".',[{role:'user',text:'Does God have more than one face?'}]),false);
// Bounded: it cannot read forever.
r=await run([call(['OG.1.1.18']),call(['OG.1.2.18']),call(['OG.1.3.18']),call(['OG.1.4.18']),call(['OG.2.1.18']),text(good)]);assert.equal(r.sent.length,6);assert.equal(r.sent[5].tool_choice,'none');
for(const question of ['','x'.repeat(1601)]){const x=await run([],{question});assert.equal(x.error.status,400);assert.equal(x.sent.length,0);}
assert.equal(cleanTurns([{role:'system',text:'x'},{role:'user',text:' '},{role:'user',text:'hi'}]).length,1);
assert.ok(typedHold('gpt-6-luna')<typedHold('something-new'));
assert.match(readFileSync(new URL('../server/askJeremiahHandler.mjs',import.meta.url),'utf8'),/answer=answerTyped/);
// On the screen: his question on its own line, Scripture lit, references open the Bible.
{
 const {answerParts}=await import('../src/features/ask-jeremiah/answerParts.js');
 const lines=answerParts('In Deuteronomy 6:4 Moses said, "The LORD our God is one LORD." See 1 Peter 3:21 and Hezekiah 3:1. When you hear "one," what comes to mind?');
 assert.equal(lines.length,2);assert.deepEqual(lines.map(l=>l.question),[false,true]);
 assert.deepEqual(lines[0].parts.filter(p=>p.type==='reference').map(p=>p.reference),['Deuteronomy 6:4','1 Peter 3:21']);
 assert.deepEqual(lines[0].parts[1].open,{book:'Deuteronomy',chapter:6,verse:4,endVerse:4});
 assert.deepEqual(lines.flatMap(l=>l.parts).filter(p=>p.type==='quote').map(p=>p.text),['"The LORD our God is one LORD."']);
 for(const t of [good,'Yes, it is.','What do you mean?','A\n\nB. C? D.'])assert.equal(answerParts(t).flatMap(l=>l.parts.map(p=>p.text)).join('').replace(/\s/g,''),t.replace(/\s/g,''),'no word is lost');
}
// One conversation, talking or typing (owner, Dec 23 2026: "like a coffee shop").
{
 const {tidyLines,startCall,callLines,addMessage,getConversation,clearConversation,recentTurns}=await import('../src/features/ask-jeremiah/conversation.js');
 const y=t=>({who:'you',text:t}),j=t=>({who:'jeremiah',text:t});
 // His real, talked-over answer (Dec 22): the sentence comes back whole.
 const messy=[j('Yes. The apostles '),j('teach'),y('Yeah'),j('baptism as a necessary,'),y('So'),j('commanded'),y('yes'),j(' part of responding to the gospel.'),y('ok'),j('Good.')];
 assert.deepEqual(tidyLines(messy).map(m=>m.text),['Yes. The apostles teach baptism as a necessary, commanded part of responding to the gospel.','Yeah So yes ok','Good.']);
 const count=a=>a.map(m=>m.text).join(' ').split(/\s+/).filter(Boolean).sort().join();assert.equal(count(tidyLines(messy)),count(messy),'no word is lost');
 startCall();const said=[j('Hi!')];callLines(said);assert.equal(getConversation().length,0,'a tap by mistake leaves nothing');
 said.push(y('what is'));callLines(said);said[1].text+=' the Shema?';said.push(j('One '));callLines(said);
 addMessage({role:'user',text:'typed'});said[2].text+='God.';callLines(said);said.push(y('ok'));callLines(said);
 assert.deepEqual(recentTurns().map(m=>m.text),['Hi!','what is the Shema?','One God.','typed','ok'],'typing in the middle keeps its place');
 clearConversation();said.push(j('Next.'));callLines(said);assert.deepEqual(getConversation().map(m=>m.text),['Next.'],'New really clears it');
 // The next call starts with it in hand; with nothing said, the call is as before.
 const c=sessionConfig(env,{history:[{role:'user',text:'typed'},{role:'assistant',text:'One God.'},{role:'system',text:'x'}]});
 assert.deepEqual(c.input,[{role:'user',content:[{type:'input_text',text:'typed'}]},{role:'assistant',content:[{type:'output_text',text:'One God.'}]}]);
 assert.match(c.instructions,/THIS IS THE SAME CONVERSATION/);assert.equal(sessionConfig(env).input,undefined);assert.equal(sessionConfig(env,{mode:'practice',history:[{role:'user',text:'x'}]}).input,undefined);
}
console.log('Typed Jeremiah: one mind with Live, all checks passed. Instructions are',Math.round(sent.instructions.length/4),'tokens or so.');
