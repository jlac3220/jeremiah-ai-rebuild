import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './theme/jeremiahVisualSystem.css'
import './theme/jeremiahAppBrand.css'
import './theme/tactile.css'
import './theme/pageBars.css'
import './theme/pagePolish.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
