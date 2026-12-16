// Client view of the server's Live surfaces (#81 7412625248). Display only:
// the server decides (prototypes/jeremiah-live/safety/surfaceContext.mjs).
// Does the server's free status report offer Live for this surface?
export function surfaceOffered(status,surface){
 const s=status?.surfaces;const kind=surface?.kind||'ask';
 if(!s)return kind==='ask';
 if(kind==='ask')return s.ask?.available===true;
 if(kind==='lesson')return (s.lesson?.lessons||[]).includes(surface.lessonId);
 if(kind==='practice')return (s.practice?.passages||[]).includes(surface.passage);
 return false;
}

