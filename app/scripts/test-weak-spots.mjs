// Weak spots: the exact words that slip, remembered, drilled, and let go once they are right.
import assert from 'node:assert/strict';
import {checkSpot,loadWeak,missedPlaces,noteRecall,saveWeak,spotRight,weakSpots,ROUND} from '../src/core/practice/weakSpots.js';
import {OG1_PRACTICE_ITEMS} from '../src/core/practice/og1Practice.js';
import {createPracticeController} from '../src/core/practice/practiceController.js';
const tim=OG1_PRACTICE_ITEMS.find(i=>i.reference==='1 Timothy 2:5'),typed={source:'typed'},none={version:1,items:{}};
const W=tim.kjvText.split(/\s+/);
const wordAt=l=>l.map(i=>W[i].replace(/\W/g,'').toLowerCase());
assert.deepEqual(wordAt(missedPlaces(tim,tim.kjvText.replace('mediator','teacher'),typed)),['mediator']);
{const m=missedPlaces(tim,tim.kjvText.replace('and one mediator','and mediator'),typed);assert.deepEqual(wordAt(m),['one']);assert.ok(m[0]>5,'the second "one", not the first');}
assert.equal(missedPlaces(tim,W.slice(0,8).join(' '),typed).length,3,'lost the thread: only where it was lost');
assert.deepEqual(missedPlaces(tim,tim.kjvText,typed),[]);
let w=noteRecall(none,tim,tim.kjvText.replace('mediator','teacher'),typed);
assert.equal(noteRecall(none,tim,'',typed),none);assert.equal(noteRecall(none,tim,'something else entirely that I said out loud today',typed),none,'not a try at the verse');
assert.equal(noteRecall(none,tim,tim.kjvText.replace('mediator','meditator'),{source:'voice'}),none,'a word the microphone may have got wrong');
let s=weakSpots(w);assert.equal(s.length,1);assert.ok(s[0].text.includes('mediator')&&s[0].parts.filter(p=>p.slips).length===1);assert.equal(s[0].parts.map(p=>p.text).join(' '),s[0].text);
assert.ok(!JSON.stringify(w).includes('teacher'),'what they said is never kept');
w=noteRecall(w,tim,tim.kjvText.replace('mediator','teacher'),typed);assert.equal(weakSpots(w)[0].misses,2);
assert.equal(checkSpot(s[0],s[0].text,typed).status,'exact');assert.notEqual(checkSpot(s[0],s[0].text.replace('mediator','teacher'),typed).status,'exact');
const once=spotRight(w,weakSpots(w)[0]);assert.equal(weakSpots(once).length,1);assert.equal(weakSpots(noteRecall(once,tim,tim.kjvText,{...typed,helped:true})).length,1,'help does not clear it');
assert.equal(weakSpots(noteRecall(once,tim,tim.kjvText,typed)).length,0,'right twice, and it is gone');
assert.equal(weakSpots(noteRecall(once,tim,tim.kjvText.replace('mediator','x'),typed))[0].misses,3,'missed again starts over');
for(const item of OG1_PRACTICE_ITEMS){const all=item.kjvText.split(/\s+/).filter(x=>/[A-Za-z0-9]/.test(x)).length;let k=none;k={version:1,items:{x:{item:{...item,phrases:[...item.phrases]},words:Object.fromEntries(Array.from({length:all},(_,i)=>[i,{misses:1,clean:0,at:1}]))}}};const spots=weakSpots(k);assert.equal(spots.reduce((n,x)=>n+x.places.length,0),all,item.reference+': every word has its place');}
{const box={getItem:()=>'{bad',setItem(k,v){this.v=v;}};assert.deepEqual(loadWeak(box),none);saveWeak(box,w);assert.ok(box.v.includes('1 Timothy 2:5'));}
{const heard=[];const c=createPracticeController({items:[tim],speak:async()=>{},listen:async()=>({noSpeech:true}),welcome:false,blind:true,onHeard:(i,e)=>heard.push([i.reference,e.source,e.helped])});c.useTyping?.();c.start();await new Promise(r=>setTimeout(r,60));(c.submitTyped||c.type||c.submit)?.('For there is one God');await new Promise(r=>setTimeout(r,60));assert.deepEqual(heard[0],['1 Timothy 2:5','typed',false],'a quiz answer counts too');c.stop();}
assert.ok(ROUND>=3);console.log('Weak spots: all checks passed.');process.exit(0);
