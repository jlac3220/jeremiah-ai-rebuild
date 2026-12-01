# Practice with Jeremiah: prototype (working name)

This is a standalone Scripture-memory practice feature. It is separate from lessons and from formal assessment. It implements the owner's request relayed in #69 (comment 7286734377) and follows the architecture in #79.

**Status:** this is a prototype on its own branch. It is **off by default**. It is not linked from any lesson and never appears on `pilot.jeremiah.app`. It made no paid calls, and nothing has been deployed or merged.

## How to try it
- Build with `VITE_PRACTICE_WITH_JEREMIAH=true`, then open `/#practice`. Without the flag, `#practice` shows the normal app.
- Jeremiah's voice clips stay **off** until clips are set up (see "Voice check, troubleshooting and narration prerequisites"). Until then, every line appears on screen, the voice check says why, and the session moves on after a short reading pause.

## The defining use case
A child aged 10 to 12 is riding to church with earbuds in. A grown-up does the one-time setup. The child taps **Start practice**, and after that the session alternates on its own:

1. Jeremiah speaks a fixed Ash clip, for example "Say Deuteronomy chapter six, verse four."
2. When the clip ends, the microphone opens for **one utterance**. Jeremiah always finishes speaking before the microphone opens, because Bluetooth earbuds drop to call-quality audio while the microphone is open.
3. The answer is checked word for word against the canonical KJV. The check is deterministic, with no AI.
4. Jeremiah gives feedback and either a hint or the next verse, then listens again.

The child never types or corrects a transcript. Older adults get the same flow, with large controls (at least 52 px), high contrast and captions of everything Jeremiah says.

## What was built

| Piece | File | Notes |
|---|---|---|
| Content source | `src/core/practice/practiceSource.js`, `og1Practice.js` | Any lesson with `brain.requiredScripture` marked `KJV` is a source. OG.1 is the first. Verses are copied verbatim. Phrases are split only at KJV punctuation. Lesson excerpts are labelled as excerpts and prompted as "the words we learned". |
| Spoken lines | `practiceLines.js` | A **finite list of 116 lines** for OG.1. It covers prompts, three hint levels and fixed feedback. Jeremiah never speaks free text and never repeats the learner's words aloud. |
| Exact recall + ambiguity | `speechAmbiguity.js` | Built on `compareScriptureRecall`. A *spoken* answer whose only differences are known recognizer sound-alikes (for example thy→"the" or ye→"you") counts as **uncertain**. Jeremiah asks once to repeat. If it is still uncertain, the result is "not heard clearly", which is never a mistake and never "exact". Typed answers are always checked strictly. |
| Session state machine | `recallSession.js` | Pure and event-driven. Hints go: 1) the first phrase; 2) the verse up to and including the first missed phrase; 3) the whole verse, then "Now you say it". After that the result is "still learning" and the session moves on. Two silent turns in a row **auto-pause**, so the microphone never loops in a car. |
| Controller | `practiceController.js` | Runs the speak/listen loop through injected adapters. Supports Pause, Resume, Stop, Skip, Mute (captions only) and switching to typing at any time. If the microphone fails, it falls back to typing. |
| Spaced repetition | `spacedRepetition.js` | Leitner boxes with intervals of 0, 1, 3, 7, 14 and 30 days. Only unhinted exact recall moves a verse up a box. "Still learning" resets it. "Not heard clearly" and "skipped" leave it unchanged. Stored on the device only (`jeremiah.practice.v1`): just scheduling numbers, with no transcripts, audio or identity. |
| Browser adapters | `src/features/practice/practiceVoice.js` | Ash clip playback through the existing narration endpoint. A one-utterance `SpeechRecognition` uses `processLocally` (on-device) unless browser-service speech is enabled for that build, the same policy as OG.1 voice answers. Also Screen Wake Lock, and earbud play/pause mapped to Resume/Pause through Media Session where supported. |
| Page | `PracticeWithJeremiah.jsx/.css` | A consent screen, then the practice screen. Leaving the page pauses practice, and the microphone never stays open in the background. |
| Server allowlist | `server/narrationHandler.mjs` | Practice lines are allowed **only** when `JEREMIAH_PRACTICE_NARRATION=true`. It is still not an arbitrary-text TTS endpoint. |

## Separation from assessment
Practice never imports `teacherCore`, `learnerState` or any `/api/jeremiah/teach|ask` or `/api/pilot` route, and the test enforces this. It writes no lesson progress and earns no credit. The OG.1 assessment work (PR #78) and the voice-first answers (PR #74) are untouched. This branch starts from `edf7542`.

## Children: restricted interactions, privacy and consent
- **Restricted by design:** there is no chat, no AI replies, no links out, no account and no free text-to-speech. The only things a child can do are Start, Pause, Resume, Mute, Skip, Type instead and Stop.
- **Audio:** the app never records, stores or uploads audio. Nothing in practice uses `getUserMedia` or `MediaRecorder`. Recognition is done by the browser: **on-device** where available, otherwise through the browser vendor (Apple or Google) **only** in builds where browser-service speech is already allowed. The consent screen says this plainly.
- **Consent screen:** before practice, the user chooses "parent or guardian, for a child" or "adult learner" and agrees. The choice is stored only on the device.
- **Before any child testing (not done, needs Jacob):** that checkbox is **not** verifiable parental consent. Testing with children needs a written consent process: what is collected (nothing beyond device-local scheduling), who sees it, how to withdraw, and adult supervision during sessions. It also needs a legal check (COPPA in the US for under-13s) before any data ever leaves the device. Until then, test with adults only.

## Platform limits (documented, not claimed)
- **Screen-locked or background listening is not supported** on iOS Safari or Android Chrome. Web pages cannot keep the microphone open in the background. The prototype keeps the screen on with Wake Lock and pauses when the page is hidden. **Hands-free use with the screen locked would need a native wrapper**, which is a later platform decision. It is untested and nothing claims it works.
- **iOS** may require a new tap before it opens the microphone again after audio plays. This is untested on real devices. If it happens, the session will report no speech and auto-pause, and Resume continues.
- **Bluetooth earbuds** switch to the hands-free (HFP) profile while the microphone is open: quality drops and there is a short gap while the audio route switches. That is why prompts always play before the microphone opens.
- **`webkitSpeechRecognition`** ends after silence, so each turn is one utterance by design.
- On-device recognition is currently only reliable in recent Chrome. On other browsers without browser-service speech, practice falls back to typing.

## Realtime voice alternative (not used)
A realtime speech model could make the conversation more natural, but it sends learner audio to OpenAI, which would be a **new data flow for children**. It is also billed per minute with no natural cap per session. Exact recall doesn't need a model at all. Revisit it only for the later spoken-discussion phase, with a hard per-session cap and its own privacy review.

## Voice check, troubleshooting and narration prerequisites
Owner test of preview `fa4b6af` (#69, comment 7287063333): no sound and no speech capture. Causes found in the code:

- **No sound (expected on that preview).** On Vercel (`VERCEL=1`), every `/api/jeremiah/narration` request first passes the pilot service gate. With no project env vars, `PILOT_SESSION_SECRET` is missing, so the gate answers **503** before the allowlist is checked. The client then showed text only, and gave no sign that the clip had failed.
- **Phones block late sound.** The first clip played only after several `await`s, outside the Start tap, on a new `Audio` element. iOS Safari refuses that (`NotAllowedError`). Fix: `primeAudio()` plays a silent WAV synchronously inside the Start tap, and every clip reuses that unlocked element.
- **Speech capture failed silently.** On that preview the mode is `browser-service`, because `VERCEL_ENV=preview` turns browser speech on. Any recognition error, for example `not-allowed` when a browser only starts the microphone from a tap, silently switched to typing. Fix: the error is published as `voiceError`. `not-allowed` first switches to **tap to answer**: the "Answer" button calls `listenNow()`, which starts recognition synchronously inside the tap. A second refusal, or any other error, switches to typing. "Try voice again" also starts listening inside the tap.
- **Visible voice check.** The live card and the end screen now show the speech mode, the last recognition error with plain-language recovery steps (permission, iPhone Dictation, no microphone, network, unsupported language), and the state of Jeremiah's voice (playing, blocked by the browser, no clip sent, or muted).

These fixes add no new network calls, no `getUserMedia` and no recording.

**What clips on a Vercel preview need, from the code:**
- `PILOT_SESSION_SECRET` (at least 32 characters).
- `PILOT_ACCESS_MODE=verify`, plus `PILOT_OWNER_PASSWORD` (at least 32 characters) for owner-only access.
- Upstash/KV REST URL and token for the usage limits.
- `PILOT_MODEL_PRICING_JSON` with a verified `maxAuthoredClipUsd` for `gpt-4o-mini-tts`.
- `OPENAI_API_KEY`.
- `JEREMIAH_PRACTICE_NARRATION=true`.
- Optionally `BLOB_READ_WRITE_TOKEN`. Without it, clips are cached only in each function instance and are paid for again after a cold start.

All of these must be **Preview-scoped to this branch only**. The key must be a separate key with its own hard spend limit. Never reuse production values.

**Static clips (built, owner-approved in #69 comment 7287313766).** The clips are generated once, offline, and served as plain static files. Practice then needs no server keys, no KV, no pilot services and no paid calls at runtime.

- **Script:** `app/scripts/generate-practice-clips.mjs`.
  - `node scripts/generate-practice-clips.mjs` is a **dry run** (the default). It prints the line count, characters and a cost estimate, and makes no network calls.
  - `node scripts/generate-practice-clips.mjs --verify` checks the manifest and every clip, also with no network calls.
  - `OPENAI_API_KEY=… node scripts/generate-practice-clips.mjs --confirm-paid` is the only paid mode.
- **Bounded:** only the 116 lines in `OG1_PRACTICE_LINES`. It refuses to run if that count changes or if more than 150 requests are planned. It makes one request per missing clip, with the same `NARRATOR` settings as lesson narration.
- **Safe to re-run:** clips that already verify (MP3 shape and SHA-256 in the manifest) are skipped. It stops on the first error, never retries a request that may have been billed, and saves the manifest for whatever already succeeded.
- **Integrity:** the files are `public/practice-audio/<sha256 of narrator settings + text>.mp3`, plus `manifest.json` (text, file, SHA-256, size). `--verify` checks that the manifest lists exactly the allowed lines, with no extras, no duplicates, correct file names and matching hashes.
- **No secrets:** the key is read from the environment only, and never written to disk or the manifest.
- **Client:** `src/core/practice/practiceClips.js` fetches only `/practice-audio/manifest.json`. It accepts only allow-listed lines with well-formed file names. A line with a static clip plays that file. Any other line falls back to the narration endpoint, as before. If there is no manifest (the SPA rewrite returns HTML), there are no static clips, and the voice check reports it as before.
- The voice check, tap-unlocked audio, tap-to-answer recovery and automatic listening are unchanged.

## Cost
- **At runtime: $0.** Grading is deterministic and the clips are cached.
- **One-time:** generating the 116 OG.1 practice clips, about 6,900 characters or roughly 8 minutes of Ash audio. **Estimated** at well under $1 with `gpt-4o-mini-tts`. That figure is unverified, so confirm current pricing before approving. With the static generator, clips are generated once and committed as files.

## Prototype vs platform feature

| | This prototype | Eventual platform feature |
|---|---|---|
| Content | OG.1 KJV passages | Any completed standard, through the same source interface |
| Modes | Exact recall | + spaced review of learned standards, + spoken doctrinal discussion (AI, standards-governed) |
| Device | Web, foreground, screen on | Native wrapper if screen-locked use is required |
| Data | On this device only | Optional sync after a separate privacy decision |

## Tests
- `npm run test:practice` runs 27 offline tests (5 cover static clips and the generator, with a fake OpenAI), with mocked recognition, audio and storage and no network. It is added to CI.
- Browser smoke test with mocked speech and audio, at 390 px. It covers consent, then start, then the hands-free loop through two verses, then auto-pause on silence, then switching to typing, then stop. Local progress was saved and there were no page errors. Screenshots: `docs/practice-evidence/`.
- Existing suites still pass: narration, og1-voice, og1-transcript, og1-answer-guidance, standalone-pilot, pilot-services, og1-journey, vercel, brain and teacher-led. The build also passes.
- **Not tested:** real devices, real earbuds, real speech recognition, or real Ash playback of practice lines (they are off).

## Decisions for Jacob
1. **Clips:** approve generating the 116 practice lines (list: `OG1_PRACTICE_LINES`) and turning on `JEREMIAH_PRACTICE_NARRATION` for one preview environment. Rec: yes, for preview only, after reviewing the wording.
2. **Speech input:** on-device only, or also browser-service (Apple/Google) for practice. Rec: follow the existing OG.1 preview policy.
3. **Child testing:** adults only until a written parental-consent process is approved. Rec: yes.
4. **Excerpts:** practise the lesson's KJV excerpts (for example Isaiah 43:10 and 1 Corinthians 8:4) as excerpts, or only full verses. Rec: keep the excerpts, since they are what OG.1 teaches.

## Home redesign, Today's Verse and chosen Scripture (Dec 1, 2026)
This is a prototype on top of `13b7003`, in response to #69 comments 7317965365, 7317997523 and 7318071110. The voice baseline is unchanged: the persistent mic, Ash clips, silence endpointing, transcription and budget gates all work as before.

- **Home is Today's Verse.** A hero card has one voice CTA, with "type instead" as a quiet link. The verse rotates by the learner's local calendar day through `DAILY_REFERENCES` (`src/core/practice/dailyVerse.js`). It only uses **whole KJV verses already in the standards** (OG.1 and NB.1 lesson passages; excerpts are excluded), so it needs no network. OG.1 verses keep their lesson ids, so they share the schedule and the existing Ash clips.
- **Below it:** a classroom entry for the OG.1 spaced-repetition round (unchanged behaviour); topic chips (One True God, Salvation, Repentance, Faith, Prayer, Peace, Strength, Love and obedience) that list references only, **for Jacob's review**; and a secondary "Choose your own Scripture".
- **Chosen Scripture** (`scripturePassage.js`): one book and chapter, a contiguous range of up to 5 verses and about 60 words, so it fits the 30 s answer cap. Text comes only from the existing Bible Support endpoint (`/api/bible/chapter?translation=kjv`, eBible.org `eng-kjv2006`). If any verse is missing, the passage is reported unavailable and nothing is filled in. Book lookup is strict, unlike `findBibleBook`, which falls back to Genesis.
- **Live session:** a calm flame "presence" with speaking, listening, thinking and paused states. Thinking is driven by the transcribe trace events only. The screen shows Jeremiah's latest line, a four-button dock, an optional "Finished?" link and typing as a quiet link. The captions history and the Voice check are folded away and open automatically when something fails.
- **Limits:**
  - A chosen passage's own prompt and hint lines have no pre-generated Ash clip. They are shown on screen and never sent to the narration endpoint, which has no paid path for free text. Only the fixed lines (welcome and feedback) are spoken.
  - On deployments where the Bible endpoint is OG.1-scoped (`PILOT_DEPLOYMENT_SCOPE=og1` without an owner or verify session, or the pilot host), passages outside OG.1 return "restricted".
  - The eBible HTML parser has not been checked against live pages for how it renders "LORD" in small capitals. The recall check ignores case.
  - The bundled `public/bible/*.json` is **not** used. It has Portuguese book names, "Habakkuk" in Hebrews' position, and spacing artifacts such as "one LORD :".
- **Tests:** `scripts/test-practice-passages.mjs` (12), now part of `npm run test:practice`.
