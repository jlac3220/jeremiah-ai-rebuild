# Lesson / Practice → Ask Jeremiah handoff (#127)

Owner direction: #91 7422538188. Assignment: #81 7422559352.

## Behaviour
- **Lessons** answer in-context clarifications about the current lesson (the Live lesson surface, unchanged).
- **Practice** stays with the chosen passage and its recall goal (the Live practice surface, unchanged).
- **Broader questions:** for a question within Jeremiah's approved teaching, the learner may choose **Continue in Ask Jeremiah**.
  - A typed control (`ContinueInAsk.jsx`) is shown in Lesson teaching steps and in Practice (on the landing card and while reading a passage).
  - In a Live lesson or Practice session, the same option appears under a redirect, but only when the server set `askHandoff`.
- **Ask** receives only the chosen question and answers it once. It then continues as a normal multi-turn Ask discussion and shows a "Back to your lesson" or "Back to Practice" link.
- **Coming back:**
  - A lesson returns to the same step, scene and revealed phrases.
  - Practice welcomes the learner back with that passage ready.

## What the handoff carries (`src/features/ask-jeremiah/askHandoff.js`)
- The learner's question: cleaned, at most 500 characters.
- A whitelisted return target:
  - for a lesson: lesson id, title, step id, scene index and reveal index;
  - for Practice: the passage reference.
- It never carries drafts, graded answers, transcripts, captions, scores, protected passages or assessment data. It is kept in `sessionStorage` for this tab only and expires after 10 minutes.
- It is **refused** while an assessment is active: a graded lesson step, the exit exam, Practice recall, or a Blind Test. The page says so, and Live keeps its assessment hold.

## Server flag (`surfaceContext.mjs` `askHandoffFor`)
- The spoken redirect is the same approved fixed script, so the approved script set and its hash are unchanged.
- `askHandoff: true` is added only when all of these hold:
  - the surface is a lesson or Practice passage;
  - no assessment hold is active;
  - the decision is the ordinary redirect after input moderation came back clear;
  - retrieval found no surface standard, or a clause fell outside it;
  - typed Ask's approved curriculum retrieval (`selectAskStandards`, deterministic, no provider call) covers the question.
- Anything else, including a thrown scope check, returns false.

## Tests (offline, no paid calls)
- `npm run test:ask-handoff`: the handoff record and server eligibility (9 checks).
- `npm run test:live-voice`: route-level handoff tests (4 new checks).
- `npm run verify:ask-handoff-browser`: a browser round trip (11 checks). Every turn is typed.
