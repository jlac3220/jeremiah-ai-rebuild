# One Jeremiah — owner decision (Dec 12, 2026)

Owner (Jacob) approved in Claude chat: **Jeremiah must be consistent everywhere** —
one voice, one personality, one set of rules. Only how much freedom he has changes
between surfaces.

> **Dec 24, 2026: the owner chose `cedar` by ear.** Live calls use it now. The
> recorded lessons and Practice clips are still `ash` until they are made again,
> before `gpt-4o-mini-tts` shuts down on 2027-01-06. Cedar and Marin are the two
> voices OpenAI offers for both live calls and recordings. Where this page says
> `ash`, read `cedar`; "one voice everywhere" still stands.
>
> **Dec 24, 2026: new recordings use `gpt-realtime-2.1` in Cedar** (`server/cedarReader.mjs`).
> The owner heard it beside `gpt-4o-mini-tts` and `gpt-realtime-2.1-mini` and picked it by
> ear for its inflection. It carries on after Jan 6. It is a conversation model asked to
> read, so every clip is transcribed and compared with its words before it is used.

## Decisions

1. **One voice on every surface.** Live Ask, typed Ask (when spoken), lesson
   narration and Practice with Jeremiah all use the same voice: `ash`
   (owner choice below). Live was switched from `meridian` to `ash`.
   - Folded into the Jan 6, 2027 narration replacement (Claude): `gpt-4o-mini-tts`
     / `ash` retires 2027-01-06 (`server/modelRetirement.mjs`). The successor
     generates narration in `ash`, then passes the verbatim gate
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

## Finding (Dec 12, 2026, Claude): `meridian` cannot be the one voice

`meridian` is one of the 12 voices added for GPT-Live in the API only. The
Text to Speech API and the Realtime API (the narration path and its Jan 6
successor `gpt-realtime-2.1`) do not offer it, so lesson narration and
Practice clips can never be made in `meridian`. A custom voice made from a
recording would work everywhere, but it needs sales approval and a consent
recording.

Voices available on **all three** (GPT-Live, TTS, Realtime) that suit Jeremiah
(American male): **`ash`** and **`cedar`**. Sources (third-party listings, not yet confirmed in
OpenAI's own voice table): docs.openclaw.ai OpenAI voice page,
usecarly.com GPT-Live voice list, community.openai.com realtime voice enum.

- `ash`: already used by every narration clip and all 116 Practice clips.
  Choosing it means changing only Live (`JEREMIAH_LIVE_TALK_VOICE=ash`); no
  re-rendering and no Jan 6 rush for voice.
- `cedar`: OpenAI's recommended Realtime voice. Needs every narration and
  Practice clip re-rendered.

**Owner chose `ash` (Dec 12, 2026).** Jeremiah's one voice is `ash` on every
surface. Live's default voice is switched from `meridian` to `ash`
(`TALK_DEFAULTS.voice` in `server/liveTalkHandler.mjs`). If the Vercel env var
`JEREMIAH_LIVE_TALK_VOICE` is set, it overrides the default: it must be `ash`
or unset. Existing narration and Practice clips are already `ash` and are kept.
The Jan 6 narration successor must also use `ash`. Never add a second voice.

4. **Adults only for now.** Kids get a restricted Guided mode later (same voice,
   prepared lines only, no open AI chat). Not in scope yet — do not expose Live
   mode to child profiles.

## One mind: core + focus (owner, Dec 13, 2026)

"The whole app is one conscience with different options to stay focused on those areas."

Every live surface builds its instructions from `app/server/jeremiahMind.mjs`:

- **Core** (written once, used everywhere): who Jeremiah is, the Apostolic frame, KJV only, doctrine only from the approved standards, never invent Scripture, a standard teaches its claim and not its examples, partly-covered and out-of-scope answers, sources, moving around the app, background voices, boundaries, safety.
- **Focus** (one short section per area): `ask` (conversation from the standards; Talk with Jeremiah and the flame in the menu) and `practice` (memorizing Scripture). Lessons will be a new focus, never a copy of the core.

A rule about who he is or what he teaches goes in the core. `npm run test:voice-flame` fails if any area stops starting from the same core.
