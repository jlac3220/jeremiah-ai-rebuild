// Runs the owner-passkey Lua scripts (server/ownerPasskey.mjs) against a REAL
// local Redis, so the atomic stage / activate / compare-and-set / revoke
// semantics are proven on Redis itself, not only on the in-memory twin.
// Offline: a throwaway redis-server on localhost; no provider, no network.
// Skips (exit 0, with a notice) where redis-server is not installed.
//   node scripts/test-owner-passkey-redis.mjs
import assert from 'node:assert/strict';
import net from 'node:net';
import {spawn,spawnSync} from 'node:child_process';
import {redisPasskeyStore} from '../server/ownerPasskey.mjs';

if(spawnSync('redis-server',['--version']).status!==0){console.log('SKIP owner passkey Redis checks: redis-server not installed');process.exit(0);}
const port=20000+Math.floor(Math.random()*20000);
const srv=spawn('redis-server',['--port',String(port),'--save','','--appendonly','no'],{stdio:'ignore'});
const done=()=>srv.kill();
try{
 let sock;for(let i=0;i<50&&!sock;i++){sock=await new Promise(r=>{const s=net.connect(port,'127.0.0.1',()=>r(s));s.on('error',()=>r(null));});if(!sock)await new Promise(r=>setTimeout(r,100));}
 assert.ok(sock,'redis started');
 // Minimal RESP2 client, one command at a time.
 let buf=Buffer.alloc(0),waiting=null;
 sock.on('data',d=>{buf=Buffer.concat([buf,d]);if(waiting)waiting();});
 const parse=()=>{let o=0;const line=()=>{const i=buf.indexOf('\r\n',o);if(i<0)throw 0;const l=buf.subarray(o,i).toString();o=i+2;return l;};
  const item=()=>{const l=line(),t=l[0],v=l.slice(1);
   if(t==='+')return v;if(t==='-')return new Error(v);if(t===':')return Number(v);
   if(t==='$'){const n=Number(v);if(n<0)return null;if(buf.length<o+n+2)throw 0;const s=buf.subarray(o,o+n).toString();o+=n+2;return s;}
   if(t==='*'){const n=Number(v);if(n<0)return null;const a=[];for(let i=0;i<n;i++)a.push(item());return a;}
   throw new Error('resp');};
  const v=item();buf=buf.subarray(o);return v;};
 const cmd=(...args)=>new Promise((res,rej)=>{
  waiting=()=>{try{const v=parse();waiting=null;v instanceof Error?rej(v):res(v);}catch(e){if(e!==0){waiting=null;rej(e);}}};
  sock.write('*'+args.length+'\r\n'+args.map(a=>{const b=Buffer.from(String(a));return '$'+b.length+'\r\n'+b+'\r\n';}).join(''));
 });
 const evalFn=(script,keys,args)=>cmd('EVAL',script,keys.length,...keys,...args);
 const st=redisPasskeyStore(evalFn);
 const K='{jeremiah-pilot-v1}:t:';const rec=(id,n=0)=>JSON.stringify({id,alg:-7,jwk:{kty:'EC',crv:'P-256',x:'a/b',y:'c'},fp:'f'.repeat(32),signCount:n});
 let n=0;const ok=m=>{n++;console.log('ok',n,m);};

 assert.equal(await st.stagePending(K+'p1',K+'cnt',rec('A'),60,2),1);
 assert.equal(await st.stagePending(K+'p1',K+'cnt',rec('A'),60,2),2);
 assert.equal(await st.stagePending(K+'p2',K+'cnt',rec('B'),60,2),0,'over the limit');
 assert.ok(Number(await cmd('TTL',K+'p1'))>0&&Number(await cmd('TTL',K+'cnt'))>0,'pending and counter expire');
 ok('stage: NX, TTL, per-day limit');

 assert.equal(await st.activate(K+'cred',K+'nope',K+'rev'),0,'nothing staged');
 assert.equal(await st.activate(K+'cred',K+'p1',K+'rev'),1);
 assert.equal(await cmd('EXISTS',K+'p1'),0);assert.equal(JSON.parse(await st.get(K+'cred')).id,'A');
 await st.stagePending(K+'p3',K+'cnt2',rec('C'),60,5);
 assert.equal(await st.activate(K+'cred',K+'p3',K+'rev'),0,'never replaces an active credential');
 ok('activate: promotes once, consumes the pending key, never overwrites');

 assert.equal(await st.bumpCount(K+'cred','A',5),1);assert.equal(JSON.parse(await st.get(K+'cred')).signCount,5);
 assert.equal(await st.bumpCount(K+'cred','A',5),-1,'non-increasing counter');
 assert.equal(await st.bumpCount(K+'cred','A',4),-1);
 assert.equal(await st.bumpCount(K+'cred','Z',9),0,'different credential');
 const kept=JSON.parse(await st.get(K+'cred'));assert.equal(kept.jwk.x,'a/b');assert.equal(kept.signCount,5);
 ok('bumpCount: compare-and-set on id, strictly increasing, record preserved through cjson');

 assert.equal(await st.revoke(K+'cred',K+'rev','Z','t'),0,'only the named credential');
 assert.equal(await st.revoke(K+'cred',K+'rev','A','t'),1);
 assert.equal(await cmd('EXISTS',K+'cred'),0);assert.equal(await cmd('GET',K+'rev'),'t');
 assert.equal(await st.bumpCount(K+'cred','A',6),0,'a racing login cannot write a revoked credential back');
 assert.equal(await cmd('EXISTS',K+'cred'),0);
 await st.stagePending(K+'p4',K+'cnt3',rec('A'),60,5);
 assert.equal(await st.activate(K+'cred',K+'p4',K+'rev'),0,'tombstoned fingerprint never re-activates');
 ok('revoke: tombstone + delete atomically; no resurrection by login or re-approval');

 // Both counter values: zero-counter authenticators (many platform passkeys) stay valid.
 await cmd('SET',K+'z',rec('Q',0));assert.equal(await st.bumpCount(K+'z','Q',0),1);
 ok('zero sign counters accepted (platform passkeys)');
 sock.end();console.log(`owner passkey Redis: ${n} checks passed`);
}finally{done();}
