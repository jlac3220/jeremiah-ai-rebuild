# Live practice: Practice with Jeremiah in Live mode (adults)

Owner, Dec 12, 2026 (Claude chat): the owner wants Live Jeremiah to help with Scripture memorization only, with no Q&A, sounding the same as Live. It is adults only for now. Kids come later, in a restricted mode.

**Where:** `#talk-practice` on the trial preview. There is also a link from `#talk`. It uses the same owner-only gate, budget and GPT-Live session path as Live talk.

## How it works

- **The same Jeremiah.** The voice is `ash`, and the character lines are shared with Live talk (`CHARACTER` in `server/liveTalkHandler.mjs`). The voice instructions are memorization-only:
  - He never says Scripture from memory.
  - He waits through pauses and never finishes the verse for you.
  - Questions are pointed to Ask Jeremiah.
- **The verse and the grade never come from a model.** The brain has four no-argument tools: `get_verse`, `check_recitation`, `give_hint` and `next_verse`. They are answered **on the device** (`src/core/practice/livePracticeTools.js`):
  - The passage comes from the practice item: a lesson verse, today's verse, or a KJV passage chosen with the existing picker.
  - The recitation is the device's transcript of the learner's last turn. It is trimmed only of leading "um/okay" and trailing "I'm done", and it is checked by the existing Practice checker (`checkRecall`), with its KJV sound-alike handling.
  - "Close" returns the exact KJV focus phrase. The learner's words are never handed back to be spoken.
- **Progress** goes into the same on-device spaced-repetition store as Practice:
  - Exact without hints moves the verse up a box.
  - Moving on or having it shown keeps the verse in learning.
- **No standards check on his lines.** The standards check is skipped in practice (`checkLines:false`), because practice verses are not standards excerpts.

## Tests

`npm run test:live-practice` runs 9 offline checks, and `npm run test:live-talk` runs 8. Both are in CI. The UI was checked at 390 px.

## Not verified yet (needs the owner on iPhone)

- Whether GPT-Live really waits through recitation pauses. This is set only by instructions; there is no documented setting for it.
- Whether the device transcript has settled when `check_recitation` runs. The client waits 0.7 s after the last word, up to 2.5 s.
- Session cost. It uses the same $0.60 hold per session as Live talk.
