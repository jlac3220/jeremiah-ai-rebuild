// Bible reading tracker (owner, Dec 15 2026): chapters count only when marked,
// streaks follow local days, plans split their chapters evenly.
import assert from 'node:assert/strict';
import {BIBLE_BOOKS} from '../src/core/bible/bibleCatalog.js';
import {logChapters,undoChapters,emptyReading,markRead,unmarkRead,isRead,totals,streak,planToday,startPlan,setPending,clearPending,loadReading,saveReading,READING_KEY,chapterStrip,lastMarkedIndex,planSequence,READING_PLANS} from '../src/core/bible/bibleReading.js';

let n=0;const t=(name,fn)=>{fn();n++;console.log('ok - '+name);};
const day=(d,h=12)=>new Date(2026,11,d,h).getTime();

t('the catalog has 1,189 chapters, 929 OT and 260 NT',()=>{
 const x=totals(emptyReading(),BIBLE_BOOKS);
 assert.equal(x.total,1189);assert.equal(x.ot.total,929);assert.equal(x.nt.total,260);assert.equal(x.read,0);
});
t('marking counts once, unmarking takes it away, and clears a pending reminder',()=>{
 let r=setPending(emptyReading(),'John',3);
 r=markRead(r,'John',3,day(10));r=markRead(r,'John',3,day(10));
 assert.equal(totals(r,BIBLE_BOOKS).read,1);assert.equal(r.pending,null);assert.ok(isRead(r,'John',3));
 r=unmarkRead(r,'John',3);assert.equal(totals(r,BIBLE_BOOKS).read,0);
 assert.equal(setPending(markRead(emptyReading(),'John',3),'John',3).pending,null);
 assert.equal(clearPending(setPending(emptyReading(),'Ruth',1)).pending,null);
});
t('undo restores the original day and preserves other marks and legacy totals',()=>{
 const old={...emptyReading(),read:{Luke:[1]},days:{'2026-01-03':1}};
 const a=markRead(markRead(old,'John',1,day(10)),'John',2,day(10));
 const b=unmarkRead(a,'John',2);
 assert.equal(streak(b,day(10)),1);
 assert.deepEqual(unmarkRead(b,'John',1).days,old.days);
 assert.deepEqual(unmarkRead(a,'Luke',1).days,a.days);
 assert.equal(a.markedOn['John 1'],b.markedOn['John 1']);
});
t('logging a paper range preserves earlier dates, pending state and bookmark data',()=>{
 const john=BIBLE_BOOKS.find(b=>b.name==='John');
 const r=setPending(markRead(emptyReading(),'John',4,day(1)),'Genesis',1);
 const {reading,added}=logChapters(r,john,3,5,day(2));
 assert.deepEqual(added,[3,5]);assert.deepEqual(reading.read.John,[3,4,5]);
 assert.deepEqual(r.read.John,[4]);assert.equal(r.markedOn['John 4'],reading.markedOn['John 4']);
 assert.equal(r.pending,reading.pending);
 const more=markRead(reading,'Matthew',2,day(2));
 assert.deepEqual(undoChapters(more,{book:'John',added,pending:r.pending}),markRead(r,'Matthew',2,day(2)));
 const pending=setPending(r,'John',5);
 const logged=logChapters(pending,john,3,5,day(2));
 assert.equal(logged.reading.pending,null);
 assert.deepEqual(undoChapters(logged.reading,{book:'John',added:logged.added,pending:pending.pending}),pending);
 assert.equal(logChapters(reading,john,3,5).reading,reading);
 for(const [a,b] of [[5,3],[0,2],[1,22],[2.5,4]])assert.equal(logChapters(r,john,a,b).reading,r);
});
t('a finished book counts as finished',()=>{
 let r=emptyReading();for(let c=1;c<=4;c++)r=markRead(r,'Ruth',c,day(1));
 assert.equal(totals(r,BIBLE_BOOKS).booksDone,1);
});
t('streak counts days in a row ending today or yesterday',()=>{
 let r=emptyReading();
 r=markRead(r,'John',1,day(12));r=markRead(r,'John',2,day(13));r=markRead(r,'John',3,day(14));
 assert.equal(streak(r,day(14,20)),3);
 assert.equal(streak(r,day(15,9)),3,'not read yet today: yesterday still counts');
 assert.equal(streak(r,day(16,9)),0,'a missed day ends it');
});
t('Bible in a year: day 1 is the first chapters of Genesis, every chapter covered once',()=>{
 let r=startPlan(emptyReading(),'year',day(1));
 const p=planToday(r,BIBLE_BOOKS,day(1,20));
 assert.equal(p.day,1);assert.deepEqual(p.today.map(c=>c.book+' '+c.chapter),['Genesis 1','Genesis 2','Genesis 3']);
 let seen=0;for(let i=0;i<365;i++)seen+=planToday(r,BIBLE_BOOKS,day(1)+i*864e5).today.length;
 assert.equal(seen,1189);
 const p3=planToday(r,BIBLE_BOOKS,day(3));assert.equal(p3.day,3);assert.equal(p3.behind,6);
});
t('New Testament plan starts at Matthew 1',()=>{
 const p=planToday(startPlan(emptyReading(),'nt90',day(1)),BIBLE_BOOKS,day(1));
 assert.equal(p.today[0].book+' '+p.today[0].chapter,'Matthew 1');assert.equal(p.total,260);
});
t('bad stored data falls back to empty',()=>{
 const mem={v:'{nope',getItem(){return this.v;},setItem(k,v){this.v=v;}};
 assert.deepEqual(loadReading(mem),emptyReading());
 saveReading(markRead(emptyReading(),'Jude',1),mem);assert.ok(isRead(loadReading(mem),'Jude',1));
 assert.equal(READING_KEY,'jeremiah.bible.reading.v1');
});
t('without an open chapter, the next reading follows the latest one, not Genesis',()=>{
 const seq=planSequence(READING_PLANS[0],BIBLE_BOOKS);
 assert.equal(lastMarkedIndex(emptyReading(),seq),-1);
 let r=markRead(emptyReading(),'Romans',1,day(1));r=markRead(r,'Acts',10,day(2));r=markRead(r,'Acts',11,day(2));
 assert.deepEqual(seq[lastMarkedIndex(r,seq)],{book:'Acts',chapter:11});
});
t('the chapter strip shows a whole short book and the right part of a long one',()=>{
 assert.deepEqual(chapterStrip(28,11),{from:1,to:28});
 assert.deepEqual(chapterStrip(50,31),{from:31,to:50});
 assert.deepEqual(chapterStrip(150,104),{from:91,to:120});
 assert.deepEqual(chapterStrip(150,150),{from:121,to:150});
});
console.log(`\n${n} bible reading tests passed`);
