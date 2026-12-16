// Minimal in-memory React hooks runtime for offline hook lifecycle tests.
// Supports useState, useRef, useCallback, useMemo, useEffect, useLayoutEffect
// with dependency comparison, re-render on state change, and unmount cleanup.
// It is NOT React: it exists so scripts/test-voice-lifecycle.mjs can drive
// the real useSpeechDictation hook in Node without a DOM or browser.
let current=null;
const changed=(a,b)=>!a||!b||a.length!==b.length||a.some((v,i)=>!Object.is(v,b[i]));
function slot(init){const c=current;const i=c.index++;if(!(i in c.slots))c.slots[i]=init();return c.slots[i];}
export function useState(initial){
 const c=current;
 const s=slot(()=>({value:typeof initial==='function'?initial():initial}));
 if(!s.set)s.set=next=>{const value=typeof next==='function'?next(s.value):next;if(Object.is(value,s.value))return;s.value=value;c.invalidate();};
 return [s.value,s.set];
}
export function useRef(initial){return slot(()=>({current:initial}));}
export function useMemo(factory,deps){const s=slot(()=>({}));if(!('value' in s)||changed(s.deps,deps)){s.value=factory();s.deps=deps;}return s.value;}
export function useCallback(fn,deps){return useMemo(()=>fn,deps);}
export function useEffect(effect,deps){const s=slot(()=>({}));if(!s.ran||changed(s.deps,deps)){s.deps=deps;s.ran=true;current.effects.push(s);s.next=effect;}}
export const useLayoutEffect=useEffect;
export function useId(){return slot(()=>':r'+Math.random().toString(36).slice(2,8)+':');}
const React={useState,useRef,useMemo,useCallback,useEffect,useLayoutEffect,useId};
export default React;

export function renderHook(hook,initialProps){
 const c={slots:{},index:0,effects:[],props:initialProps,result:undefined,dirty:false,rendering:false,mounted:true,renders:0,
  invalidate(){if(!c.mounted)return;c.dirty=true;if(!c.rendering&&!c.queued){c.queued=true;queueMicrotask(()=>{c.queued=false;if(c.dirty&&c.mounted)render();});}}};
 function render(){
  let guard=0;
  do{
   if(++guard>50)throw new Error('render loop');
   c.dirty=false;c.rendering=true;c.index=0;c.effects=[];current=c;
   try{c.result=hook(c.props);}finally{current=null;c.rendering=false;}
   c.renders++;
   const effects=c.effects;c.effects=[];
   for(const s of effects){if(typeof s.cleanup==='function')s.cleanup();s.cleanup=undefined;}
   for(const s of effects){const out=s.next();s.cleanup=typeof out==='function'?out:undefined;}
  }while(c.dirty);
 }
 render();
 return {
  get result(){return c.result;},
  get renders(){return c.renders;},
  rerender(props){c.props={...c.props,...props};render();},
  unmount(){c.mounted=false;for(const s of Object.values(c.slots)){if(typeof s?.cleanup==='function'){s.cleanup();s.cleanup=undefined;}}},
  get mounted(){return c.mounted;},
 };
}
