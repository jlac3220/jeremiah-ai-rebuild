import {setFlameChapter} from '../live/liveVoiceStore.js';
import LogRange from './LogRange.jsx';
import {learnerStorage} from '../../account/learnerStorage.js';
import {BrandFlame} from '../../shared/brand/BrandLogo';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ROUTES } from "../../app/routes";
import {
  BIBLE_BOOKS,
  BIBLE_TRANSLATIONS,
  DEFAULT_BIBLE_TRANSLATION,
  findBibleBook,
  getBibleTranslation,
  getChapterVerses,
  loadBibleChapter,
  normalizeBibleBookName,
} from "../../core/bible/bibleCatalog";
import {
  clearBibleReaderIntent,
  getBibleReaderIntent,
} from "../../core/bible/bibleReaderIntent";
import "./BibleSupportPage.css";
import { PRACTICE_NAV_ID, PRACTICE_ICON } from "../../shared/layout/navItems";
import { practiceEnabled } from "../practice/practiceRoute";
import { buildPassageItem, PASSAGE_ERROR } from "../../core/practice/passageSource";
import { parseStandardReference, verifiedItemFor } from "../../core/practice/standardsPractice";
import { chooseDiscovery, noteActivity } from "../../core/lastActivity";
import "./BibleRedesign.css";
import ChapterPages from './ChapterPages.jsx';
import ListenBar from './ListenBar.jsx';
import {ReadAloudKey,ReadAloudMark,Speaker} from './ReadAloudMark.jsx';
import {aloudLabel,audioCount,getListen,hasAudio,listenPlace,jumpTo,loadListenIndex,queueListen,subscribeListen} from './bibleListen.js';
import ReadingTracker, {nextReading} from "./ReadingTracker.jsx";
import {
  loadReading, saveReading, isRead, markRead, unmarkRead, setPending, clearPending,
  takeOpenTracker, planToday,
} from "../../core/bible/bibleReading";
import PageTip from "../../shared/layout/PageTip.jsx";

const LAST_LOCATION_KEY = "jeremiah-bible-reader-last";

function readSavedLocation() {
  if (typeof window === "undefined") return null;
  try {
    const raw = learnerStorage().getItem(LAST_LOCATION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveLocation(location) {
  if (typeof window === "undefined") return;
  try { learnerStorage().setItem(LAST_LOCATION_KEY, JSON.stringify(location)); } catch { /* Storage optional */ }

}

export default function BibleSupportPage({ onNavigate }) {
  const initialIntentRef = useRef(getBibleReaderIntent());
  const savedLocationRef = useRef(readSavedLocation());
  const verseRefs = useRef({});

  const initialIntent = initialIntentRef.current;
  const savedLocation = savedLocationRef.current;
  const requestedBook = findBibleBook(initialIntent?.book || savedLocation?.book || "Genesis");
  const requestedTranslation = getBibleTranslation(
    initialIntent?.translation || savedLocation?.translation || DEFAULT_BIBLE_TRANSLATION
  );

  const [translationId, setTranslationId] = useState(requestedTranslation.id);
  const [bookIndex, setBookIndex] = useState(
    Math.max(0, BIBLE_BOOKS.findIndex((book) => book.bookId === requestedBook.bookId))
  );
  const [chapter, setChapter] = useState(() => {
    const requested = Number(initialIntent?.chapter || savedLocation?.chapter || 1);
    return Math.min(Math.max(requested || 1, 1), requestedBook.chapters);
  });
  const [highlightVerse, setHighlightVerse] = useState(() =>
    Number(initialIntent ? initialIntent.verse : savedLocation?.verse) || null
  );
  const [focusVerse, setFocusVerse] = useState(false);
  const [paged,setPaged]=useState(()=>{try{return localStorage.getItem('jeremiah.reader-mode')!=='scroll'}catch{return true}});
  const engagedPage=useRef(false);
  const [lastLeaf,setLastLeaf]=useState(false);
  const pageStart=useRef(null);
  function changeMode(){
    if(paged&&pageStart.current){setHighlightVerse(pageStart.current);setHighlightEnd(null)}
    try{localStorage.setItem('jeremiah.reader-mode',paged?'scroll':'pages')}catch{/* private mode */}
    setPaged(!paged);
    window.scrollTo(0,0);
  }
  const [practiceError, setPracticeError] = useState("");
  const readerTop = useRef(null);
  const [highlightEnd, setHighlightEnd] = useState(initialIntent?.endVerse || null);
  const [fontSize, setFontSize] = useState(1.08);
  const [showSize, setShowSize] = useState(false);
  const [sizeAt, setSizeAt] = useState({ top: 90, right: 16 });
  useEffect(() => {
    if (!showSize) return undefined;
    const close = () => setShowSize(false);
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [showSize]);
  const [bookData, setBookData] = useState(null);
  const [showTranslationPicker, setShowTranslationPicker] = useState(false);
  const [showBookPicker, setShowBookPicker] = useState(false);
  const [showChapterPicker, setShowChapterPicker] = useState(false);
  const [showAloud, setShowAloud] = useState(false);
  const [aloudTurn, setAloudTurn] = useState(0);
  const [bookQuery, setBookQuery] = useState("");
  const [readingProgress, setReadingProgress] = useState(0);
  const [loadingBook, setLoadingBook] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState("");
  // Reading tracker (owner, Dec 15 2026): marked by the reader, with reminders.
  const [reading, setReadingState] = useState(loadReading);
  const [view, setView] = useState(() => (takeOpenTracker() || !initialIntent?.book ? "tracker" : "read"));
  const [trackerTab,setTrackerTab]=useState('Today');
  const [askNext, setAskNext] = useState(false);
  const setReading = (next) => setReadingState(saveReading(next));

  const currentBook = BIBLE_BOOKS[bookIndex] || BIBLE_BOOKS[0];
  const chapterRead = isRead(reading, currentBook.name, chapter);
  // The verse being read aloud lights up and stays in view, unless they have
  // just scrolled somewhere themselves.
  const heard = useSyncExternalStore(subscribeListen, getListen, getListen);
  const heardVerse = heard.book === currentBook.name && heard.chapter === chapter && (heard.playing || heard.loading) ? heard.verse : null;
  const [readings, setReadings] = useState(null);
  // The recordings are King James only.
  const aloud = translationId === "kjv" ? readings : null;
  useEffect(() => { let live = true; loadListenIndex().then(x => { if (live) setReadings(x); }); return () => { live = false; }; }, []);
  const tapVerse = item => { if (jumpTo(currentBook.name, chapter, item.verse)) touched.current = 0; else focusOn(item); };
  const touched = useRef(0);
  useEffect(() => {
    const moved = () => { touched.current = Date.now(); };
    window.addEventListener("wheel", moved, {passive:true}); window.addEventListener("touchmove", moved, {passive:true});
    return () => { window.removeEventListener("wheel", moved); window.removeEventListener("touchmove", moved); };
  }, []);
  useEffect(() => {
    if (!heardVerse || paged || focusVerse || Date.now() - touched.current < 6000) return;
    verseRefs.current[heardVerse]?.scrollIntoView({behavior:"smooth", block:"center"});
  }, [heardVerse, paged, focusVerse]);
  // So the Jeremiah flame knows which chapter "this" means.
  const openChapter = view === "read" ? `${currentBook.name} ${chapter}` : null;
  useEffect(() => { setFlameChapter(openChapter); return () => setFlameChapter(null); }, [openChapter]);
  const nearEnd = paged ? lastLeaf && engagedPage.current : readingProgress >= 90;

  // Jeremiah's voice can open a chapter while this page is already showing
  // (features/live/liveNavigation.js openAppPlace).
  useEffect(() => {
    function openIntent() {
      const intent = getBibleReaderIntent();
      if (!intent?.book) return;
      setFocusVerse(false);
      setView("read");
      const book = findBibleBook(intent.book);
      setBookIndex(Math.max(0, BIBLE_BOOKS.findIndex((b) => b.bookId === book.bookId)));
      setChapter(Math.min(Math.max(Number(intent.chapter) || 1, 1), book.chapters));
      setHighlightEnd(intent.endVerse || null);
      setHighlightVerse(intent.verse ? Number(intent.verse) : null);
    }
    window.addEventListener("jeremiah:bible-intent", openIntent);
    return () => window.removeEventListener("jeremiah:bible-intent", openIntent);
  }, []);
  const activeTranslation = getBibleTranslation(translationId);

  useEffect(() => {
    let cancelled = false;

    async function loadCurrentBook() {
      pageStart.current=null;
      engagedPage.current=false;
      setLastLeaf(false);
      setLoadingBook(true);
      setError("");
      setBookData(null);

      try {
        const data = await loadBibleChapter(translationId, currentBook, chapter);
        if (!cancelled) setBookData(data);
      } catch (err) {
        if (!cancelled) {
          setError(
            err?.message ||
              "Could not load this translation. Check the connection and try again."
          );
        }
      } finally {
        if (!cancelled) setLoadingBook(false);
      }
    }

    if (view === 'read') loadCurrentBook();
    return () => {
      cancelled = true;
    };
  }, [translationId, currentBook.osis, chapter, reloadKey, view]);

  // Opening the Bible tab alone should not replace a learner's Continue action.
  const initialPage = useRef({book:currentBook.osis, chapter, translationId});
  const engaged = useRef(Boolean(initialIntent?.book));
  function readingAt(verse) {
    engaged.current = true;
    const label = currentBook.name + " " + chapter + (verse ? ":" + verse : "");
    saveLocation({translation:translationId, book:currentBook.name, chapter, verse});
    noteActivity({ kind:"bible", label });
  }
  useEffect(() => {
    if (!bookData || bookData.book !== currentBook.osis || bookData.chapter !== chapter ||
        bookData.translation !== translationId || view !== "read") return;
    const first=initialPage.current;
    if (engaged.current || first.book!==currentBook.osis || first.chapter!==chapter ||
        first.translationId!==translationId) readingAt(highlightVerse);
    if(paged)return;
    const record = () => {
      if(window.scrollY<36)return;
      readingAt(highlightVerse);
      window.removeEventListener("scroll",record);
    };
    window.addEventListener("scroll", record, {passive:true});
    return () => window.removeEventListener("scroll", record);
  }, [translationId, currentBook, chapter, bookData, view,paged]);

  useEffect(() => {
    if (paged || focusVerse || view !== "read" || !highlightVerse || !bookData) return;
    const timer = window.setTimeout(() => {
      verseRefs.current[highlightVerse]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 120);

    return () => window.clearTimeout(timer);
  }, [bookData, chapter, highlightVerse, focusVerse, view,paged]);

  useEffect(() => {
    function handleScroll() {
      const top = window.scrollY;
      const height = document.documentElement.scrollHeight - window.innerHeight;
      setReadingProgress(height > 0 ? Math.min(100, (top / height) * 100) : 0);
    }

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (focusVerse || view !== "read" || !bookData || chapterRead || !nearEnd) return;
    if (reading.pending?.book === currentBook.name && reading.pending?.chapter === chapter) return;
    setReading(setPending(reading, currentBook.name, chapter));
  }, [nearEnd, bookData, chapterRead, view, focusVerse]);

  useEffect(() => { setAskNext(false); }, [currentBook.name, chapter]);

  const chapterVerses = useMemo(
    () => getChapterVerses(bookData),
    [bookData, chapter]
  );

  const verseIndex = Math.max(0, chapterVerses.findIndex(v => v.verse === highlightVerse));
  const selected = chapterVerses[verseIndex];
  const reference = currentBook.name + " " + chapter + ":" + selected?.verse;
  function focusOn(item) {
    if (!item) return;
    setPracticeError("");
    setHighlightEnd(null);
    setHighlightVerse(item.verse);
    pageStart.current=item.verse;
    setFocusVerse(true);
    readingAt(item.verse);
    window.scrollTo({ top:0, behavior:"instant" });
    readerTop.current?.focus({preventScroll:true});
  }
  function askAboutVerse() {
    chooseDiscovery("ask", { reference, translation:translationId, text:selected.text });
    onNavigate(ROUTES.ASK_JEREMIAH);
  }
  function practiceVerse() {
    const passage = parseStandardReference(reference);
    const known = verifiedItemFor(passage);
    const result = known ? {item:known} : buildPassageItem({
      book:currentBook, chapter, from:selected.verse, verses:chapterVerses
    });
    if (!result.item) {
      setPracticeError(PASSAGE_ERROR[result.error] || "This verse is unavailable for practice.");
      return;
    }
    chooseDiscovery("practice", result.item);
    onNavigate(PRACTICE_NAV_ID);
  }

  const filteredBooks = useMemo(() => {
    const query = normalizeBibleBookName(bookQuery);
    if (!query) return BIBLE_BOOKS.map((book, index) => ({ ...book, index }));

    return BIBLE_BOOKS
      .map((book, index) => ({ ...book, index }))
      .filter((book) => {
        const labels = [book.name, book.osis, ...(book.aliases || [])];
        return labels.some((label) => normalizeBibleBookName(label).includes(query));
      });
  }, [bookQuery]);

  const intent = initialIntentRef.current;
  const canGoPrev = bookIndex > 0 || chapter > 1;
  const canGoNext =
    bookIndex < BIBLE_BOOKS.length - 1 || chapter < currentBook.chapters;

  function closeSheets() {
    setShowTranslationPicker(false);
    setShowBookPicker(false);
    setShowChapterPicker(false);
    setShowAloud(false);
  }

  // "Read to me" offers only the chapters he has recorded (owner, Dec 31 2026).
  // Picking one opens it and he starts, from where they stopped if they did.
  function readToMe(bookName, ch) {
    closeSheets();
    setTranslationId("kjv");
    queueListen({book:bookName, chapter:ch, verse:listenPlace(bookName, ch)?.verse || 1});
    setAloudTurn(n => n + 1);
    openFromTracker(bookName, ch);
  }

  function selectTranslation(nextId) {
    setPracticeError("");
    setTranslationId(nextId);
    setShowTranslationPicker(false);
  }

  function selectBook(index) {
    const book = BIBLE_BOOKS[index];
    if (!book) return;
    setBookIndex(index);
    setChapter(1);
    setHighlightEnd(null);
    setHighlightVerse(null);
    setFocusVerse(false);
    setShowBookPicker(false);
    setBookQuery("");
    if (book.chapters > 1) setShowChapterPicker(true); else selectChapter(1);
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function selectChapter(nextChapter) {
    setChapter(nextChapter);
    engaged.current = true;
    setHighlightEnd(null);
    setHighlightVerse(null);
    setFocusVerse(false);
    setShowChapterPicker(false);
    setView('read');
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function goPrevious() {
    if (!canGoPrev) return;
    setHighlightEnd(null);
    setHighlightVerse(null);
    setFocusVerse(false);

    if (chapter > 1) {
      setChapter((value) => value - 1);
    } else {
      const nextIndex = bookIndex - 1;
      setBookIndex(nextIndex);
      setChapter(BIBLE_BOOKS[nextIndex]?.chapters || 1);
    }

    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function markChapter(book = currentBook.name, ch = chapter) {
    if (book===currentBook.name && ch===chapter) readingAt(paged?pageStart.current||highlightVerse:highlightVerse);
    setReading(markRead(reading, book, ch));
  }

  function openFromTracker(bookName, ch, verse = null) {
    const index = BIBLE_BOOKS.findIndex((b) => b.name === bookName);
    if (index < 0) return;
    setBookIndex(index);
    engaged.current=true;
    setChapter(ch);
    setHighlightEnd(null);
    setHighlightVerse(verse);
    setAskNext(false);
    setFocusVerse(false);
    setView("read");
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function chooseView(tab) {
    if(tab==="Read"){
      if(view==="read"){
        setFocusVerse(false);
        window.scrollTo({top:0,behavior:"auto"});
        return;
      }
      const location=readSavedLocation();
      const target=location||reading.pending||nextReading(reading,null,planToday(reading,BIBLE_BOOKS,new Date()));
      openFromTracker(target.book,target.chapter,target.verse||null);
      return;
    }
    setTrackerTab(tab);
    setAskNext(false);
    setShowSize(false);
    setView("tracker");
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  // Moving on after reading most of a chapter: ask once whether to mark it.
  function tryNext() {
    if (!chapterRead && (paged ? lastLeaf : readingProgress >= 50) && !error && bookData) {
      setAskNext(true);
      if(paged)requestAnimationFrame(()=>document.querySelector('.br-page .rd-ask[role=alertdialog]')?.scrollIntoView({block:'center'}));
      return;
    }
    goNext();
  }

  function goNext() {
    setAskNext(false);
    if (!canGoNext) return;
    setHighlightEnd(null);
    setHighlightVerse(null);
    setFocusVerse(false);

    if (chapter < currentBook.chapters) {
      setChapter((value) => value + 1);
    } else {
      setBookIndex((value) => value + 1);
      setChapter(1);
    }

    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function returnFromReader() {
    const target = intent?.returnRoute || ROUTES.HOME;
    clearBibleReaderIntent();
    onNavigate?.(target);
  }

  const hasSheetOpen =
    showTranslationPicker || showBookPicker || showChapterPicker || showAloud;

  return (
    <div className={"br-page edition"+(view==="tracker"?" ledger-open":"")+(paged&&view==="read"&&!focusVerse?" is-paged":"")}>
      <div hidden={focusVerse||paged||view==="tracker"} className="br-read-progress" style={{ width: `${readingProgress}%` }} />

      <header className="br-topbar page-bar">
        <button
          type="button"
          className="br-back"
          onClick={returnFromReader}
          aria-label={intent?.returnRoute===ROUTES.ASK_JEREMIAH ? "Return to Ask Jeremiah" : intent?.returnRoute ? "Return to Classroom" : "Return home"}
        >
          ←
        </button>

        <button
          type="button"
          className="br-top-title"
          onClick={() => setShowTranslationPicker(true)}
          aria-label="Choose Bible translation"
        >
          <strong className="br-brand-title"><BrandFlame />Bible</strong>
          <small>
            {activeTranslation.shortName}
            <span> · {activeTranslation.name}</span>
            <i>⌄</i>
          </small>
        </button>
        <PageTip page="bible" />
          {/* Text size lives in the bar, not over the verses (owner, Dec 15 2026: "pretty busy"). */}
          {view !== "tracker" && (
            <div className="br-size">
              <button
                type="button"
                className={`br-size-toggle${showSize ? " is-open" : ""}`}
                onClick={(e) => {
                  // Pinned just under the bar so the page can't cover it.
                  const r = e.currentTarget.getBoundingClientRect();
                  const bar = e.currentTarget.closest(".page-bar")?.getBoundingClientRect();
                  setSizeAt({ top: (bar?.bottom ?? r.bottom) + 10, right: Math.max(window.innerWidth - r.right, 8) });
                  setShowSize((v) => !v);
                }}
                aria-expanded={showSize}
                aria-label="Text size"
              >
                <span aria-hidden="true">A<small>a</small></span>
              </button>
              {showSize && createPortal(
                <div className="br-size-pop" role="group" aria-label="Text size"
                  style={{ "--size-top": `${sizeAt.top}px`, "--size-right": `${sizeAt.right}px` }}>
                  <button
                    type="button"
                    onClick={() => setFontSize((value) => Math.max(0.9, +(value - 0.1).toFixed(2)))}
                    disabled={fontSize <= 0.9}
                    aria-label="Decrease text size"
                  >
                    A−
                  </button>
                  <button
                    type="button"
                    onClick={() => setFontSize((value) => Math.min(1.5, +(value + 0.1).toFixed(2)))}
                    disabled={fontSize >= 1.5}
                    aria-label="Increase text size"
                  >
                    A+
                  </button>
                </div>,
                document.body
              )}
            </div>
          )}
      </header>

      <div className="bv-layout">
      <nav className="bv-side" aria-label={`Chapters of ${currentBook.name}`}>
        <span className="bv-side-eyebrow">
          {currentBook.testament === "OT" ? "Old Testament" : "New Testament"}
        </span>
        <button type="button" className="bv-side-book" onClick={() => setShowBookPicker(true)}>
          <strong>{currentBook.name}</strong>
          <small>{currentBook.chapters} {currentBook.chapters === 1 ? "chapter" : "chapters"} · Change book</small>
        </button>
        <div className="bv-side-grid">
          {Array.from({ length: currentBook.chapters }, (_, index) => index + 1).map((number) => (
            <button
              type="button"
              key={number}
              className={number === chapter ? "is-current" : ""}
              aria-current={number === chapter ? "page" : undefined}
              aria-label={`${currentBook.name} ${number}${aloudLabel(aloud,currentBook.name,number)}`}
              onClick={() => selectChapter(number)}
            >
              {number}<ReadAloudMark all={aloud} book={currentBook.name} chapter={number}/>
            </button>
          ))}
        </div>
        <ReadAloudKey all={aloud} book={currentBook.name}/>
      </nav>
      <main className="br-shell">
        {(view==='read'||trackerTab!=='Today')&&<nav className="bible-views" aria-label="Bible sections">
          {['Today','Read','Books','Calendar'].map(t=><button type="button" key={t}
            aria-current={t===(view==='read'?'Read':trackerTab)?'page':undefined}
            onClick={()=>chooseView(t)}>{t}</button>)}
        </nav>}
        {view === "tracker" ? (
          <ReadingTracker
            tab={trackerTab} onTab={chooseView} onChoose={()=>setShowBookPicker(true)}
            onReadToMe={readings&&Object.keys(readings).length?()=>setShowAloud(true):null}
            reading={reading} aloud={aloud}
            setReading={setReading}
            onOpen={openFromTracker}
            location={readSavedLocation()}
          />
        ) : (<>
        <div className="edition-bar">
          <button type="button" className="edition-view" onClick={focusVerse?()=>setFocusVerse(false):changeMode}>
           <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d={paged&&!focusVerse?'M4 5h16M4 10h16M4 15h16M4 20h10':'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15'}/>
           </svg>
           {focusVerse?'Chapter':paged?'Scroll':'Pages'}
          </button>
          <h1><button type="button" className="bv-title" onClick={()=>setShowBookPicker(true)}
           aria-label={`${currentBook.name} ${chapter}. Change book or chapter`}>
            <span>{currentBook.name} <em>{chapter}</em></span>
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="m6 9 6 6 6-6"/></svg>
          </button>
           <small className="chapter-tally">{chapterRead?'✓ Read · ':''}{reading.read[currentBook.name]?.length||0} of {currentBook.chapters} chapters read</small>
          </h1>
          <LogRange compact reading={reading} setReading={setReading} book={currentBook.name} chapter={chapter}/>
        </div>
        {translationId==="kjv" && !focusVerse && <ListenBar key={aloudTurn} book={currentBook.name} chapter={chapter} read={chapterRead} onFinished={()=>markChapter()} onNext={goNext}/>}


        {/* Reminder: they reached the end of a chapter last time but did not mark it. */}
        {!focusVerse && reading.pending && !(reading.pending.book === currentBook.name && reading.pending.chapter === chapter) && (
          <div className="rd-ask" role="note">
            <p>Did you finish {reading.pending.book} {reading.pending.chapter}?</p>
            <div>
              <button type="button" className="rd-btn" onClick={() => markChapter(reading.pending.book, reading.pending.chapter)}>Yes, mark as read</button>
              <button type="button" className="rd-btn is-quiet" onClick={() => setReading(clearPending(reading))}>Not yet</button>
            </div>
          </div>
        )}

        {error && (
          <div className="br-error bv-error" role="alert">
            <span className="bv-error-mark" aria-hidden="true">!</span>
            <strong>This chapter did not load.</strong>
            <p>{error} Your place is kept; try again when the connection returns.</p>
            <button type="button" onClick={() => setReloadKey((value) => value + 1)}>
              Try again
            </button>
          </div>
        )}

        {loadingBook ? (
          <div className="br-loading">
            <span />
            Loading {activeTranslation.shortName}…
          </div>
        ) : !error && focusVerse && selected ? (
          <section className="jr-focus" style={{ "--reader-font-size": `${fontSize}rem` }} aria-label="Verse by verse">
            <div aria-live="polite" aria-atomic="true">
              <h2 ref={readerTop} tabIndex={-1}>Verse {selected.verse}</h2>
              <blockquote>{selected.text}</blockquote>
            </div>
            <div className="jr-turn">
              <button type="button" disabled={!verseIndex} onClick={()=>focusOn(chapterVerses[verseIndex-1])} aria-label="Previous verse">←</button>
              <span>{verseIndex+1} of {chapterVerses.length}</span>
              <button type="button" disabled={verseIndex+1===chapterVerses.length} onClick={()=>focusOn(chapterVerses[verseIndex+1])} aria-label="Next verse">→</button>
            </div>
            <div className="jr-actions">
              <button type="button" onClick={askAboutVerse}><BrandFlame/>Ask Jeremiah</button>
              {practiceEnabled() && translationId==="kjv" && <button type="button" onClick={practiceVerse}>
                <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={PRACTICE_ICON}/></svg>Practice
              </button>}
            </div>
            {practiceError && <p role="alert">{practiceError}</p>}
            {translationId==="kjv" && hasAudio(readings,currentBook.name,chapter) && <button type="button" className="jr-context" onClick={()=>{queueListen({book:currentBook.name,chapter,verse:selected.verse});setFocusVerse(false);}}>Listen from here</button>}
            <button type="button" className="jr-context" onClick={()=>setFocusVerse(false)}>Read in context</button>
          </section>
        ) : !error && paged && chapterVerses.length ? (
          <ChapterPages key={currentBook.osis+chapter+translationId} verses={chapterVerses} fontSize={fontSize}
           highlight={highlightVerse} end={highlightEnd} focus={tapVerse} heard={heardVerse}
           label={`${currentBook.name} chapter ${chapter}, ${activeTranslation.name}`}
           onTurn={verse=>{pageStart.current=verse;engagedPage.current=true;readingAt(verse)}}
           onLast={setLastLeaf} previous={goPrevious} next={tryNext} canPrev={canGoPrev} canNext={canGoNext}
           read={chapterRead} showProgress={()=>chooseView('Today')} mark={()=>markChapter()} undo={()=>setReading(unmarkRead(reading,currentBook.name,chapter))}/>
        ) : !error ? (
          <article
            className="br-scripture"
            style={{ "--reader-font-size": `${fontSize}rem` }}
            aria-label={`${currentBook.name} chapter ${chapter}, ${activeTranslation.name}`}
          >
            {chapterVerses.map((item) => {
              const highlighted = highlightVerse != null && item.verse >= highlightVerse && item.verse <= (highlightEnd || highlightVerse);

              return (
                <p
                  key={item.verse}
                  ref={(element) => {
                    verseRefs.current[item.verse] = element;
                  }}
                  className={[highlighted && !heardVerse && "is-highlighted", heardVerse===item.verse && "is-heard"].filter(Boolean).join(" ")}
                  role="button" tabIndex={0}
                  onClick={() => { if (!window.getSelection()?.toString()) tapVerse(item); }}
                  onKeyDown={event => {
                    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); tapVerse(item); }
                  }}
                >
                  <sup>{item.verse}</sup>
                  <span>{item.text}</span>
                </p>
              );
            })}
          </article>
        ) : null}

        {!paged && !focusVerse && !error && bookData && (
          <div className={`rd-mark${chapterRead ? " is-read" : nearEnd ? " is-near" : ""}`}>
            {chapterRead ? <>
              <p>✓ {currentBook.name} {chapter} read</p>
              <button type="button" className="rd-btn" onClick={()=>chooseView('Today')}>View progress</button>
              <button type="button" className="rd-btn is-quiet" onClick={() => setReading(unmarkRead(reading, currentBook.name, chapter))}>Undo</button>
            </> : <>
              <p>Finished {currentBook.name} {chapter}?<small>Mark it so it counts toward your reading.</small></p>
              <button type="button" className="rd-btn" onClick={() => markChapter()}>Mark as read</button>
            </>}
          </div>
        )}

        {focusVerse ? null : askNext ? (
          <div className="rd-ask" role="alertdialog" aria-label="Mark this chapter as read?">
            <p>Mark {currentBook.name} {chapter} as read before moving on?</p>
            <div>
              <button type="button" className="rd-btn" onClick={() => { markChapter(); goNext(); }}>Mark and go to next</button>
              <button type="button" className="rd-btn is-quiet" onClick={() => { setReading(clearPending(reading)); goNext(); }}>Next without marking</button>
            </div>
          </div>
        ) : paged ? null : (
        <nav className="br-chapter-nav" aria-label="Chapter navigation">
          <button type="button" onClick={goPrevious} disabled={!canGoPrev}>
            <span>←</span>
            <div>
              <small>Previous</small>
              <strong>Chapter</strong>
            </div>
          </button>

          <span>{currentBook.name} {chapter}</span>

          <button type="button" onClick={tryNext} disabled={!canGoNext}>
            <div>
              <small>Next</small>
              <strong>Chapter</strong>
            </div>
            <span>→</span>
          </button>
        </nav>
        )}
        </>)}
      </main>
      </div>

      {hasSheetOpen && (
        <button
          type="button"
          className="br-sheet-backdrop"
          aria-label="Close picker"
          onClick={closeSheets}
        />
      )}

      <aside
        className={`br-sheet ${showTranslationPicker ? "is-open" : ""}`}
        aria-hidden={!showTranslationPicker}
      >
        <div className="br-sheet-handle" />
        <div className="br-sheet-header">
          <div>
            <small>Bible translation</small>
            <strong>Choose a version</strong>
          </div>
          <button type="button" onClick={() => setShowTranslationPicker(false)} aria-label="Close">
            ×
          </button>
        </div>

        <div className="br-translation-list">
          {BIBLE_TRANSLATIONS.map((translation) => (
            <button
              type="button"
              key={translation.id}
              className={translation.id === translationId ? "is-current" : ""}
              onClick={() => selectTranslation(translation.id)}
            >
              <span className="br-translation-badge">{translation.shortName}</span>
              <div>
                <strong>{translation.name}</strong>
                <small>{translation.year} · {translation.editionNote}</small>
              </div>
              <i>{translation.id === translationId ? "✓" : "→"}</i>
            </button>
          ))}
        </div>

        <p className="br-source-note">
          These editions are public-domain texts from eBible.org. Each chapter is cached after it is opened,
          so returning to it is fast.
        </p>
      </aside>

      <aside className={`br-sheet ${showAloud ? "is-open" : ""}`} aria-hidden={!showAloud}>
        <div className="br-sheet-handle" />
        <div className="br-sheet-header">
          <div>
            <small>Jeremiah reads the King James Bible</small>
            <strong>Read to me</strong>
          </div>
          <button type="button" onClick={() => setShowAloud(false)} aria-label="Close">×</button>
        </div>
        {showAloud && BIBLE_BOOKS.filter(b => audioCount(readings, b.name)).map(b => (
          <section className="ra-list" key={b.osis} aria-label={b.name}>
            {Array.from({length:b.chapters}, (_, i) => i + 1).filter(ch => hasAudio(readings, b.name, ch)).map(ch => {
              const from = listenPlace(b.name, ch)?.verse;
              return <button type="button" key={ch} onClick={() => readToMe(b.name, ch)}>
                <Speaker/><strong>{b.name} {ch}</strong>
                <small>{from > 1 ? `From verse ${from}` : isRead(reading, b.name, ch) ? "✓ Read" : ""}</small>
              </button>;
            })}
          </section>
        ))}
        <p className="ra-more">More chapters will show up here as he records them.</p>
      </aside>

      <aside
        className={`br-sheet ${showBookPicker ? "is-open" : ""}`}
        aria-hidden={!showBookPicker}
      >
        <div className="br-sheet-handle" />
        <div className="br-sheet-header">
          <div>
            <small>Choose a book</small>
            <strong>66 books</strong>
          </div>
          <button type="button" onClick={() => setShowBookPicker(false)} aria-label="Close">
            ×
          </button>
        </div>

        <input
          className="br-book-search"
          value={bookQuery}
          onChange={(event) => setBookQuery(event.target.value)}
          placeholder="Find a book…"
        />

        {Object.keys(readings||{}).length>0 && <button type="button" className="ra-open" onClick={()=>{setShowBookPicker(false);setShowAloud(true);}}><Speaker/>Only chapters Jeremiah can read to me</button>}
        <div className="br-book-list">
          {filteredBooks.map((book) => (
            <button
              type="button"
              key={book.osis}
              className={book.index === bookIndex ? "is-current" : ""}
              onClick={() => selectBook(book.index)}
            >
              <span>{book.name}</span>
              <small>{audioCount(aloud,book.name)>0 && <em className="ra-count"><Speaker/>{audioCount(aloud,book.name)} to hear</em>}{book.chapters} {book.chapters === 1 ? "chapter" : "chapters"}</small>
            </button>
          ))}
        </div>
      </aside>

      <aside
        className={`br-sheet ${showChapterPicker ? "is-open" : ""}`}
        aria-hidden={!showChapterPicker}
      >
        <div className="br-sheet-handle" />
        <div className="br-sheet-header">
          <div>
            <small>{currentBook.name}</small>
            <strong>Choose a chapter</strong>
          </div>
          <button type="button" onClick={() => setShowChapterPicker(false)} aria-label="Close">
            ×
          </button>
        </div>

        <div className="br-chapter-grid">
          {Array.from({ length: currentBook.chapters }, (_, index) => index + 1).map(
            (number) => (
              <button
                type="button"
                key={number}
                className={number === chapter ? "is-current" : ""}
                aria-label={`${currentBook.name} ${number}${aloudLabel(aloud,currentBook.name,number)}`}
                onClick={() => selectChapter(number)}
              >
                {number}<ReadAloudMark all={aloud} book={currentBook.name} chapter={number}/>
              </button>
            )
          )}
        </div>
        <ReadAloudKey all={aloud} book={currentBook.name}/>
      </aside>
    </div>
  );
}
