import { useSyncExternalStore } from 'react';
import { NAV_ITEMS, navItems } from './navItems';
import NavFlame from '../../features/live/NavFlame.jsx';
import { getVoice, subscribeVoice } from '../../features/live/liveVoiceStore.js';

// The Jeremiah flame (preview builds, owner switch in Profile) sits raised in
// the middle of the menu: talk to him from any screen (features/live).
const FLAME_AT = 2;
export default function BottomNav({ currentRoute, onNavigate }) {
 const items = navItems();
 const flame = useSyncExternalStore(subscribeVoice, getVoice, getVoice).enabled;
 const columns = items.length + (flame ? 1 : 0);
 const buttons = items.map(item=><button key={item.id} type="button" onClick={()=>onNavigate(item.id)} aria-current={currentRoute===item.id?'page':undefined}>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.path}/></svg>
  <span>{item.label}</span>
 </button>);
 if (flame) buttons.splice(Math.min(FLAME_AT, buttons.length), 0, <NavFlame key="jeremiah-flame" />);
 return <nav className="app-nav" aria-label="Main navigation"><div className="app-nav-rail" style={columns !== NAV_ITEMS.length ? { gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` } : undefined}>{buttons}</div></nav>;
}
