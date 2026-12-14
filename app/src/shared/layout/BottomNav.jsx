import { NAV_ITEMS, navItems } from './navItems';
import { ROUTES } from '../../app/routes';
import NavFlame from '../../features/live/NavFlame.jsx';

// The Jeremiah flame (preview builds, owner switch in Profile) sits raised in
// the middle of the menu: talk to him from any screen (features/live).
const FLAME_AT = 2;
export default function BottomNav({ currentRoute, onNavigate }) {
 // The flame always sits dead-centre and the Ask tab steps aside (owner, Dec
 // 13: "Drop the Ask tab"; then "Ask Jeremiah would just pop in the middle
 // when the talk is turned off… a grayed out version of the same thing").
 // Voice on: tap to talk. Voice off: the same flame, grayed, opens typed Ask.
 const items = navItems().filter(item => item.id !== ROUTES.ASK_JEREMIAH);
 const columns = items.length + 1;
 const buttons = items.map(item=><button key={item.id} type="button" onClick={()=>onNavigate(item.id)} aria-current={currentRoute===item.id?'page':undefined}>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.path}/></svg>
  <span>{item.label}</span>
 </button>);
 buttons.splice(Math.min(Math.floor(buttons.length / 2), FLAME_AT), 0,
  <NavFlame key="jeremiah-flame" onAsk={() => onNavigate(ROUTES.ASK_JEREMIAH)} askCurrent={currentRoute === ROUTES.ASK_JEREMIAH} />);
 return <nav className="app-nav" aria-label="Main navigation"><div className="app-nav-rail" style={columns !== NAV_ITEMS.length ? { gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` } : undefined}>{buttons}</div></nav>;
}
