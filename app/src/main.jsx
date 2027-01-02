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
import {invitation,memberHere,takeInvitation} from './account/member.js'
import {ownerHere} from './features/live/ownerPasskeyClient.js'
import {LIVE_MOCK_PREVIEW_BUILD} from './features/live/liveRoute.js'
// On the trial link everyone signs in (owner, Dec 31 2026: "I don’t want them to login as a
// guest"); only the owner's own device, which uses his passkey, opens without it. Elsewhere
// accounts open from an invitation, for someone who already joined on this device, or from
// Sign in (?account=1), and ?guest=1 skips them.
const query = new URLSearchParams(location.search);
if (!isStandalonePilot()) takeInvitation();
const signIn = LIVE_MOCK_PREVIEW_BUILD && !ownerHere();
const preview = !isStandalonePilot() && (signIn || query.get('account') === '1' || location.hash === '#how-it-works' || (query.get('guest') !== '1' && (memberHere() || Boolean(invitation()))));
const Gate = lazy(()=>import('./account/AccountPreview.jsx'));
// A link to one message's notes opens just those notes (owner, Jan 2 2027).
const notesId = document.querySelector('meta[name=jeremiah-notes]')?.content;
const SharedNotes = lazy(()=>import('./features/share/SharedNotes.jsx'));
createRoot(document.getElementById('root')).render(
  <StrictMode>
    {notesId ? <Suspense fallback={<p>Opening the notes…</p>}><SharedNotes id={notesId}/></Suspense> : preview ? <Suspense fallback={<p>Opening Jeremiah…</p>}><Gate><App /></Gate></Suspense> : <App />}
  </StrictMode>,
)
