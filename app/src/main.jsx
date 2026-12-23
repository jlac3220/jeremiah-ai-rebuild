import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './theme/jeremiahVisualSystem.css'
import './theme/jeremiahAppBrand.css'
import './theme/tactile.css'
import './theme/pageBars.css'
import './theme/fire.css'
import './theme/sections.css'
import './theme/immersive.css'
import './theme/connected.css'
import './theme/pcLayout.css'

import {isStandalonePilot} from './features/pilot/standalonePilot.js'
const preview = !isStandalonePilot() && new URLSearchParams(location.search).get('account') === '1';
const Gate = lazy(()=>import('./account/AccountPreview.jsx'));
createRoot(document.getElementById('root')).render(
  <StrictMode>
    {preview ? <Suspense fallback={<p>Opening Jeremiah…</p>}><Gate><App /></Gate></Suspense> : <App />}
  </StrictMode>,
)
