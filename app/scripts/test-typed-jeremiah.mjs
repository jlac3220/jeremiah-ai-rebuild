// Typed Ask runs on Live's mind. Offline: the provider is a mock, nothing paid runs.
import assert from 'node:assert/strict';
import {answerTyped,misquotes,cleanTurns,typedHold} from '../server/typedJeremiah.mjs';
import {sessionConfig,talkCorpus,checkSpoken} from '../server/liveTalkHandler.mjs';
import {OFTEN,TEACHER_WORDS} from '../server/aprilJeremiah.mjs';
import NOTES from '../server/data/teachingNotes.mjs';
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
// Chat is the teacher the owner wrote in April, on the same model, standards and tools as Live.
const live=sessionConfig(env).delegation.responses,sent=r.sent[0];
{
 const t=sent.instructions,corpus=talkCorpus();
 assert.ok(t.startsWith(TEACHER_WORDS),'his words come first');
 // It stays short. If this fails, cut something; do not raise the limit.
 assert.ok(TEACHER_WORDS.split(/\s+/).length<520);assert.doesNotMatch(TEACHER_WORDS,/["\u201c]/,'no sample lines for him to recite');
 for(const id of corpus.audiences.adult)assert.ok(t.includes(corpus.get(id,'adult').statement.slice(-40)),id);
 assert.match(t,/READ THE ROOM/);assert.match(t,/never say whether anyone is saved or lost/);assert.match(t,/great step toward being born again/);assert.match(t,/988/);assert.match(t,/you are an AI teaching character/);
 for(const n of NOTES){assert.ok(t.includes(n.text),n.id);for(const m of n.text.matchAll(/"([^"]{4,})"(?=[\s,.;:)\-]|$)/g))assert.ok(!checkSpoken(m[0]).issues.includes('quote-not-approved')||/^\s|^Father, Son|^trinity/.test(m[1]),n.id+' quotes the KJV exactly: '+m[1]);}
 assert.ok(!NOTES.some(n=>['oneness-4','spirit-1','questions-2','questions-4','questions-5','living-1','living-2','spirit-4'].includes(n.id)),'the owner said not to use these');assert.match(t,/The standards are your only source of doctrine, always\./);assert.match(t,/they never add to the standards/);
 const keys=t.slice(t.indexOf('KEY VERSES'),t.indexOf('NOTES, a guide to')).split('\n').filter(l=>/: "/.test(l));
 assert.ok(keys.length>=35,'key verses: '+keys.length);for(const ref of OFTEN)assert.ok(keys.some(l=>l.startsWith(ref+': ')),ref);
 for(const l of keys)assert.equal(checkSpoken(l.slice(l.indexOf('"'))).ok,true,l);
}
assert.equal(sent.model,live.model);assert.deepEqual(sent.tools[0],JSON.parse(JSON.stringify(live.tools[0])));assert.equal(sent.store,false);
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
 // A first-timer's real call (Dec 23), both talking at once: each sentence whole.
 let at=0;const t=(l,ms=300)=>({...l,began:at+=ms,ended:at+=200});
 const over=[t(j('Hi! What would you like to talk about')),t(y('Is there')),t(j('?')),t(y(' only one God')),t(j('Right. Yes, there\u2019s only one'),2000),t(y('Is')),t(j(' God.')),t(y(' there')),t(j('Deuteronomy says so.')),t(y(' only a')),t(j('Say it again?'),3000)];
 assert.deepEqual(tidyLines(over).map(m=>m.text),['Hi! What would you like to talk about?','Is there only one God','Right. Yes, there\u2019s only one God.','Is there only a','Deuteronomy says so. Say it again?']);
 assert.deepEqual(tidyLines([y('[sigh ]Everything else'),j('Ok.'),y('[chuckle]'),y('[sob ]I just [unint')]).map(m=>m.text),['Everything else','Ok.','I just'],'sounds are not words');
 // Really cut off: what he says next is its own reply.
 assert.deepEqual(tidyLines([t(j('It was at')),t(y('wait, who was there?')),t(j('Peter was.'),2500)]).map(m=>m.text),['It was at','wait, who was there?','Peter was.']);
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
// The verse under what he said (owner, Dec 23 2026). His own real answers from that morning's call.
{
 const {versesFor,findQuotation}=await import('../server/verseReferences.mjs');
 const read=['Acts 10:24-48','Acts 2:1-13','Acts 19:1-7'];
 assert.deepEqual(versesFor('Cornelius gathers his family. How do they know? \u201cFor they heard them speak with tongues, and magnify God.\u201d That\u2019s the sign.',read),['Acts 10:46']);
 assert.deepEqual(versesFor('They were together. \u201cThey were all filled with the Holy Ghost, and began to speak with other tongues, as the Spirit gave them utterance.\u201d',read),['Acts 2:4']);
 assert.deepEqual(versesFor('The third time is in Ephesus. Paul meets some disciples and asks if they\u2019ve received the Holy Ghost. They know only John\u2019s baptism. They\u2019re baptized in the name of the Lord Jesus. Then Paul lays his hands on them, and they speak with tongues and prophesy. There are about twelve men there.',read),['Acts 19:1-7']);
 assert.deepEqual(versesFor('Hi! What\u2019s on your mind?',read),[]);assert.deepEqual(versesFor('He said "nothing like this is in there at all."',read),[]);
 assert.equal(findQuotation('and there is none other but he',[]),'Mark 12:32');
 assert.equal(findQuotation('The LORD our God is one LORD',['Deuteronomy 6:4-9']),'Deuteronomy 6:4');assert.equal(findQuotation('The LORD our God is one LORD',['Mark 12:28-34']),'Mark 12:29');
 assert.equal(findQuotation('The LORD our God is one LORD',[]),null,'in two places and he read neither: say nothing rather than guess');
 r=await run([call(['NB.12.1.18']),{output:[{type:'function_call',call_id:'c2',name:'read_passage',arguments:'{"reference":"Acts 10:44-48"}'}]},text('How did they know? "For they heard them speak with tongues, and magnify God."')]);
 assert.deepEqual(r.out.verses,['Acts 10:46']);
 const {tidyLines}=await import('../src/features/ask-jeremiah/conversation.js');
 assert.deepEqual(tidyLines([{who:'jeremiah',text:'One ',verses:['Acts 2:4']},{who:'you',text:'ok'},{who:'jeremiah',text:'more.',verses:['Acts 2:4','Acts 10:46']}])[0].verses,['Acts 2:4','Acts 10:46']);
}
console.log('Chat: the April teacher on the standards, all checks passed. Instructions are',Math.round(sent.instructions.length/4),'tokens or so.');
// A call says numbers as words, and he no longer opens every passage he quotes
// (owner's screen, Dec 23 2026: no reference under it, Matthew not tappable).
{
 const {writeReferences}=await import('../src/core/bible/spokenReference.js');const {versesFor}=await import('../server/verseReferences.mjs');
 for(const [a,b] of [['In Matthew twenty-eight, he told','In Matthew 28, he told'],['in Acts chapter two, verse thirty-eight, Peter','in Acts 2:38, Peter'],['First Corinthians fifteen says','1 Corinthians 15 says'],['Psalm one hundred nineteen','Psalm 119'],['in John three, Jesus','in John 3, Jesus'],['Mark two things down','Mark two things down'],['John one hundred','John one hundred'],['the two of them in Acts 2','the two of them in Acts 2'],['twenty-eight people','twenty-eight people']])assert.equal(writeReferences(a),b);
 assert.deepEqual(versesFor('in Matthew twenty-eight, he told the apostles to baptize. That name is Jesus: in Acts 2, Peter told people to be baptized "in the name of Jesus Christ." They were carrying it out.',[]),['Acts 2:38']);
 assert.deepEqual(versesFor('He told them to be baptized "in the name of Jesus Christ."',[]),[],'still never a guess');
 assert.deepEqual(versesFor('Jesus answers with it in Mark twelve: "The Lord our God is one Lord." Moses said it first.',[]),['Mark 12:29']);
}
// Told in his own words, with only the chapter named (a real call, Dec 23).
{
 const {versesFor}=await import('../server/verseReferences.mjs');
 assert.deepEqual(versesFor('A lot of people get that from Romans 10, where Paul says that if you say Jesus is Lord and believe in your heart that God raised him from the dead, you’ll be saved. Acts 2 is next.',['Acts 2:37-41']),['Romans 10:9']);
 assert.deepEqual(versesFor('Acts 2 tells us about three thousand people were baptized in a single day.'),['Acts 2:41']);
 assert.deepEqual(versesFor('In Acts 2 we see it.'),[]);assert.deepEqual(versesFor('It is one God (Deuteronomy 6:4).'),['Deuteronomy 6:4']);
 const {voiceInstructions}=await import('../server/jeremiahMind.mjs');assert.ok(!/Well, now|Acts 19, okay/.test(voiceInstructions('ask')),'no sample fillers for him to recite');
}
