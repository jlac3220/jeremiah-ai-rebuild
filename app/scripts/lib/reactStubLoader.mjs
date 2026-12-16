// Node module-resolution hook: 'react' resolves to the in-memory hooks runtime.
const target=new URL('./hookRuntime.mjs',import.meta.url).href;
export async function resolve(specifier,context,next){
 if(specifier==='react')return {url:target,shortCircuit:true};
 return next(specifier,context);
}
