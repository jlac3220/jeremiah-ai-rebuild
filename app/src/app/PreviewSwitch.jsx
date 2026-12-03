// Preview navigation shown above Practice, which runs outside the app shell:
// Home, Classroom and Practice. Links only; the Practice header keeps the
// original Jeremiah flame, and nothing inside the Practice screen changes.
const LINKS = [['home', 'Home'], ['classroom', 'Classroom'], ['practice', 'Practice']];
export default function PreviewSwitch({ current }) {
  return <nav aria-label="Preview navigation" data-preview-switch style={{ position: 'sticky', top: 0, zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, padding: '6px 12px', background: 'rgba(255,255,255,.96)', borderBottom: '1px solid #e4e9f2', font: '600 .85rem/1.2 var(--font-body, system-ui, sans-serif)', WebkitBackdropFilter: 'blur(12px)', backdropFilter: 'blur(12px)' }}>
    {LINKS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={current === id ? 'page' : undefined} style={{ padding: '8px 10px', borderRadius: 10, textDecoration: 'none', color: current === id ? '#1463e8' : '#475569', background: current === id ? '#eff6ff' : 'transparent' }}>{label}</a>)}
  </nav>;
}
