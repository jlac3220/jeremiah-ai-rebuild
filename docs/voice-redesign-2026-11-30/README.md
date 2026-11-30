# OG.1 voice workspace redesign (Nov 30 2026)

Before/after at 390px (synthetic speech, Deut 6:4 recall). Screens: idle, listening, after Stop.

## First-tap reliability
- "Listening" appears only after `onaudiostart` (or the first words / `onspeechstart`). Until then the mic shows "Getting the microphone ready…".
- If the recognizer reports `onstart` but never captures within 2.5 s, Jeremiah restarts it once, silently. If it still isn't capturing, it stops and says "The microphone didn't start. Tap it again to speak." It never loops.

## Permission prompts (browser-controlled)
Jeremiah asks for nothing until the learner taps the mic, and never calls `getUserMedia` unless permission is already granted. It doesn't open prompts of its own. The remaining prompts come from Safari:
- Safari asks per website. Every Vercel preview URL is a different website, so each new preview asks again. The production domain would ask once.
- To stop repeat prompts on one site: Safari › aA › Website Settings › Microphone › Allow (or Settings › Apps › Safari › Microphone › Allow).
- Speech recognition (Siri/Dictation) permission is a separate iOS prompt and cannot be pre-granted by a web page. Nothing here bypasses consent.
