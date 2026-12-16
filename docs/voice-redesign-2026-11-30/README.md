# OG.1 voice workspace redesign (Nov 30 2026)

Before/after at 390px (synthetic speech, Deut 6:4 recall). Screens: idle, listening, after Stop.

## First-tap reliability
- "Listening" appears only after `onaudiostart` (or the first words / `onspeechstart`). Until then the mic shows "Getting the microphone ready…".
- If the recognizer reports `onstart` but never captures within 2.5 s, Jeremiah restarts it once, silently. If it still isn't capturing, it stops and says "The microphone didn't start. Tap it again to speak." It never loops.

## Permission prompts (browser-controlled)
Jeremiah asks for nothing until the learner taps the mic. (Updated below: the tap now makes the browser's permission request explicit before recognition starts.) The remaining prompts come from Safari:
- Safari asks per website. Every Vercel preview URL is a different website, so each new preview asks again. The production domain would ask once.
- To stop repeat prompts on one site: Safari › aA › Website Settings › Microphone › Allow (or Settings › Apps › Safari › Microphone › Allow).
- Speech recognition (Siri/Dictation) permission is a separate iOS prompt and cannot be pre-granted by a web page. Nothing here bypasses consent.

## First grant fix (Nov 30 2026, after the real iPhone retest of `0adbea6`)
**Root cause.** On the first tap the recognizer was started before the microphone was granted. Safari showed its prompt while the recognizer had already "started", so:
1. The 2.5 s readiness watchdog ran *during* the prompt (people take longer than 2.5 s to answer it) and silently restarted the recognizer. Restarting while the prompt was open could raise the prompt again, which is one app-caused source of the repeated prompts.
2. The recognizer created before the grant never received audio, so the learner had to stop and tap again.

**Fix.** States are now: idle → *asking permission* → getting ready → listening (audio confirmed) → finishing / failure.
- If the microphone isn't already known to be granted, the tap first calls `getUserMedia({audio:true})`. That shows the browser's own prompt, and the status reads "Allow the microphone when your browser asks." No recognizer exists yet and the mic button is disabled.
- On grant, the stream is released at once. After a 200 ms settle, recognition starts **in the same tap**. The readiness watchdog only starts after this point.
- The grant is remembered for the page load, so later answers skip the step. If the Permissions API already reports `granted`, the step is skipped entirely.
- On denial: the denied message is shown, no recognizer is started, and typing takes over. "Try voice again" asks again, because the learner chose it.

**Considered and rejected.**
- *Keeping one microphone stream open for the whole session* would avoid re-asking, but it means holding the microphone (with the iOS orange dot) between answers. That is recording when the learner hasn't asked, which is not allowed.
- *Recording audio and transcribing on a server* (an alternative capture path) is the paid, off-device option that needs owner approval. It is not built.

**What the browser controls (cannot be suppressed by a page).**
- Safari's per-site microphone prompt. With the default "Ask", Safari may ask again after a reload or on a new day, and each Vercel preview URL counts as a new site. Safari › aA › Website Settings › Microphone › Allow stops it for that site.
- iOS Speech Recognition permission: a one-time system prompt for Safari.
- Whether WebKit's speech recognizer reuses the page's `getUserMedia` grant (so it doesn't prompt a second time) is expected but **unverified on a real iPhone**.
