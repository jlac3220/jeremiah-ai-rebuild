// A stand-in Redis that runs the real Lua scripts, for tests only.
import fengari from 'fengari';
const {lua,lauxlib,lualib,to_luastring:L,to_jsstring:J}=fengari;
export function fakeRedis(){
 const db=new Map(),h=k=>db.get(k)||db.set(k,new Map()).get(k);
 const cmd={HGETALL:k=>[...(db.get(k)||[])].flat(),HDEL:(k,f)=>db.get(k)?.delete(f)?1:0,HLEN:k=>db.get(k)?.size||0,GET:k=>db.get(k)??false,INCRBY:(k,n)=>{const v=Number(db.get(k)||0)+Number(n);db.set(k,String(v));return v;},SET:(k,v,nx)=>{if(nx==='NX'&&db.has(k))return false;db.set(k,v);return 'OK';},
  HGET:(k,f)=>db.get(k)?.get(f)??false,HMGET:(k,...f)=>f.map(x=>db.get(k)?.get(x)??false),EXPIRE:()=>1,
  HSET:(k,...a)=>{for(let i=0;i<a.length;i+=2)h(k).set(a[i],a[i+1]);return 1;},HINCRBY:(k,f,n)=>{const v=Number(h(k).get(f)||0)+Number(n);if(!Number.isInteger(v))throw new Error('not an integer');h(k).set(f,String(v));return v;}};
 return async function evalFn(script,keys,args){
  const S=lauxlib.luaL_newstate();lualib.luaL_openlibs(S);
  const push=v=>{if(Array.isArray(v)){lua.lua_newtable(S);v.forEach((x,i)=>{push(x);lua.lua_rawseti(S,-2,i+1);});}else if(v===false)lua.lua_pushboolean(S,0);else if(typeof v==='number')lua.lua_pushinteger(S,v);else lua.lua_pushstring(S,L(String(v)));};
  const text=i=>{const n=lua.lua_tonumber(S,i);return lua.lua_type(S,i)===lua.LUA_TNUMBER?String(Math.trunc(n)===n?Math.trunc(n):n):J(lua.lua_tostring(S,i));};
  push(keys);lua.lua_setglobal(S,L('KEYS'));push(args.map(String));lua.lua_setglobal(S,L('ARGV'));
  lua.lua_newtable(S);lua.lua_pushcfunction(S,()=>{const a=[];for(let i=1;i<=lua.lua_gettop(S);i++)a.push(text(i));push(cmd[a[0]](...a.slice(1)));return 1;});lua.lua_setfield(S,-2,L('call'));lua.lua_setglobal(S,L('redis'));
  // cjson, for flat objects of text and numbers.
  lua.lua_newtable(S);
  lua.lua_pushcfunction(S,()=>{const o=JSON.parse(text(1));lua.lua_newtable(S);for(const [k,v] of Object.entries(o)){if(typeof v==='number')lua.lua_pushnumber(S,v);else push(v);lua.lua_setfield(S,-2,L(k));}return 1;});lua.lua_setfield(S,-2,L('decode'));
  lua.lua_pushcfunction(S,()=>{const o={};lua.lua_pushnil(S);while(lua.lua_next(S,1)){const n=lua.lua_type(S,-1)===lua.LUA_TNUMBER;o[J(lua.lua_tostring(S,-2))]=n?Number(text(lua.lua_gettop(S))):text(lua.lua_gettop(S));lua.lua_pop(S,1);}push(JSON.stringify(o));return 1;});lua.lua_setfield(S,-2,L('encode'));
  lua.lua_setglobal(S,L('cjson'));
  if(lauxlib.luaL_dostring(S,L(script)))throw new Error(J(lua.lua_tostring(S,-1)));
  const out=i=>{if(lua.lua_type(S,i)===lua.LUA_TNUMBER)return Math.trunc(lua.lua_tonumber(S,i));if(lua.lua_type(S,i)!==lua.LUA_TTABLE)return J(lua.lua_tostring(S,i));const r=[];for(let k=1;;k++){lua.lua_rawgeti(S,i,k);if(lua.lua_type(S,-1)===lua.LUA_TNIL)break;r.push(out(lua.lua_gettop(S)));lua.lua_pop(S,1);}return r;};
  return out(lua.lua_gettop(S));
 };
}
// For tests about something else: every call has time, and nothing is watched.
export const plentyOfTime={start:async({cap})=>({left:cap}),giveBack:async()=>{},open:async()=>0,more:async()=>({ok:true,left:600,ends:0}),end:async()=>({ok:true,seconds:0}),used:async()=>({seconds:0,calls:0})};
export const calls={minutes:plentyOfTime,background:p=>p.catch(()=>{})};
