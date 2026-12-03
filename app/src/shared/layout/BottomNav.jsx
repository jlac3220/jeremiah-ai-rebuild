import { NAV_ITEMS, navItems } from './navItems';

export default function BottomNav({ currentRoute, onNavigate }) {
 const items = navItems();
 return <nav className="app-nav" aria-label="Main navigation"><div className="app-nav-rail" style={items.length !== NAV_ITEMS.length ? { gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))` } : undefined}>{items.map(item=><button key={item.id} type="button" onClick={()=>onNavigate(item.id)} aria-current={currentRoute===item.id?'page':undefined}>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.path}/></svg>
  <span>{item.label}</span>
 </button>)}</div></nav>;
}
