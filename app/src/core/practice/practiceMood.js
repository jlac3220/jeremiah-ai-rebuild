// Presentation only: maps the controller's published view (plus the latest
// diagnostic event name) to the calm state shown around Jeremiah. It never
// changes what the controller, microphone, playback or transcriber do.
//   speaking  Jeremiah's clip is playing
//   listening the microphone is waiting for / hearing the answer
//   thinking  the recorded answer is being turned into words
//   tap       the learner taps "Answer", then speaks
//   typing    the learner types the verse
//   paused | done | rest
export const MOOD_LABEL={
 speaking:'Jeremiah is speaking',
 listening:'Listening… say the verse',
 thinking:'Checking your words…',
 tap:'Your turn. Tap “Answer”, then speak.',
 typing:'Your turn. Type the verse.',
 paused:'Paused',
 done:'Round complete',
 rest:'Ready when you are',
};

const TRANSCRIBING=/^#\d+ transcribe\b/;

export function practiceMood({phase='ready',inputMode='voice',lastDiag=''}={}){
 if(phase==='speaking'||phase==='finishing')return 'speaking';
 if(phase==='listening'){
  if(inputMode==='typing')return 'typing';
  if(inputMode==='tap')return 'tap';
  return TRANSCRIBING.test(String(lastDiag||''))?'thinking':'listening';
 }
 if(phase==='paused')return 'paused';
 if(phase==='done')return 'done';
 return 'rest';
}
