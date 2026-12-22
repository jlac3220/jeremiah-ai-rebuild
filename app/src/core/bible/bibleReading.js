import {learnerStorage} from '../../account/learnerStorage.js';
// Bible reading tracker (owner, Dec 15 2026). A chapter counts only when the
// reader taps "Mark as read"; the app reminds them, it never marks for them.
// Kept in this browser only.
export const READING_KEY = 'jeremiah.bible.reading.v1';
const DAY = 24 * 60 * 60 * 1000;

export const READING_PLANS = Object.freeze([
  { id: 'year', title: 'Bible in a year', blurb: 'Genesis to Revelation, about 3 chapters a day', days: 365, books: () => true },
  { id: 'nt90', title: 'New Testament in 90 days', blurb: 'Matthew to Revelation, about 3 chapters a day', days: 90, books: (b) => b.testament === 'NT' },
  { id: 'gospels30', title: 'The Gospels in 30 days', blurb: 'Matthew, Mark, Luke and John, about 3 chapters a day', days: 30, books: (b) => ['Matthew', 'Mark', 'Luke', 'John'].includes(b.name) },
]);

export const emptyReading = () => ({ version: 1, read: {}, days: {}, plan: null, pending: null });

const browser = () => { try { return learnerStorage(); } catch { return null; } };

export function loadReading(storage = browser()) {
  try {
    const r = JSON.parse(storage?.getItem(READING_KEY) || 'null');
    if (!r || r.version !== 1 || typeof r.read !== 'object' || !r.read) return emptyReading();
    return { ...emptyReading(), ...r };
  } catch { return emptyReading(); }
}

export function saveReading(r, storage = browser()) {
  try { storage?.setItem(READING_KEY, JSON.stringify(r)); } catch { /* storage off */ }
  return r;
}

// Local calendar day, so a streak follows the reader's own midnight.
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const keyToTime = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };

export const isRead = (r, book, ch) => !!r.read[book]?.includes(ch);

export function markRead(r, book, ch, now = Date.now()) {
  if (isRead(r, book, ch)) return r;
  const list = [...(r.read[book] || []), ch].sort((a, b) => a - b);
  const k = dayKey(now);
  const pending = r.pending?.book === book && r.pending?.chapter === ch ? null : r.pending;
  return { ...r, markedOn: { ...r.markedOn, [book+' '+ch]: k }, read: { ...r.read, [book]: list }, days: { ...r.days, [k]: (r.days[k] || 0) + 1 }, pending };
}

export function unmarkRead(r, book, ch) {
  if (!isRead(r, book, ch)) return r;
  const list = r.read[book].filter((c) => c !== ch);
  const read = { ...r.read };
  if (list.length) read[book] = list; else delete read[book];
  // Older saves only stored daily totals. Never guess a date for those.
  const markedOn = { ...r.markedOn };
  const k = markedOn[book+' '+ch];
  if (!k) return { ...r, read };
  delete markedOn[book+' '+ch];
  const days = { ...r.days };
  if (days[k] > 1) days[k]--; else delete days[k];
  return { ...r, read, days, markedOn };
}

// Reached the end of a chapter without marking it: ask next time.
export const setPending = (r, book, chapter) => (isRead(r, book, chapter) ? r : { ...r, pending: { book, chapter } });
export const clearPending = (r) => ({ ...r, pending: null });

export function totals(r, books) {
  const sum = (list) => list.reduce((a, b) => a + b.chapters, 0);
  const readIn = (list) => list.reduce((a, b) => a + Math.min(r.read[b.name]?.length || 0, b.chapters), 0);
  const ot = books.filter((b) => b.testament === 'OT');
  const nt = books.filter((b) => b.testament === 'NT');
  return {
    read: readIn(books), total: sum(books),
    ot: { read: readIn(ot), total: sum(ot) },
    nt: { read: readIn(nt), total: sum(nt) },
    booksDone: books.filter((b) => (r.read[b.name]?.length || 0) >= b.chapters).length,
  };
}

// Days in a row with a chapter marked, counting today or (if not yet) yesterday.
export function streak(r, now = Date.now()) {
  let t = keyToTime(dayKey(now));
  if (!r.days[dayKey(t)]) t = keyToTime(dayKey(t - DAY / 2));
  let n = 0;
  while (r.days[dayKey(t)]) { n += 1; t = keyToTime(dayKey(t - DAY / 2)); }
  return n;
}

export function planSequence(plan, books) {
  return books.filter(plan.books).flatMap((b) => Array.from({ length: b.chapters }, (_, i) => ({ book: b.name, chapter: i + 1 })));
}

export const planById = (id) => READING_PLANS.find((p) => p.id === id) || null;

export function startPlan(r, id, now = Date.now()) { return { ...r, plan: { id, start: dayKey(now) } }; }
export const stopPlan = (r) => ({ ...r, plan: null });

// Today's portion of the active plan, and how many earlier plan chapters are unread.
export function planToday(r, books, now = Date.now()) {
  const plan = r.plan && planById(r.plan.id);
  if (!plan) return null;
  const seq = planSequence(plan, books);
  const day = Math.max(0, Math.round((keyToTime(dayKey(now)) - keyToTime(r.plan.start)) / DAY));
  const slice = (i) => seq.slice(Math.floor((i * seq.length) / plan.days), Math.floor(((i + 1) * seq.length) / plan.days));
  const finished = day >= plan.days;
  const today = finished ? [] : slice(day).map((c) => ({ ...c, read: isRead(r, c.book, c.chapter) }));
  const dueBefore = seq.slice(0, Math.floor((Math.min(day, plan.days) * seq.length) / plan.days));
  const behind = dueBefore.filter((c) => !isRead(r, c.book, c.chapter)).length;
  const done = seq.filter((c) => isRead(r, c.book, c.chapter)).length;
  return { plan, day: day + 1, finished, today, behind, done, total: seq.length };
}

// Profile asks the Bible page to open on the tracker.
const OPEN_KEY = 'jeremiah.bible.open-tracker';
export function askOpenTracker() { try { sessionStorage.setItem(OPEN_KEY, '1'); } catch { /* optional */ } }
export function takeOpenTracker() { try { const v = sessionStorage.getItem(OPEN_KEY); sessionStorage.removeItem(OPEN_KEY); return v === '1'; } catch { return false; } }

// A range log never advances the reader or changes previously recorded dates.
export function logChapters(r, book, first, last, now=Date.now()){
 if(!book?.name||!Number.isInteger(first)||!Number.isInteger(last)||
    first<1||first>last||last>book.chapters)return {reading:r,added:[]};
 const added=[];
 let reading=r;
 for(let ch=first;ch<=last;ch++){
  if(isRead(reading,book.name,ch))continue;
  reading=markRead(reading,book.name,ch,now);
  added.push(ch);
 }
 return {reading,added};
}

export function undoChapters(r, {book,added,pending}){
 const previous=added.reduce((state,ch)=>unmarkRead(state,book,ch),r);
 if(!previous.pending&&pending?.book===book&&added.includes(pending.chapter)){
  return setPending(previous,book,pending.chapter);
 }
 return previous;
}

// With no open chapter to go by, carry on from the latest reading instead of
// sending someone who is in Acts back to Genesis. -1 when nothing has a date.
export function lastMarkedIndex(r, sequence){
 let at=-1, day='';
 sequence.forEach((c,i)=>{
  const d=r.markedOn?.[c.book+' '+c.chapter];
  if(d&&d>=day&&isRead(r,c.book,c.chapter)){day=d;at=i;}
 });
 return at;
}

// The chapters drawn on Today for one book: all of them, or the stretch of 30
// around the reader's place in a long book.
const STRIP=30;
export function chapterStrip(chapters, current){
 if(chapters<=STRIP)return {from:1,to:chapters};
 const from=Math.floor((current-1)/STRIP)*STRIP+1;
 return {from,to:Math.min(chapters,from+STRIP-1)};
}
