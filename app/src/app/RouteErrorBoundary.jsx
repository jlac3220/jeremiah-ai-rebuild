import { Component } from 'react';

// Keeps one failing screen from blanking the whole app. Two real causes seen:
// a stored record this build cannot read, and a code chunk that no longer
// exists after a new preview deployment ("Failed to fetch dynamically
// imported module"). Either way the learner gets a way back, never a blank page.
export default class RouteErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('[jeremiah] screen failed to load:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    const name = this.props.name || 'This screen';
    return <main role="alert" data-route-error style={{ maxWidth: 520, margin: '15vh auto 0', padding: '0 20px', font: '400 1rem/1.5 var(--font-body, system-ui, sans-serif)', color: '#0f172a' }}>
      <h1 style={{ fontSize: '1.35rem', margin: '0 0 8px' }}>{name} could not open.</h1>
      <p style={{ margin: '0 0 18px', color: '#475569' }}>Reload to try again. Your progress on this device is kept.</p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => window.location.reload()} style={{ padding: '10px 18px', borderRadius: 12, border: 0, background: '#1463e8', color: '#fff', font: 'inherit', fontWeight: 700, cursor: 'pointer' }}>Reload</button>
        <a href="#home" onClick={() => this.setState({ error: null })} style={{ padding: '10px 18px', borderRadius: 12, border: '1px solid #cbd5e1', color: '#0f172a', textDecoration: 'none', fontWeight: 700 }}>Go to Home</a>
      </div>
    </main>;
  }
}
