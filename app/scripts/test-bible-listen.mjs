// The Bible read aloud: which verse is lit, and when a chapter counts as heard.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
globalThis.window=globalThis.window||{addEventListener(){}};
const {verseAt,heardEnough,hasAudio,audioCount,aloudLabel}=await import('../src/features/bible-support/bibleListen.js');
const t=[.3,5,9.5,14];
assert.deepEqual([0,.3,4.9,4.96,9.6,13.9,20].map(x=>verseAt(t,x)),[1,1,1,2,3,3,3]);
assert.equal(heardEnough([1],36),false,'skipping to the end does not check it off');
assert.equal(heardEnough(Array.from({length:33},(_,i)=>i+1),36),true);assert.equal(heardEnough([],0),false);
const dir=new URL('../public/',import.meta.url),index=JSON.parse(readFileSync(new URL('bible-audio/index.json',dir),'utf8'));
const books=new Map(readdirSync(new URL('bible/',dir)).filter(f=>/^chunk/.test(f)).flatMap(f=>JSON.parse(readFileSync(new URL('bible/'+f,dir),'utf8'))).map(b=>[b.name,b.chapters]));
for(const [book,chapters] of Object.entries(index))for(const [ch,times] of Object.entries(chapters)){
 const where=`${book} ${ch}`;
 assert.equal(times.length-1,books.get(book)[ch-1].length,where+': every verse has its second');
 assert.ok(times.every((x,i)=>!i||x>times[i-1]),where+' in order');
 assert.ok(existsSync(new URL(`bible-audio/${book.replace(/ /g,'')}/${ch}.m4a`,dir)),where+' recording');
}
assert.equal(hasAudio(index,'John',3),true);assert.equal(hasAudio(index,'Jude',9),false);
assert.equal(audioCount(index,'John'),Object.keys(index.John).length);assert.equal(audioCount(index,'Jude'),0);assert.equal(audioCount(null,'John'),0);
assert.equal(aloudLabel(index,'John',3),', Jeremiah can read it to you');assert.equal(aloudLabel(index,'John',21)||aloudLabel(null,'John',3),'');
console.log('Listen: checked, '+Object.values(index).flatMap(Object.keys).length+' chapters.');
