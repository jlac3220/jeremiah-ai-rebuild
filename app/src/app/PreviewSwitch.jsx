// Persistent full-app navigation for Practice (outside AppShell).
// Fixed at the top so Home is reachable even inside a scrolled practice round.
const LINKS = [['home', 'Home'], ['classroom', 'Classroom'], ['practice', 'Practice'], ['askJeremiah', 'Ask'], ['bibleSupport', 'Bible']];
export default function PreviewSwitch({ current }) {
  return <>
    <div aria-hidden="true" style={{height:'calc(56px + env(safe-area-inset-top, 0px))'}}/>
    <nav aria-label="Preview navigation" data-preview-switch style={{position:'fixed',top:0,left:0,right:0,zIndex:10000,display:'flex',alignItems:'center',justifyContent:'center',gap:2,padding:'calc(5px + env(safe-area-inset-top, 0px)) 4px 5px',background:'#fff',borderBottom:'1px solid #e4e9f2',font:'600 .78rem/1.2 system-ui, sans-serif',boxShadow:'0 2px 8px #142b5010'}}>
      {LINKS.map(([id,label])=><a key={id} href={`#${id}`} aria-current={current===id?'page':undefined} onClick={()=>{window.scrollTo(0,0);}} style={{display:'flex',alignItems:'center',justifyContent:'center',minHeight:44,padding:'0 7px',borderRadius:10,textDecoration:'none',color:current===id?'#1463e8':'#475569',background:current===id?'#eff6ff':'transparent'}}>{label}</a>)}
    </nav>
  </>;
}
