// Opens a public web address someone pasted, and nothing else: no private or
// internal addresses (checked at the moment of connecting, after every redirect),
// http(s) on its usual port only, and never more than asked for.
import http from 'node:http';
import https from 'node:https';
import {lookup as dnsLookup} from 'node:dns';
import {isIP} from 'node:net';

const fail=(reason,status=422)=>Object.assign(new Error(reason),{reason,status});
export function privateAddress(ip){
 const v=isIP(ip);
 if(v===4){const [a,b,c]=ip.split('.').map(Number);return a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<32||a===192&&(b===168||b===0&&(c===0||c===2))||a===100&&b>=64&&b<128||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113;}
 if(v===6){const s=ip.toLowerCase();const m=s.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);if(m)return privateAddress(m[1]);return !/^[23]/.test(s)||/^(2001:db8|2002:|2001:0?:)/.test(s);}
 return true;
}
export function publicUrl(input){
 let u;try{u=new URL(String(input).trim());}catch{throw fail('link');}
 const host=u.hostname.replace(/^\[|\]$/g,'');
 if(!['http:','https:'].includes(u.protocol)||u.port||u.username||u.password||!host.includes('.')&&!isIP(host)||/\.(local|internal|localhost|home|lan)$/i.test(host)||isIP(host)&&privateAddress(host))throw fail('link');
 return u;
}
const guarded=(host,options,done)=>dnsLookup(host,{...options,all:true},(e,list)=>{
 if(e){done(e);return;}
 if(!list.length||list.some(a=>privateAddress(a.address))){done(fail('link'));return;}
 if(options.all)done(null,list);else done(null,list[0].address,list[0].family);
});
const AGENT='Mozilla/5.0 (compatible; JeremiahStudy/1.0)';
const once=(u,headers,ms)=>new Promise((resolve,reject)=>{
 const r=(u.protocol==='http:'?http:https).request(u,{headers:{'User-Agent':AGENT,Accept:'*/*','Accept-Encoding':'identity',...headers},lookup:guarded},resolve);
 r.setTimeout(ms,()=>r.destroy(fail('slow',504)));r.on('error',e=>reject(e.reason?e:fail('unreachable',502)));r.end();
});
// -> {status, headers, url, body: Node stream}
export async function openPublic(input,{headers={},ms=20_000,hops=8,request=once}={}){
 let u=publicUrl(input);
 for(let i=0;i<=hops;i++){
  const res=await request(u,headers,ms);
  if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){res.resume?.();u=publicUrl(new URL(res.headers.location,u).href);continue;}
  return {status:res.statusCode,headers:res.headers,url:u.href,body:res};
 }
 throw fail('unreachable',502);
}
export async function readText(input,{max=3_000_000,open=openPublic}={}){
 const r=await open(input);
 if(r.status!==200){r.body.destroy?.();throw fail(r.status===401||r.status===403?'blocked':r.status===404?'gone':'unreachable');}
 const type=String(r.headers['content-type']||'').toLowerCase();
 if(/^(audio|video|image)\//.test(type)||type.includes('octet-stream')||type.includes('pdf')){r.body.destroy?.();return {type,url:r.url,text:''};}
 const parts=[];let n=0;
 for await(const c of r.body){parts.push(c);n+=c.length;if(n>=max)break;}
 r.body.destroy?.();
 const charset=(type.match(/charset=["']?([\w-]+)/)||[])[1]||'utf-8';let d;try{d=new TextDecoder(charset);}catch{d=new TextDecoder();}
 return {type,url:r.url,text:d.decode(Buffer.concat(parts).subarray(0,max))};
}
// Bytes from..to (inclusive), even from a server that ignores ranges. -> {data, size}
export async function readRange(input,from,to,{open=openPublic}={}){
 const r=await open(input,{headers:{Range:`bytes=${from}-${to}`},ms:45_000});
 if(r.status!==206&&r.status!==200){r.body.destroy?.();throw fail(r.status===401||r.status===403?'blocked':r.status===416?'range':'unreachable');}
 const whole=r.status===200,size=whole?Number(r.headers['content-length'])||0:Number(String(r.headers['content-range']||'').split('/')[1])||0;
 const want=to-from+1,parts=[];let skip=whole?from:0,n=0;
 for await(let c of r.body){
  if(skip){if(c.length<=skip){skip-=c.length;continue;}c=c.subarray(skip);skip=0;}
  parts.push(c);n+=c.length;if(n>=want)break;
 }
 r.body.destroy?.();
 return {data:Buffer.concat(parts).subarray(0,want),size};
}
