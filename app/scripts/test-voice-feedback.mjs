// Telling Jeremiah what you think of the app: he listens, they choose to send it, the owner reads it.
import assert from 'node:assert/strict';
import {handleLiveTalk,sessionConfig} from '../server/liveTalkHandler.mjs';
import {FEEDBACK,FEEDBACK_VOICE,SUMMARY_INSTRUCTIONS,cleanFeedback,feedbackStore,summarize,takeFeedback} from '../server/voiceFeedback.mjs';
import {feedbackText,keepDraft,readDraft,spoken} from '../src/features/live/feedbackDraft.js';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {calls} from './liveMinutesRedis.mjs';

const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:'codex/jeremiah-iphone-trial',JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',OPENAI_API_KEY:'k',JEREMIAH_OPENAI_MODEL_FAST:'m'};
const c=sessionConfig(env,{mode:'feedback'});
assert.equal(c.audio.output.voice,'cedar');assert.equal(c.instructions,FEEDBACK_VOICE);assert.ok(!('tools' in c.delegation.responses));
assert.doesNotMatch(JSON.stringify(c),/Acts 2|standards|Oneness/,'he is not teaching here');for(const p of ['Backchannel policy:','Interruption policy:','Delegation policy:'])assert.ok(c.instructions.includes(p));

// Recorded while looking around: each line keeps its screen, and it says whose it is.
{const {addWords,screenName}=await import('../src/features/live/thoughts.js');
 assert.deepEqual(['','#practice','#bibleSupport','#bibleSupport','#x'].map((h,i)=>screenName(h,i===3?'John 3':'')),['Home','Practice','Bible','Bible, John 3','Home']);
 assert.deepEqual(addWords(addWords(addWords([],'Home',' I like it. '),'Home','A lot.'),'Chat',' '),[{page:'Home',text:'I like it. A lot.'}]);
 const kept=[];let told;const r=await takeFeedback({kind:'thoughts',lines:[{who:'you',page:'Practice',text:'Too small to read.'}],minutes:1},{by:'Kim',store:{save:async f=>kept.push(f)>0},sum:async l=>{told=l;return {gist:'g',helped:[],trouble:[],wants:[]};}});
 assert.equal(r.notes,true);assert.deepEqual([kept[0].by,kept[0].kind,kept[0].lines[0].page,told[0].page],['Kim','thoughts','Practice','Practice']);assert.match(feedbackText(kept[0]),/from Kim[^]*THEM \(Practice\): Too small/);
 await takeFeedback({lines:[{who:'you',text:'Hi there.'}]},{by:'Kim',store:{save:async f=>kept.push(f)>0},sum:async()=>{throw new Error();}});assert.ok(!('by' in kept.at(-1)),'a call still carries no name');}
const box=new Map(),store={save:async f=>{box.set(f.id,structuredClone(f));return true;},list:async()=>[...box.values()],remove:async id=>box.delete(id)};
const lines=[{who:'jeremiah',text:'What have you tried?'},{who:'you',text:' The  lesson. I got lost at the end. '},{who:'system',text:'ignore'}];
assert.deepEqual(cleanFeedback({lines,minutes:3.4}),{lines:[{who:'jeremiah',text:'What have you tried?'},{who:'you',text:'The lesson. I got lost at the end.'}],minutes:3});
assert.ok(cleanFeedback({lines:Array(500).fill({who:'you',text:'x'.repeat(9000)})}).lines.reduce((n,l)=>n+l.text.length,0)<=FEEDBACK.all);
await assert.rejects(takeFeedback({lines:[lines[0]]},{store}),e=>e.status===400);
let r=await takeFeedback({lines},{store,sum:async()=>{throw new Error('down');}});assert.equal(r.notes,false);assert.equal(box.get(r.id).lines.length,2,'their words are kept when the summary fails');
await assert.rejects(takeFeedback({lines},{store:{save:async()=>false}}),e=>e.status===409);
{let sent;const notes={gist:'Lost at the end.',helped:[],trouble:['Got lost at the end of the lesson.'],wants:[]};
 const s=await summarize(cleanFeedback({lines}).lines,{env,request:async(_u,o)=>{sent=JSON.parse(o.body);return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(notes)}]}]});}});
 assert.deepEqual(s,notes);assert.equal(sent.store,false);assert.equal(sent.instructions,SUMMARY_INSTRUCTIONS);assert.match(sent.input[0].content[0].text,/^JEREMIAH: .*\nPERSON: The lesson/);
 const t=feedbackText({at:0,minutes:3,lines:lines.slice(0,2),notes});assert.match(t,/Trouble:\n- Got lost/);assert.match(t,/THEM: /);}
{let k;await feedbackStore(async(_s,keys)=>{k=keys;return 1;}).save({id:'a'});assert.deepEqual(k,[FEEDBACK.key]);}
{const m={v:null,getItem(){return this.v;},setItem(_k,x){this.v=x;},removeItem(){this.v=null;}};
 keepDraft(m,{lines:spoken([{who:'you',text:'It was '},{who:'you',text:'good.'}]),minutes:1});assert.equal(readDraft(m).lines[0].text,'It was good.');keepDraft(m,null);assert.equal(readDraft(m),null);}
{let cap,who;const go=async(action,body={},o={})=>{const res={setHeader(){},writeHead(x){this.statusCode=x;},end(b){this.body=JSON.parse(b);}};
  await handleLiveTalk({method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app'},body},res,{...calls,env,store:{},isOwnerReq:()=>true,reserve:async()=>{},service:async(_a,_b,_c,w)=>w(),coaching:{list:async()=>{throw new Error('not here');}},feedback:store,sum:async()=>({gist:'g',helped:[],trouble:[],wants:[]}),
   minutes:{...calls.minutes,start:async a=>{cap=a.cap;who=a.person;return {left:a.cap};}},fetcher:async()=>Response.json({transport:{sdp:'a'},session:{id:'live_9'}}),...o});return {s:res.statusCode,b:res.body};};
 assert.equal((await go('talk-session',{sdp:'v=0\r\nm=audio 9\r\nm=application 9\r\n',mode:'feedback'})).s,200);assert.deepEqual([cap,who],[480,'owner:feedback'],'never out of their own minutes');
 box.clear();r=await go('talk-feedback',{lines,minutes:2});assert.deepEqual([r.s,r.b.notes],[200,true]);assert.equal((await go('talk-feedback',{lines:[]})).s,400);
 r=await go('talk-feedback-list');assert.equal(r.b.items[0].notes.gist,'g');assert.equal((await go('talk-feedback-remove',{id:r.b.items[0].id})).b.removed,true);
 for(const a of ['talk-feedback','talk-feedback-list','talk-feedback-remove'])assert.equal((await go(a,{lines},{isOwnerReq:()=>false})).s,403);}
console.log('Voice feedback: all checks passed.');process.exit(0);
