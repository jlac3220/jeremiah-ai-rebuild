import SectionMark from '../../shared/layout/SectionMark.jsx';
import {FamilyContext} from '../../account/FamilyContext.js';
import {Portrait} from '../../account/Portrait.jsx';
import {learnerStorage} from '../../account/learnerStorage.js';
import { lazy,Suspense,useEffect,useState,useContext } from 'react';
import { createOwnerPasskeyClient,ownerHere } from '../live/ownerPasskeyClient.js';
import { ROUTES } from '../../app/routes';
import { getLearningDashboard } from '../../core/classroom/learningDashboard';
import { loadLedger, learnedEntries, masteredEntries } from '../../core/practice/masteryEvidence';
import { PRACTICE_NAV_ID } from '../../shared/layout/navItems';
import { BIBLE_BOOKS } from '../../core/bible/bibleCatalog';
import { loadReading, totals, streak, askOpenTracker } from '../../core/bible/bibleReading';
import { practiceDays, weekOf } from '../../core/week.js';
import { savePendingGo } from '../live/liveNavigation.js';
import { LIVE_MOCK_PREVIEW_BUILD } from '../live/liveRoute.js';
import { practiceEnabled } from '../practice/practiceRoute';
import { PAGE_TIPS, resetTips } from '../../core/pageTips';
import PageTip from '../../shared/layout/PageTip.jsx';
import VoiceFlameSwitch from '../live/VoiceFlameSwitch.jsx';
import '../home/LearningDashboard.css';
import './ProfilePage.css';

const OwnerMenu = lazy(() => import('../live/OwnerMenu.jsx'));

// Profile (owner, Dec 15 2026: "work on profile"). Everything the person has
// done across the app, not only lessons: some people may never do lessons.
const store = () => { try { return learnerStorage(); } catch { return null; } };

// The owner's Profile has three sides, and opens on Admin. Everyone else's is one page.
// The server decides who he is; this device only remembers which way to open.
const ADMIN='jeremiah.admin.v1',SIDES=[['admin','Admin'],['study','My study'],['settings','Settings']];
const kept=(box,k,v)=>{try{const b=window[box];if(v!==undefined)b.setItem(k,v);return b.getItem(k);}catch{return null;}};
function useOwner(){
  const [o,setO]=useState({owner:LIVE_MOCK_PREVIEW_BUILD&&(ownerHere()||kept('localStorage',ADMIN)==='1'),model:'',failed:false}),[turn,setTurn]=useState(0);
  useEffect(()=>{
    if(!LIVE_MOCK_PREVIEW_BUILD)return undefined;
    let on=true;const again=()=>setTurn(n=>n+1);window.addEventListener('jeremiah:tools-open',again);
    createOwnerPasskeyClient().status().then(s=>{const model=s?.models?.teaching||'';if(!on)return;if(model)kept('localStorage',ADMIN,'1');setO(x=>({owner:x.owner||Boolean(model),model,failed:!model}));}).catch(()=>{if(on)setO(x=>({...x,failed:true}));});
    return()=>{on=false;window.removeEventListener('jeremiah:tools-open',again);};
  },[turn]);
  return o;
}

const Chevron = () => <span className="pf-go" aria-hidden="true">›</span>;

export default function ProfilePage({ onNavigate }) {
  const family = useContext(FamilyContext);
  const { owner, model, failed } = useOwner();
  const [side, setSide] = useState(() => kept('sessionStorage', 'jeremiah.profile.side') || 'admin');
  const show = (x) => !owner || side === x;
  const data = getLearningDashboard();
  const withPractice = practiceEnabled();
  const ledger = withPractice ? loadLedger(store()) : null;
  const learned = ledger ? learnedEntries(ledger).length : 0;
  const mastered = ledger ? masteredEntries(ledger).length : 0;
  const reading = loadReading();
  const readTotals = totals(reading, BIBLE_BOOKS);
  const readStreak = streak(reading);
  const [tipsReset, setTipsReset] = useState(false);

  const week = weekOf(practiceDays(store()), reading.days);
  const weekDone = week.filter((d) => d.done).length;
  const openTracker = () => { askOpenTracker(); onNavigate(ROUTES.BIBLE_SUPPORT); };

  const stats = [
    withPractice && { n: learned, label: learned === 1 ? 'Verse learned' : 'Verses learned', go: () => onNavigate(PRACTICE_NAV_ID) },
    { n: readTotals.read, label: readTotals.read === 1 ? 'Chapter read' : 'Chapters read', go: openTracker },
    { n: data.mastered, label: data.mastered === 1 ? 'Lesson mastered' : 'Lessons mastered', go: () => onNavigate(ROUTES.PROGRESS) },
  ].filter(Boolean);

  return <div className="ld-page ld-nav-page pf-page"><div className="ld-content">
    <header className="ld-header page-bar"><h1 className="page-bar-title">Profile<PageTip page="profile"/></h1></header>

    {family ? <section className="jf-current">
      <Portrait person={family.active}/>
      <div><strong>{family.active.name}</strong><small role="status">{family.status}</small></div>
      <button onClick={family.switchProfile}>Switch profile</button>
    </section> : new URLSearchParams(location.search).get('guest')==='1' && <a className="pf-row" href="/?account=1">Sign in or create an account</a>}
    {owner && <div className="pf-sides" role="group" aria-label="Profile">{SIDES.map(([id, label]) =>
      <button key={id} type="button" aria-pressed={side === id} onClick={() => { kept('sessionStorage', 'jeremiah.profile.side', id); setSide(id); }}>{label}</button>)}</div>}
    {owner && side === 'admin' && <Suspense fallback={null}><OwnerMenu model={model} failed={failed}/></Suspense>}
    {/* Owner, Dec 22 2026: "make it nice too". What you have done, then what is
        yours. Practice, Lessons and Bible are already in the menu below, so
        the numbers open them instead of a second list of the same places. */}
    {show('study') && <><section className="pf-hero" aria-labelledby="pf-hero-title">
      <h2 id="pf-hero-title">{weekDone ? weekDone === 7 ? 'Every day this week.' : `${weekDone} ${weekDone === 1 ? 'day' : 'days'} in the Word this week.` : 'A new week in the Word.'}</h2>
      <ol className="pf-week">{week.map((d) => <li key={d.key} className={(d.done ? 'is-done' : '') + (d.today ? ' is-today' : '')}>
        <span aria-hidden="true">{d.letter}</span><i aria-hidden="true">{d.done ? '✓' : ''}</i>
        <span className="sr-only">{`${d.name}${d.today ? ', today' : ''}: ${d.done ? 'done' : d.future ? 'still to come' : 'nothing marked'}`}</span></li>)}</ol>
      <div className="pf-stats">
        {stats.map((x) => <button type="button" key={x.label} onClick={x.go}><strong>{x.n.toLocaleString('en-US')}</strong><span>{x.label}</span></button>)}
      </div>
    </section>

    <section className="pf-section" aria-labelledby="pf-yours-title">
      <h2 id="pf-yours-title" className="pf-h">Yours</h2>
      {LIVE_MOCK_PREVIEW_BUILD && <button type="button" className="pf-row" onClick={() => onNavigate(ROUTES.NOTES)}>
        <SectionMark kind="notes" />
        <span className="pf-row-text"><strong>Sermon notes</strong>
          <small>Record a sermon and keep the summary</small></span>
        <Chevron/>
      </button>}
      {withPractice && <button type="button" className="pf-row" onClick={() => { savePendingGo(window.sessionStorage, { target: 'my_verses' }); onNavigate(PRACTICE_NAV_ID); }}>
        <SectionMark kind="practice" />
        <span className="pf-row-text"><strong>My verses</strong>
          <small>{learned ? `${learned} learned${mastered ? ` · ${mastered} mastered` : ''}` : 'Verses you learn are kept here'}</small></span>
        <Chevron/>
      </button>}
      <button type="button" className="pf-row" onClick={openTracker}>
        <SectionMark kind="tracker" />
        <span className="pf-row-text"><strong>Reading plan</strong>
          <small>{readStreak > 1 ? `${readStreak} days in a row` : readTotals.read ? `${readTotals.read} of ${readTotals.total.toLocaleString('en-US')} chapters` : 'Pick a plan and check off chapters'}</small></span>
        <Chevron/>
      </button>
      <button type="button" className="pf-row" onClick={() => onNavigate(ROUTES.PROGRESS)}>
        <SectionMark kind="progress" />
        <span className="pf-row-text"><strong>Lesson progress</strong>
          <small>{data.mastered || data.inProgress ? `${data.mastered} mastered · ${data.inProgress} started${data.reviewNeeded ? ` · ${data.reviewNeeded} to revisit` : ''}` : 'See where you are in each course'}</small></span>
        <Chevron/>
      </button>
    </section>

    </>}
    {show('settings') && <><section className="pf-section pf-settings" aria-labelledby="pf-settings-title">
      <h2 id="pf-settings-title" className="pf-h">Settings and help</h2>
      <VoiceFlameSwitch />
      {/* Always-available guide (owner, Dec 15 2026), folded into one line. */}
      <details className="pf-help"><summary>How the app works</summary>
        <dl>{PAGE_TIPS.map((t) => <div key={t.id}><dt>{t.title}</dt><dd>{t.text}</dd></div>)}</dl>
        <button type="button" className="ld-link ld-howto-reset" onClick={() => { resetTips(); setTipsReset(true); }}>{tipsReset ? 'Tips will show again on each page ✓' : 'Show tips again on each page'}</button>
      </details>
    </section>

    <p className="pf-privacy">{family?'Your progress is kept with your account. Sermon notes stay on this device.':'Kept in this browser on this device. Clearing your browser data removes it.'}</p></>}
  </div></div>;
}
