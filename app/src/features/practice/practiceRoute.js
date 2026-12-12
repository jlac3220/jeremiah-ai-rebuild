// Practice with Jeremiah is a prototype: reachable only at #practice, and only
// in builds with VITE_PRACTICE_WITH_JEREMIAH=true. Off by default, never on
// the pilot host, and not linked from any lesson.
export function practiceEnabled(env=import.meta.env){return env?.VITE_PRACTICE_WITH_JEREMIAH==='true';}
export function isPracticeRoute(hash=typeof window==='undefined'?'':window.location.hash,env=import.meta.env){
 return practiceEnabled(env)&&String(hash).replace(/^#\/?/,'')==='practice';
}

export function isYoungPracticeRoute(hash=typeof window==='undefined'?'':window.location.hash,env=import.meta.env){
 return practiceEnabled(env)&&String(hash).replace(/^#\/?/,'')==='practice-young';
}
