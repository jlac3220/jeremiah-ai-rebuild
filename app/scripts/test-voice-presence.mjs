// Shared Jeremiah voice presence (Visual Board #87, VB-02/03/08; assignment
// #81 7358578029). Offline source/contract checks: Practice's owner-praised
// presence is moved, not changed, and Classroom recall + discussion use the
// same component with moods driven by real microphone state.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dictationPresenceMood,PRESENCE_MOODS} from '../src/shared/voice/presenceMood.js';

let passed=0;
const test=(name,fn)=>{fn();passed++;console.log('ok -',name);};
const src=p=>fs.readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
const strip=css=>css.replace(/\/\*[\s\S]*?\*\//g,'');

test('state adapter: only audio-confirmed capture is "listening"; every phase maps to a real mood',()=>{
 assert.equal(dictationPresenceMood({phase:'listening'}),'listening');
 for(const phase of ['permission','starting','resuming'])assert.equal(dictationPresenceMood({phase}),'preparing',phase);
 assert.equal(dictationPresenceMood({phase:'processing'}),'thinking');
 assert.equal(dictationPresenceMood({phase:'reviewing'}),'review');
 assert.equal(dictationPresenceMood({phase:'reviewing',stalled:true}),'review','stalled turn: words kept for review');
 assert.equal(dictationPresenceMood({phase:'idle'}),'tap');
 assert.equal(dictationPresenceMood({phase:'idle',issue:'denied'}),'error');
 assert.equal(dictationPresenceMood({phase:'idle',notReady:true}),'error');
 assert.equal(dictationPresenceMood({phase:'idle',typing:true}),'typing');
 for(const phase of ['permission','starting','resuming','listening','processing','reviewing','idle'])assert.ok(PRESENCE_MOODS.includes(dictationPresenceMood({phase})));
});

test('Practice presence keeps its geometry, motion and current brand colours',()=>{
 let base;
 try{base=execFileSync('git',['show','cc65540:app/src/features/practice/PracticeWithJeremiah.css'],{encoding:'utf8'});}catch{base=null;}
 const shared=strip(src('shared/voice/VoicePresence.css'));
 // Normalize the original blue to the current brand blue for the orb and shadow.
 const norm=s=>s.replaceAll('#003da5','#0051C1').replace(/pwj-presence|pwj-orb|pwj-ring|pwj-wave|pwj-breathe|pwj-spin/g,m=>m.replace('pwj','jv')).replace(/var\(--pwj-accent\)/g,'var(--jv-accent)').replace(/var\(--pwj-warm\)/g,'var(--jv-warm)');
 const decls=css=>[...css.matchAll(/\{([^{}]*)\}/g)].map(m=>m[1].trim()).filter(Boolean);
 const sharedDecls=new Set(decls(shared));
 if(base){
  const block=base.split('\n').filter(line=>/pwj-presence|pwj-orb|pwj-ring|@keyframes pwj-|prefers-reduced-motion:reduce\)\{\.pwj-ring/.test(line)).join('\n');
  for(const d of decls(norm(block)))assert.ok(sharedDecls.has(d)||[...sharedDecls].some(x=>x.includes(d)),'missing Practice declaration: '+d);
 }
 for(const [mood,anim] of [['speaking','jv-wave 1.8s ease-out infinite'],['listening','jv-breathe 2.6s ease-in-out infinite'],['thinking','jv-spin 1.1s linear infinite']])
  assert.match(shared,new RegExp(`data-mood=${mood}\\][^{]*\\{[^}]*${anim.replace(/\./g,'\\.')}`),mood);
 assert.match(shared,/data-mood=speaking\] \.jv-ring-2\{animation-delay:\.9s\}/);
 assert.match(shared,/prefers-reduced-motion:reduce\)\{\.jv-ring\{animation:none!important/);
 assert.match(shared,/--jv-accent:var\(--pwj-accent,#0051C1\);--jv-warm:var\(--pwj-warm,#ff6a00\)/,'Practice tokens (light/dark) still drive its colours');
 assert.doesNotMatch(strip(src('features/practice/PracticeWithJeremiah.css')),/pwj-presence|pwj-orb|pwj-ring|@keyframes pwj-/,'one source of truth');
});

test('the presence uses the same glass artwork as Ask and stays decorative',()=>{
 const c=src('shared/voice/VoicePresence.jsx');
 assert.match(c,/import \{BrandFlame\} from '\.\.\/brand\/BrandLogo\.jsx'/);
 assert.match(src('shared/brand/BrandLogo.jsx'),/\/brand\/jeremiah-glass\.svg/);
 const mark=src('../public/brand/jeremiah-glass.svg');
 const photo=fs.readFileSync(new URL('../public/brand/ask-glass.webp',import.meta.url));
 assert.ok(mark.includes('data:image/webp;base64,'+photo.toString('base64')),'mark uses the unmodified Ask artwork');
 assert.match(mark,/clip-path="url\(#flame\)"/);
 assert.match(src('features/ask-jeremiah/AskJeremiahPage.jsx'),/\/brand\/ask-glass\.webp/);
 assert.match(src('../index.html'),/href="\/brand\/jeremiah-glass\.svg"/);
 assert.match(c,/aria-hidden="true"/);
 assert.match(c,/<span className="jv-orb"><BrandFlame\/><\/span><span className="jv-ring"\/><span className="jv-ring jv-ring-2"\/>/,'same orb + two rings structure as Practice');
 assert.doesNotMatch(c,/useSpeech|getUserMedia|SpeechRecognition|fetch\(|evaluate|score/i,'presentation only');
});

test('Practice renders the shared presence from its own phase (behaviour unchanged)',()=>{
 const p=src('features/practice/PracticeWithJeremiah.jsx');
 assert.match(p,/<VoicePresence mood=\{mood\}\/>/);
 assert.match(p,/<section className=\{'pwj-stage pwj-mood-'\+mood\}/,'stage mood class (status text colour) kept');
 assert.match(p,/const mood=phase==='paused'\?'paused':studying\?'studying'/,'Practice mood derivation untouched');
});

test('Classroom recall AND discussion use the same presence as the speak control, with real status and typed fallback',()=>{
 const ui=src('features/classroom/OG1VoiceResponse.jsx'),ws=src('features/classroom/OG1ResponseWorkspace.jsx');
 assert.match(ui,/<VoicePresence mood=\{mood\}\/>/);
 assert.match(ui,/const mood=dictationPresenceMood\(\{phase:state,/);
 assert.match(ui,/role="status" aria-live="polite">\{statusText\}/,'real status text');
 assert.match(ui,/I’d rather type/,'typed fallback always visible');
 // One workspace serves both recall and discussion; it always renders OG1VoiceResponse.
 assert.equal((ws.match(/<OG1VoiceResponse /g)||[]).length,1);
 assert.doesNotMatch(ws.slice(ws.indexOf('<OG1VoiceResponse'),ws.indexOf('/>',ws.indexOf('<OG1VoiceResponse'))),/recall\?/,'not limited to one move type');
 assert.match(src('features/classroom/OG1ResponseWorkspace.css'),/prefers-reduced-motion:reduce\)\{[^}]*\n?[^}]*\.og2-voice-speak\{transition:none\}/);
});

test('scope guard: recall scoring, semantic grader, consent and transport untouched by the presence work',()=>{
 for(const f of ['shared/voice/VoicePresence.jsx','shared/voice/presenceMood.js'])
  assert.doesNotMatch(src(f).replace(/^\s*\/\/.*$/gm,''),/scriptureRecall|teacherCore|evaluateTeachingChoice|consent|\/api\//);
});

console.log(`Voice presence tests passed (${passed})`);
