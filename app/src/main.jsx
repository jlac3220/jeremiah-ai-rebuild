import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './theme/jeremiahVisualSystem.css'
import './theme/jeremiahAppBrand.css'
import './theme/tactile.css'
import './theme/pageBars.css'

const preview = new URLSearchParams(location.search).get('account') === '1' && !location.hostname.startsWith('pilot.');
const Gate = lazy(()=>import('./account/AccountPreview.jsx'));
createRoot(document.getElementById('root')).render(
  <StrictMode>
    {preview ? <Suspense fallback={<p>Opening Jeremiah…</p>}><Gate><App /></Gate></Suspense> : <App />}
  </StrictMode>,
)
