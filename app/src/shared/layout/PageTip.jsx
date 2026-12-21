import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tipFor, tipSeen, markTipSeen } from '../../core/pageTips';
import './PageTip.css';

// A "?" beside the page title. The first time the page is opened the tip
// opens automatically except in the main study areas, where it would obscure the controls.
export default function PageTip({ page }) {
  const tip = tipFor(page);
  const [open, setOpen] = useState(() => !!tip && !['ask','bible','practice','lessons'].includes(page) && !tipSeen(page));
  const btn = useRef(null);
  const [pos, setPos] = useState(null);

  // Sit just under this page's bar, centred on it (Ask's bar is narrower on PC).
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const bar = btn.current?.closest('.page-bar');
      if (!bar) return;
      const r = bar.getBoundingClientRect();
      setPos({ top: Math.max(r.bottom, 0) + 12, left: r.left + r.width / 2 });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place); };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!tip) return null;
  function close() { markTipSeen(page); setOpen(false); }

  return <>
    <button ref={btn} type="button" className={'page-tip-q' + (open ? ' is-open' : '')}
      aria-label={`How ${tip.title} works`} aria-expanded={open}
      onClick={() => (open ? close() : setOpen(true))}>?</button>
    {open && typeof document !== 'undefined' && createPortal(
      <div className="page-tip" role="dialog" style={pos || undefined} aria-label={`${tip.title} tip`}>
        <p className="page-tip-eyebrow">How it works</p>
        <p className="page-tip-text">{tip.text}</p>
        <button type="button" className="page-tip-ok" onClick={close}>Got it</button>
      </div>, document.body)}
  </>;
}
