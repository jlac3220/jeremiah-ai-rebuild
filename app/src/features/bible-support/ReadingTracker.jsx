import { BIBLE_BOOKS } from '../../core/bible/bibleCatalog';
import { READING_PLANS, totals, streak, planToday, startPlan, stopPlan, isRead } from '../../core/bible/bibleReading';
import './ReadingTracker.css';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const pctText = (a, b) => (a > 0 && pct(a, b) === 0 ? 'Under 1%' : `${pct(a, b)}%`);
const fmt = (n) => n.toLocaleString('en-US');

// The reading tracker inside the Bible page (owner, Dec 15 2026): whole-Bible
// progress, streak, a reading plan and every book's chapters.
export default function ReadingTracker({ reading, setReading, onOpen, onBack, backLabel }) {
  const t = totals(reading, BIBLE_BOOKS);
  const days = streak(reading);
  const plan = planToday(reading, BIBLE_BOOKS);

  const Bar = ({ label, part }) => <div className="rt-bar">
    <div className="rt-bar-top"><span>{label}</span><span>{fmt(part.read)} of {fmt(part.total)}</span></div>
    <div className="rt-bar-track"><i style={{ width: `${pct(part.read, part.total)}%` }} /></div>
  </div>;

  return <section className="rt" aria-labelledby="rt-title">
    <button type="button" className="rt-back" onClick={onBack}>← {backLabel}</button>

    <div className="rt-hero">
      <p className="rt-eyebrow">Reading tracker</p>
      <h2 id="rt-title">{t.read ? `${fmt(t.read)} of ${fmt(t.total)} chapters` : 'Start your reading'}</h2>
      <p className="rt-sub">{t.read ? `${pctText(t.read, t.total)} of the Bible read` : 'Tap “Mark as read” at the end of a chapter and it shows up here.'}</p>
      <dl className="rt-stats">
        <div><dt>Day streak</dt><dd>{days}</dd></div>
        <div><dt>Chapters read</dt><dd>{fmt(t.read)}</dd></div>
        <div><dt>Books finished</dt><dd>{t.booksDone}</dd></div>
      </dl>
      <Bar label="Old Testament" part={t.ot} />
      <Bar label="New Testament" part={t.nt} />
    </div>

    <h3 className="rt-h">Reading plan</h3>
    {plan ? <div className="rt-plan">
      <div className="rt-plan-top">
        <strong>{plan.plan.title}</strong>
        <span>{plan.finished ? 'Plan complete' : `Day ${plan.day} of ${plan.plan.days}`} · {pctText(plan.done, plan.total)}</span>
      </div>
      {plan.finished ? <p className="rt-note">You reached the end of the plan. {plan.done < plan.total ? `${plan.total - plan.done} chapters are still unmarked.` : 'Every chapter is marked.'}</p>
        : <>
          <p className="rt-note">Today</p>
          <div className="rt-today">
            {plan.today.map((c) => <button type="button" key={c.book + c.chapter} className={c.read ? 'is-read' : ''} onClick={() => onOpen(c.book, c.chapter)}>
              {c.read ? '✓ ' : ''}{c.book} {c.chapter}
            </button>)}
          </div>
          {plan.behind > 0 && <p className="rt-behind">{plan.behind} earlier {plan.behind === 1 ? 'chapter' : 'chapters'} in this plan not marked yet.</p>}
        </>}
      <button type="button" className="rt-link" onClick={() => setReading(stopPlan(reading))}>Stop this plan</button>
    </div> : <div className="rt-plans">
      {READING_PLANS.map((p) => <button type="button" key={p.id} className="rt-plan-pick" onClick={() => setReading(startPlan(reading, p.id))}>
        <strong>{p.title}</strong><small>{p.blurb}</small><span aria-hidden="true">›</span>
      </button>)}
    </div>}

    <h3 className="rt-h">Every book</h3>
    {['OT', 'NT'].map((tst) => <div key={tst} className="rt-books">
      <p className="rt-note">{tst === 'OT' ? 'Old Testament' : 'New Testament'}</p>
      {BIBLE_BOOKS.filter((b) => b.testament === tst).map((b) => {
        const n = Math.min(reading.read[b.name]?.length || 0, b.chapters);
        return <details key={b.name} className={n >= b.chapters ? 'is-done' : ''}>
          <summary>
            <span className="rt-book">{b.name}</span>
            <span className="rt-mini"><i style={{ width: `${pct(n, b.chapters)}%` }} /></span>
            <span className="rt-count">{n}/{b.chapters}</span>
          </summary>
          <div className="rt-grid">
            {Array.from({ length: b.chapters }, (_, i) => i + 1).map((c) => {
              const done = isRead(reading, b.name, c);
              return <button type="button" key={c} className={done ? 'is-read' : ''} onClick={() => onOpen(b.name, c)}
                aria-label={`${b.name} ${c}${done ? ', read' : ''}`}>{c}</button>;
            })}
          </div>
        </details>;
      })}
    </div>)}
    <p className="rt-privacy">Your reading is kept in this browser on this device.</p>
  </section>;
}
