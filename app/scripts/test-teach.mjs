import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {OG1_TEACH as T,slideName,teachSlides} from '../src/data/teach/og1.js';
import {BIBLE_BOOKS} from '../src/core/bible/bibleCatalog.js';
const dir='public/bible/',books=readdirSync(dir).filter(f=>/^chunk-\d+\.json$/.test(f)).sort().flatMap(f=>JSON.parse(readFileSync(dir+f,'utf8')));
const KJV={};BIBLE_BOOKS.forEach((b,i)=>books[i].chapters.forEach((c,n)=>{KJV[`${b.name} ${n+1}`]=c;}));
// Every verse on the slides, the handout and in the notes is the King James, word for word.
const plain=s=>s.toLowerCase().replace(/[^a-z ]/g,'').replace(/ +/g,' ').trim();
const text=ref=>{const m=ref.match(/^(.+ \d+):(\d+)(?:–(\d+))?$/);assert(m,ref);const c=KJV[m[1]];if(!c)return null;return plain(c.slice(m[2]-1,m[3]||m[2]).join(' '));};
const missing=new Set();let checked=0;
const see=v=>{const t=text(v.ref);if(t===null){missing.add(v.ref);return;}assert(t.includes(plain(v.text)),`${v.ref}: ${v.text}`);checked++;};
const walk=o=>{if(!o||typeof o!=='object')return;if(typeof o.ref==='string'&&typeof o.text==='string')see(o);Object.values(o).forEach(walk);};walk(T);
assert.deepEqual([...missing],[],'verses whose chapter is not in the app');
const slides=teachSlides(T);
for(const s of slides){assert(slideName(s)&&(s.say||s.answer),`slide ${s.n} needs a name and notes`);assert.equal(Boolean(s.objection),Boolean(s.answer),`slide ${s.n}`);if(s.pic)assert(existsSync(`public/images/${s.pic}.webp`),s.pic);}
for(const id of ['OG.1.1','OG.1.2','OG.1.3','OG.1.4','OG.1.5'])assert(T.parts.some(p=>p.standard===id),id);
for(const q of T.quiz){assert.equal(new Set(q.a).size,4,q.q);assert(q.ok>=0&&q.ok<4&&q.why,q.q);}
assert(new Set(T.quiz.map(q=>q.ok)).size===4,'answers are spread out');
for(const [q,a] of T.handout.fill)assert.equal((q.match(/_{5,}/g)||[]).length,a.split(',').length,q);
// The owner's rulings (Dec 23 2026): never "roles" or "modes" for Father, Son and Holy Ghost.
assert(!/\b(roles?|modes?|modalis)/i.test(JSON.stringify(T)));
// Only his profile has it for now.
assert(/!ownerHere\(\)\?/.test(readFileSync('src/features/teach/TeachPage.jsx','utf8')));
console.log(`Teach: ${slides.length} slides, ${checked} verses match the King James`);
