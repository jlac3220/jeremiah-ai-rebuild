import { NAV_ITEMS, navItems } from './navItems';
import { ROUTES } from '../../app/routes';
import NavFlame from '../../features/live/NavFlame.jsx';

// The Jeremiah flame (preview builds, owner switch in Profile) sits raised in
// the middle of the menu: talk to him from any screen (features/live).
const FLAME_AT = 2;
const HOME_PATH = NAV_ITEMS.find(item => item.id === ROUTES.HOME).path;
const CHAT_ITEM = Object.freeze({ id: ROUTES.ASK_JEREMIAH, label: 'Chat', path: 'M21 11.5c0 4.7-4 8.5-9 8.5-1.3 0-2.7-.3-3.8-.8L3 21l1.7-4.7A8.2 8.2 0 0 1 3 11.5C3 6.8 7 3 12 3s9 3.8 9 8.5Z' });
export default function BottomNav({ currentRoute, onNavigate }) {
 // The flame always sits dead-centre and the Ask tab steps aside (owner, Dec
 // 13: "Drop the Ask tab"; then "Ask Jeremiah would just pop in the middle
 // when the talk is turned off… a grayed out version of the same thing").
 // Voice on: tap to talk. Voice off: the same flame, grayed, opens typed Ask.
 //
 // Chat bottom left, Home top left (owner, Dec 14 2026: "put home in the top
 // left… put chat in bottom left (same as in the banner)"). Chat is the typed
 // Ask Jeremiah, the same place as the Home banner's Ask Jeremiah button.
 const items = [CHAT_ITEM, ...navItems().filter(item => item.id !== ROUTES.ASK_JEREMIAH && item.id !== ROUTES.HOME)];
 const columns = items.length + 1;
 const buttons = items.map(item=><button key={item.id} type="button" onClick={()=>onNavigate(item.id)} aria-current={currentRoute===item.id?'page':undefined}>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.path}/></svg>
  <span>{item.label}</span>
 </button>);
 buttons.splice(Math.min(Math.floor(buttons.length / 2), FLAME_AT), 0,
  <NavFlame key="jeremiah-flame" onAsk={() => onNavigate(ROUTES.ASK_JEREMIAH)} askCurrent={currentRoute === ROUTES.ASK_JEREMIAH} />);
 const onHome = currentRoute === ROUTES.HOME;
 return <>{!onHome && <button type="button" className="app-home-corner" onClick={() => onNavigate(ROUTES.HOME)} aria-label="Home">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={HOME_PATH}/></svg>
 </button>}{!onHome && currentRoute !== ROUTES.PROFILE && <button type="button" className="app-profile-corner" onClick={() => onNavigate(ROUTES.PROFILE)} aria-label="Open profile">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2"/></svg>
 </button>}<nav className="app-nav" aria-label="Main navigation"><div className="app-nav-rail" style={columns !== NAV_ITEMS.length ? { gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` } : undefined}>{buttons}</div></nav></>;
}
