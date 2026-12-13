# One Jeremiah — owner decision (Dec 12, 2026)

Owner (Jacob) approved in Claude chat: **Jeremiah must be consistent everywhere** —
one voice, one personality, one set of rules. Only how much freedom he has changes
between surfaces.

## Decisions

1. **One voice on every surface.** Live Ask, typed Ask (when spoken), lesson
   narration and Practice with Jeremiah all use the same voice. Target: Live
   Jeremiah's voice (`meridian` on `gpt-live-1.1`, `server/liveTalkHandler.mjs`).
   This replaces the older "single narrator: Ash" preference.
   - Folded into the Jan 6, 2027 narration replacement (Claude): `gpt-4o-mini-tts`
     / `ash` retires 2027-01-06 (`server/modelRetirement.mjs`). The successor
     generates narration with the Live voice, then passes the verbatim gate
     (transcribe the clip, compare to the authored line, KJV word-for-word)
     before it is cached. A clip that fails the gate is never served.
   - If the Live voice cannot be used for pre-generated narration, pick the
     closest available voice and use **that one** on every surface, Live included.
     Never two voices.
   - Existing Ash clips are replaced, not mixed with the new voice.

2. **One character sheet.** A single shared definition of who Jeremiah is
   (friend, pastor, coach, teacher), how he talks, and his rules (KJV, approved
   standards only, pastor redirect). Live, typed Ask, Practice and lessons all
   import it instead of keeping separate persona text
   (today: `server/askJeremiahPersona.mjs` and `VOICE_INSTRUCTIONS` in
   `server/liveTalkHandler.mjs`).

3. **Practice with Jeremiah runs in Live mode (adults).** Same real-time
   conversation as Live Ask, memorization only:
   - Verse text always comes from the app's KJV source by tool call, never from
     the model's memory.
   - Grading stays in code (`core/practice/*`, `speechAmbiguity.js`); the voice
     only reports the result warmly.
   - Questions are kindly pointed to Ask; then back to the verse.
   - Longer silence allowance while the learner recites.

4. **Adults only for now.** Kids get a restricted Guided mode later (same voice,
   prepared lines only, no open AI chat). Not in scope yet — do not expose Live
   mode to child profiles.
