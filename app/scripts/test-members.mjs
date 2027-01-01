// People the owner invites: one link lets in one person, their minutes are their own, and
// nothing of the owner's opens for them.
import assert from 'node:assert/strict';
import {ADMIN_ACCOUNTS,MEMBER_LIMITS,accountOf,adminTag,handleMembers,memberStore,verifyMember} from '../server/members.mjs';
import {createLiveMinutes} from '../server/liveMinutes.mjs';
import {handleLiveTalk} from '../server/liveTalkHandler.mjs';
import {handleAskJeremiah} from '../server/askJeremiahHandler.mjs';
import {VOICE_PREVIEW_OPT_IN} from '../prototypes/jeremiah-live/voice/voicePreviewGate.mjs';
import {verifyOwnerPasskeySession} from '../server/ownerPasskey.mjs';
import {inviteLink,inviteText,splitLink,vercelPass} from '../src/features/live/inviteLink.js';
import {fakeRedis} from './liveMinutesRedis.mjs';
const B='codex/jeremiah-iphone-trial',env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:B,JEREMIAH_LIVE_VOICE_PREVIEW:VOICE_PREVIEW_OPT_IN,JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH:B,JEREMIAH_LIVE_VOICE_BUDGET_CENTS:'300',JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS:'600',JEREMIAH_OPENAI_MODEL_FAST:'gpt-6-luna',OPENAI_API_KEY:'k'};
let t=Date.parse('2026-12-28T18:00:00Z');const now=()=>t;
const evalFn=fakeRedis(),store=memberStore(evalFn),minutes=createLiveMinutes({evalFn,now});
const ANNA='11111111-1111-4111-8111-111111111111',BOB='22222222-2222-4222-8222-222222222222';
const account=async token=>({anna:ANNA,bob:BOB})[token]||null;
const call=async(handler,action,{body={},cookie='',headers={},...opts}={})=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;},getHeader(k){return this.headers[k];},end(x){this.body=JSON.parse(x);}};
 await handler({method:'POST',url:'/api/jeremiah/live-voice?action='+action,headers:{host:'x.vercel.app',cookie,...headers},body},res,{env,...opts});return res;};
const door=(action,body,owner=false,more={})=>call(handleMembers,'members-'+action,{body,store,minutes,account,now,isOwner:async()=>owner,...more});
for(const a of ['list','invite','change','remove'])assert.equal((await door(a,{name:'X',minutes:5,id:ANNA})).body.reason,'owner-only',a);
assert.equal((await door('invite',{name:'X',minutes:5},true,{env:{...env,VERCEL_ENV:'production'}})).statusCode,404,'only where Live is on');
assert.equal((await door('invite',{name:'X',minutes:5},true,{headers:{origin:'https://evil.example'}})).statusCode,403);
for(const bad of [{name:'',minutes:5},{name:'A',minutes:601},{name:'A',minutes:-1},{name:'A',minutes:'5'}])assert.equal((await door('invite',bad,true)).statusCode,400);
const made=(await door('invite',{name:' Anna  <b>',minutes:5},true)).body;assert.match(made.code,/^[\w-]{24}$/);
let list=(await door('list',{},true)).body;assert.equal(list.waiting[0].name,'Anna b');assert.ok(!JSON.stringify(list).includes(made.code),'the code is never kept');
assert.equal((await door('in',{token:'nobody',code:made.code,adult:true})).body.reason,'sign-in');
assert.equal((await door('in',{token:'anna'})).body.reason,'not-invited');
assert.equal((await door('in',{token:'anna',code:made.code})).body.reason,'adult');
assert.equal((await door('in',{token:'anna',code:'x'.repeat(24),adult:true})).body.reason,'invitation');
const r=await door('in',{token:'anna',code:made.code,adult:true});assert.deepEqual(r.body,{ok:true,member:{name:'Anna b',minutes:5}});
assert.match(r.headers['Set-Cookie'],/^jeremiah_member=.+; HttpOnly; Secure; SameSite=Strict; Path=\/api\/jeremiah; /);
const cookie=r.headers['Set-Cookie'].split(';')[0];
assert.equal((await door('in',{token:'bob',code:made.code,adult:true})).body.reason,'invitation','one link, one person');
assert.equal((await door('in',{token:'anna',code:made.code})).statusCode,200,'the same link brings her back');
const who=(c,e=env)=>verifyMember({headers:{host:'x.vercel.app',cookie:c}},{env:e,store,now:t});
assert.equal((await who(cookie)).id,ANNA);assert.equal(await who(cookie+'x'),null);assert.equal(await who(''),null);assert.equal(await who(cookie,{...env,VERCEL_ENV:'production'}),null);
{const [v,sig]=cookie.split('=')[1].split('.'),forged=Buffer.from(JSON.stringify({id:BOB,exp:t+1e9})).toString('base64url');assert.equal(await who('jeremiah_member='+forged+'.'+sig),null);assert.ok(v);}
assert.equal(await verifyMember({headers:{cookie}},{env,store,now:t+(MEMBER_LIMITS.sessionDays*86400+1)*1000}),null,'runs out');
assert.equal(await verifyMember({headers:{cookie}},{env,store:{secret:async()=>{throw new Error('down');}},now:t}),null,'storage down lets nobody in');
// Her calls: her own five minutes, her own name, and none of the owner's doors.
let sent=0,opts;const talk=(action,body={},c=cookie)=>call(handleLiveTalk,action,{body,cookie:c,store:{get:async()=>null},isOwnerReq:()=>false,member:req=>verifyMember(req,{env,store,now:t}),minutes,background:p=>p?.catch?.(()=>{}),reserve:async()=>{},lessonReserve:async()=>{},coaching:{list:async()=>[]},Socket:class{},
 service:async(_q,_s,_n,work,o)=>{opts=o;await work();},fetcher:async()=>{sent++;return {ok:true,status:200,json:async()=>({session:{id:'live_'+sent},transport:{sdp:'v=0'}})};}});
const sdp='v=0\r\nm=audio 9\r\nm=application 9\r\n';
assert.equal((await talk('talk-session',{sdp},'')).body.reason,'owner-only');assert.equal(sent,0);
let s=await talk('talk-session',{sdp});assert.equal(s.statusCode,200,JSON.stringify(s.body));assert.equal(s.body.secondsLeft,300);assert.equal(opts.verifiedOwner.id,ANNA);assert.ok(opts.verifiedOwner.secret.length>=32);
t+=180000;assert.equal((await talk('talk-extend',{sessionId:'live_1'})).body.secondsLeft,120);
t+=120000;await talk('talk-end',{sessionId:'live_1'});
let m=(await talk('talk-minutes')).body;assert.deepEqual([m.seconds,m.limit],[300,300]);
s=await talk('talk-session',{sdp});assert.deepEqual([s.statusCode,s.body.reason],[429,'minutes'],'her time is used up');
assert.equal((await minutes.used('owner')).seconds,0,'never on the owner’s count');
for(const a of ['talk-feedback-list','talk-feedback-remove'])assert.equal((await talk(a)).statusCode,403,a);
list=(await door('list',{},true)).body;assert.deepEqual([list.people[0].used,list.waiting.length],[5,0]);
assert.equal((await door('change',{id:ANNA,minutes:10},true)).statusCode,200);assert.equal((await talk('talk-session',{sdp})).body.secondsLeft,300);
// Typed questions, without coaching.
{let saw;const res=await call((q,x,o)=>handleAskJeremiah({...q,url:'/api/jeremiah/ask'},x,o),'',{body:{question:'Hi'},cookie,store:{get:async()=>null},member:req=>verifyMember(req,{env,store,now:t}),budget:async()=>{},service:async(_q,_s,_n,work,o)=>{opts=o;await work();},answer:async(_b,o)=>{saw=o.owner;return {answer:'Hey.'};}});
 assert.equal(res.body.answer,'Hey.');assert.equal(saw,false);assert.equal(opts.verifiedOwner.id,ANNA);assert.equal(typeof opts.verifiedOwner.reserve,'function');}
// Taken off: at once, everywhere.
await door('remove',{id:ANNA},true);assert.equal(await who(cookie),null);assert.equal((await talk('talk-extend',{sessionId:'live_2'})).statusCode,403);assert.equal((await door('in',{token:'anna'})).body.reason,'not-invited');
// An old link.
const old=(await door('invite',{name:'Bob',minutes:5},true)).body;t+=(MEMBER_LIMITS.inviteDays+1)*86400000;assert.equal((await door('in',{token:'bob',code:old.code,adult:true})).body.reason,'invitation');
// The owner's own account: in without an invitation, and the owner everywhere. Nobody else is.
{const BOSS='33333333-3333-4333-8333-333333333333',admins=[adminTag(BOSS)],acct=async()=>BOSS;
 const r=await door('in',{token:'x'},false,{admins,account:acct});assert.deepEqual(r.body.member,{name:'',minutes:0,admin:true});
 const c=r.headers['Set-Cookie'].split(';')[0],asks=(cookie,a)=>verifyOwnerPasskeySession({headers:{host:'x.vercel.app',cookie}},{env,store:{get:async()=>null},now:t,member:(q,o)=>verifyMember(q,{...o,store,admins:a})});
 const boss=await asks(c,admins);assert.equal(boss.owner,true);assert.ok(boss.secret.length>=32);
 assert.equal((await asks(c,ADMIN_ACCOUNTS)).owner,false,'only the listed account');assert.equal((await asks(c+'x',admins)).owner,false);assert.equal((await asks('',admins)).owner,false);
 await store.invite('q'.repeat(40),{name:'Kim',minutes:5,made:t,ends:t+1e6});await store.join('q'.repeat(40),BOB,t);
 const kim=(await door('in',{token:'bob'})).headers['Set-Cookie'].split(';')[0];assert.equal((await who(kim)).id,BOB);assert.equal((await asks(kim,admins)).owner,false,'an invited person is never the owner');}
// Whose sign-in it is comes from the accounts service.
const u=(status,body)=>async(url,o)=>{assert.match(url,/\/auth\/v1\/user$/);assert.equal(o.headers.Authorization,'Bearer '+'a'.repeat(30));return {ok:status===200,status,json:async()=>body};},tok='a'.repeat(30);
assert.equal(await accountOf(tok,u(200,{id:ANNA})),ANNA);assert.equal(await accountOf(tok,u(401,{})),null);assert.equal(await accountOf(tok,u(200,{id:ANNA,is_anonymous:true})),null);assert.equal(await accountOf('no'),null);await assert.rejects(accountOf(tok,u(500,{})));
// A name he typed can be fixed, and nothing else moves (owner, Dec 31 2026).
{
 const w='e'.repeat(40);await store.invite(w,{name:'Jon',minutes:7,made:t,ends:t+1e6});
 assert.deepEqual((await door('change',{id:w,name:' John  <i>'},true)).body,{ok:true,name:'John i'});
 const i=(await store.invites()).find(x=>x.id===w);assert.equal(i.name,'John i');assert.equal(i.minutes,7);assert.equal(i.ends,t+1e6,'the same link keeps working');
 const id='33333333-3333-4333-8333-333333333333';assert.equal(await store.join(w,id,t),1);
 assert.equal((await door('change',{id,name:'Johnny'},true)).statusCode,200);assert.equal((await store.find(id)).name,'Johnny');assert.equal((await store.find(id)).minutes,7);
 assert.equal((await door('change',{id,minutes:9},true)).statusCode,200);assert.equal((await store.find(id)).name,'Johnny','minutes leave the name');assert.equal((await store.find(id)).minutes,9);
 for(const bad of [{id},{id,name:' '},{id,name:5},{id,name:'A',minutes:'5'}])assert.equal((await door('change',bad,true)).body.reason,'details');
 assert.equal((await door('change',{id,name:'X'})).body.reason,'owner-only');assert.equal((await door('change',{id:'d'.repeat(40),name:'X'},true)).body.reason,'gone');
 await store.remove(id);
}
// The link.
assert.equal(vercelPass('https://x.vercel.app/?_vercel_share=abc','x.vercel.app'),'abc');assert.equal(vercelPass('https://y.vercel.app/?_vercel_share=abc','x.vercel.app'),'');assert.equal(vercelPass('nope','x'),'');
assert.equal(inviteLink('https://x.vercel.app','CODE','abc'),'https://x.vercel.app/?_vercel_share=abc#join=CODE');
{const l=inviteLink('https://x.vercel.app','C'.repeat(24),'abc'),t=inviteText('Ruth',30,l),n=inviteText('Ruth',30,l,'new');for(const x of [t,n])assert.ok(x.includes('Ruth')&&x.includes('30 minutes')&&x.endsWith('\n\n'+l),'the link comes last, on its own');
 assert.deepEqual(splitLink(t+'\n',l),{text:t.slice(0,-l.length-2),url:l});assert.deepEqual(splitLink(t+' Amen',l),{text:t+' Amen'});
 const fs=await import('node:fs'),dir=new URL('../public/bible/',import.meta.url),read=f=>JSON.parse(fs.readFileSync(new URL(f,dir),'utf8')),{bibleWords,notKjv}=await import('../src/core/ask/commonAnswers.js'),bible=bibleWords(read('manifest.json').chunks.flatMap(read));
 const card=fs.readFileSync(new URL('../src/features/live/inviteCard.js',import.meta.url),'utf8'),onCard=[...card.matchAll(/line\('(“For|children|as many)([^']*)'/g)].map(m=>m[1]+m[2]).join(' ');
 for(const x of [t,n,onCard]){assert.match(x,/“For the promise/);assert.deepEqual(notKjv(x,bible),[],'word for word');}}
{const {JOHN_3_5,wordsLit}=await import('../src/account/johnThreeFive.js'),fs=await import('node:fs'),read=f=>JSON.parse(fs.readFileSync(new URL('../public/bible/'+f,import.meta.url),'utf8')),john=read('manifest.json').chunks.flatMap(read).find(b=>b.name==='John'||b.book==='John');assert.equal(JOHN_3_5.join(' '),john.chapters[2][4]);assert.equal(wordsLit(0),1);assert.equal(wordsLit(8),JOHN_3_5.length);}
{const fs=await import('node:fs'),html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8'),pic=html.match(/og:image" content="([^"]+)"/)[1];
 assert.match(pic,/^https:\/\/raw\.githubusercontent\.com\/jlac3220\/jeremiah-ai-rebuild\/[0-9a-f]{40}\/app\/public\/welcome\/invited\.jpg$/,'a phone can fetch the picture without Vercel’s login');}
console.log('People: ok');process.exit(0); // the watches on her test calls are still waiting
