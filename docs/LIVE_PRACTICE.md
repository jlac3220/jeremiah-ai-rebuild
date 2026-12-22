# Live practice: Practice with Jeremiah in Live mode (adults)

Owner, Dec 12, 2026 (Claude chat): the owner wants Live Jeremiah to help with Scripture memorization only, with no Q&A, sounding the same as Live. It is adults only for now. Kids come later, in a restricted mode.

**Where:** inside Practice (`#practice`), by tapping the flame (`src/features/practice/HandsFree.jsx`). On Practice he knows the verse on screen and asks whether you want to practice it or have a question; you can also name one ("let's practice Acts 2:38"). The separate `#talk-practice` screen was retired on Dec 22, 2026 at the owner's request; that address now opens Practice. It uses the same owner-only gate, budget and GPT-Live session path as Live talk.

## The memory ladder (owner, Dec 13, 2026)

After the first run, the owner said: "I want to try to memorize, not just Jeremiah telling, I repeat." So every new passage now climbs four steps, and only the last one counts:

1. **Hear.** Jeremiah says the passage once.
2. **Build.** He gives one phrase at a time and the learner says it back. Saying everything so far, or further, also counts (changed Dec 13: saying everything so far each time was too much to hold).
3. **Fade.** The passage is on screen, losing words each round: every 4th word blank, then half, then first letters only. The learner says it whole each time. Jeremiah reads nothing.
4. **From memory.** Only the reference is given, and nothing is on screen. Word for word with no hint means **memorized**, and spaced repetition moves the passage up (1, 3, 7, 14, then 30 days).

- **Reviews.** A passage learned before (any clean recall on record) starts at step 4. Two misses bring back the first letters for one round, then the test again, and the passage is not counted as clean.
- **Hints.** A hint gives the first few words, then the phrase they're stuck on, then everything. Any hint or help stops it counting as memorized.
- **Tools.** The tools are now `get_step`, `check_recitation`, `give_hint` and `next_verse`. Each result gives `jeremiah_says` (exact KJV words, or null) and `then` (what to ask).

## How it works

- **The same Jeremiah.** The voice is `ash`, and the character lines are shared with Live talk (`CHARACTER` in `server/liveTalkHandler.mjs`). The voice instructions are memorization-only:
  - He never says Scripture from memory.
  - He waits through pauses and never finishes the verse for you.
  - Questions are pointed to Ask Jeremiah.
- **The verse and the grade never come from a model.** The brain has four no-argument tools (see the ladder above). They are answered **on the device** (`src/core/practice/livePracticeTools.js`):
  - The passage comes from the practice item: a lesson verse, today's verse, or a KJV passage chosen with the existing picker.
  - The recitation is the device's transcript of the learner's last turn. It is trimmed only of leading "um/okay" and trailing "I'm done", and it is checked by the existing Practice checker (`checkRecall`), with its KJV sound-alike handling.
  - "Close" returns the exact KJV focus phrase. The learner's words are never handed back to be spoken.
- **Progress** is recorded the same way as a verse learned by tapping (`masteryEvidence.js`), so it shows in My verses:
  - Word for word with no help counts and turns the verse gold.
  - With a hint it is kept, but comes back for review.
  - Stopping or moving on early records nothing.
  - Verses learned on the retired screen are brought over once as "Ready to say it" (`importLiveVerses.js`).
- **Listening.** It is open-mic by default and ends after 90 quiet seconds. "Listen only when I tap" is the switch for noisy rooms.
- **One flame.** While hands-free is open, the menu flame shows and controls that call, so two calls never run at once.
- **No standards check on his lines.** The standards check is skipped in practice (`checkLines:false`), because practice verses are not standards excerpts.

## Tests

`npm run test:live-practice` runs 9 offline checks, and `npm run test:live-talk` runs 8. Both are in CI. The UI was checked at 390 px.

## Not verified yet (needs the owner on iPhone)

- Whether GPT-Live really waits through recitation pauses. This is set only by instructions; there is no documented setting for it.
- Whether the device transcript has settled when `check_recitation` runs. The client waits 0.7 s after the last word, up to 2.5 s.
- Real session cost on the OpenAI usage page.

## Live budget (owner, Dec 13, 2026)

Live talk and Live practice used to hold a flat $0.60 per session against the **pilot's** budget ($10/month in code). That stopped the owner's practice ("The test budget is used up"), even though all of December's real OpenAI spend was $2.37.

- **Separate budget.** Live now has its own Redis keys (`{jeremiah-live-v1}:spend:*`) and never touches the pilot's.
- **Holds closer to the real cost.** $0.10 is held at the start, then `talk-extend` holds $0.10 more every 3 minutes while the call is connected (lowered Dec 13: holds ran about 3x the real spend). If the budget runs out mid-call, the page ends politely and says whether it was the day's or the month's budget.
- **Limits (Vercel env, in cents):**
  - `JEREMIAH_LIVE_DAILY_BUDGET_CENTS`: default 1000 ($10), at most 2000.
  - `JEREMIAH_LIVE_MONTHLY_BUDGET_CENTS`: default 3000 ($30), at most 10000.
- **OpenAI's limit.** The OpenAI project "Jeremiah AI Testing" has its own monthly limit ($5 as of Dec 13). It must be at least the Live monthly figure, or OpenAI refuses first.
