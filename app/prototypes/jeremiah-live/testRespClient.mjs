// Minimal RESP client for the throwaway local redis-server used by the
// real-Lua parity tests (test-redis-store.mjs, test-durable.mjs). Test only.
import net from 'node:net';
export function respClient(port){
 const sock=net.connect(port,'127.0.0.1');let buf=Buffer.alloc(0);const pending=[];
 const parse=(b,i)=>{
  const t=String.fromCharCode(b[i]);const end=b.indexOf('\r\n',i);if(end<0)return null;const line=b.toString('utf8',i+1,end);
  if(t==='+')return [line,end+2];if(t==='-')return [{error:line},end+2];if(t===':')return [Number(line),end+2];
  if(t==='$'){const n=Number(line);if(n<0)return [null,end+2];if(b.length<end+2+n+2)return null;return [b.toString('utf8',end+2,end+2+n),end+4+n];}
  if(t==='*'){const n=Number(line);if(n<0)return [null,end+2];let p=end+2;const out=[];for(let k=0;k<n;k++){const r=parse(b,p);if(!r)return null;out.push(r[0]);p=r[1];}return [out,p];}
  throw new Error('bad resp');
 };
 sock.on('data',d=>{buf=Buffer.concat([buf,d]);for(;;){if(!buf.length||!pending.length)break;const r=parse(buf,0);if(!r)break;buf=buf.subarray(r[1]);pending.shift()(r[0]);}});
 const cmd=args=>new Promise(res=>{pending.push(res);sock.write('*'+args.length+'\r\n'+args.map(a=>{const s=String(a);return '$'+Buffer.byteLength(s)+'\r\n'+s+'\r\n';}).join(''));});
 return {ready:new Promise((res,rej)=>{sock.once('connect',res);sock.once('error',rej);}),cmd,close:()=>sock.destroy()};
}
