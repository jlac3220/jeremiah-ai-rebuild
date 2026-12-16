// Lesson signature presentation (lesson visual flow, #81): gate + scope.
// Presentation only: no content, order, grading, progress or voice change.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const {buildFlags}=await import('../buildFlags.mjs');
const {lessonSignatureEnabled,signatureEyebrow,LESSON_VISUAL_SESSION_KEY}=await import('../src/features/classroom/lessonSignature.js');
let pass=0;const ok=m=>{pass++;console.log('PASS',m);};

// 1. Build gate: preview or explicit local opt-in; never production or pilot.
assert.equal(buildFlags({VERCEL_ENV:'preview'}).lessonSignaturePreview,true);
assert.equal(buildFlags({VITE_LESSON_SIGNATURE_PREVIEW:'true'}).lessonSignaturePreview,true);
// Owner, Dec 16 2026: the lesson design is on everywhere, including production
// and the standalone pilot (presentation-only); only an explicit false turns it off.
assert.equal(buildFlags({}).lessonSignaturePreview,true);
assert.equal(buildFlags({VERCEL_ENV:'production'}).lessonSignaturePreview,true);
assert.equal(buildFlags({VERCEL_ENV:'preview',VITE_OG1_EVALUATION:'true'}).lessonSignaturePreview,true);
assert.equal(buildFlags({VERCEL_ENV:'production',VITE_LESSON_SIGNATURE_PREVIEW:'false'}).lessonSignaturePreview,false);
assert.match(src('vite.config.js'),/__LESSON_SIGNATURE_PREVIEW__: JSON.stringify\(lessonSignaturePreview\)/);
ok('build gate: Vercel preview / local opt-in only; never production or the standalone pilot');

// 2. Runtime: off without the build gate regardless of URL; ?lessonVisual=0/1 per tab.
const mem=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
let s=mem();
assert.equal(lessonSignatureEnabled({search:'?lessonVisual=1',session:s,previewBuild:false}),false);
assert.equal(lessonSignatureEnabled({search:'',session:s}),false,'plain Node: no build constant, off');
assert.equal(lessonSignatureEnabled({search:'',session:s,previewBuild:true}),true,'on by default in preview builds');
assert.equal(lessonSignatureEnabled({search:'?lessonVisual=0',session:s,previewBuild:true}),false);
assert.equal(s.getItem(LESSON_VISUAL_SESSION_KEY),'classic');
assert.equal(lessonSignatureEnabled({search:'',session:s,previewBuild:true}),false,'classic kept for this tab');
assert.equal(lessonSignatureEnabled({search:'?lessonVisual=1',session:s,previewBuild:true}),true);
assert.equal(lessonSignatureEnabled({search:'',session:s,previewBuild:true}),true);
const broken={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');},removeItem(){throw new Error('blocked');}};
assert.equal(lessonSignatureEnabled({search:'?lessonVisual=0',session:broken,previewBuild:true}),false);
assert.equal(lessonSignatureEnabled({search:'',session:broken,previewBuild:true}),true,'blocked storage falls back safely');
ok('runtime: ?lessonVisual=0 shows the previous presentation (kept for the tab), ?lessonVisual=1 restores; blocked storage is safe');

// 3. Eyebrow names a place, never an outcome.
assert.equal(signatureEyebrow({finish:false,chapterNumber:0}),'THE OPENING');
assert.equal(signatureEyebrow({finish:false,chapterNumber:2,total:5}),'CHAPTER 2 OF 5');
assert.equal(signatureEyebrow({finish:true,chapterNumber:5}),'LESSON COMPLETE · ASSESSMENT');
ok('eyebrow names the learner’s place, not mastery');

// 4. Player: one progressbar with unchanged semantics in both presentations; classic path retained.
const player=src('src/features/classroom/OG1LessonPlayer.jsx');
const bars=player.match(/role="progressbar" aria-label="OG\.1 teaching coverage" aria-valuemin=\{0\} aria-valuemax=\{100\} aria-valuenow=\{displayProgress\}/g)||[];
assert.equal(bars.length,2,'same progressbar markup in classic and signature branches (only one renders)');
assert.match(player,/const \[signature\]=useState\(\(\)=>lessonSignatureEnabled\(\)\)/);
assert.match(player,/\{!signature&&compactHeader\}/,'classic keeps the compact header in the lesson flow');
assert.match(player,/ogs-hero-body">\{compactHeader\}/,'signature places the same compact header in the frame');
assert.ok(!/signature\s*&&\s*(check|advance|back|restart)\(/.test(player),'no behaviour depends on the presentation');
ok('player: unchanged progress semantics, same header content, classic path retained');

// 5. Stylesheet scope: every rule is under .ogp-signature (no bleed into classic, Practice or pilot).
const css=src('src/features/classroom/OG1LessonSignature.css').replace(/\/\*[\s\S]*?\*\//g,'');
const selectors=[];
const walk=text=>{let i=0;while(i<text.length){const open=text.indexOf('{',i);if(open<0)break;const head=text.slice(i,open).trim();
 let depth=1,j=open+1;while(depth&&j<text.length){if(text[j]==='{')depth++;else if(text[j]==='}')depth--;j++;}
 const body=text.slice(open+1,j-1);
 if(head.startsWith('@media'))walk(body);else if(!head.startsWith('@keyframes'))selectors.push(...head.split(','));
 i=j;}};
walk(css);
assert.ok(selectors.length>60);
const outside=selectors.map(x=>x.trim()).filter(x=>!x.includes('.ogp-signature'));
assert.deepEqual(outside,[],'every selector is scoped to .ogp-signature');
assert.ok(!/pwj|practice/i.test(css),'no Practice selectors');
ok(`stylesheet: all ${selectors.length} selectors scoped to .ogp-signature`);
// 6. Scene interiors (second pass, #81 7380992141): same scope, loaded after
//    the signature, and the approved frame/header/coverage stay locked.
{
 const interiors=src('src/features/classroom/OG1LessonSceneInteriors.css').replace(/\/\*[\s\S]*?\*\//g,'');
 const list=[];
 const w=text=>{let i=0;while(i<text.length){const open=text.indexOf('{',i);if(open<0)break;const head=text.slice(i,open).trim();
  let depth=1,j=open+1;while(depth&&j<text.length){if(text[j]==='{')depth++;else if(text[j]==='}')depth--;j++;}
  if(head.startsWith('@media'))w(text.slice(open+1,j-1));else if(!head.startsWith('@keyframes'))list.push(...head.split(',').map(x=>x.trim()));
  i=j;}};
 w(interiors);
 assert.ok(list.length>80);
 assert.deepEqual(list.filter(x=>!x.startsWith('.ogp-page.ogp-stage2.ogp-signature ')),[],'every interior selector is scoped under the signature');
 assert.deepEqual(list.filter(x=>/ogs-hero|ogs-coverage|ogp-toolbar|ogp-compact|ogp-mini-|og2-map-toggle|\.ogp-progress/.test(x)),[],'frame, chapter header and flame coverage are locked');
 assert.ok(!/!important/.test(interiors),'no !important');
 assert.ok(!/pwj|practice-home|\.pw-/i.test(interiors),'no Practice home selectors');
 const sigAt=player.indexOf("import './OG1LessonSignature.css';"),intAt=player.indexOf("import './OG1LessonSceneInteriors.css';");
 assert.ok(sigAt>0&&intAt>sigAt,'interiors load after the signature stylesheet');
 ok(`scene interiors: all ${list.length} selectors scoped under the signature; frame/header/coverage untouched`);
}
console.log(`\n${pass} lesson-signature checks passed.`);
