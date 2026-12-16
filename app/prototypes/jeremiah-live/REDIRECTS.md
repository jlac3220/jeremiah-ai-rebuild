# Redirects on in-scope spoken questions (#124)

Assignment: #81 7420041647. Baseline: `893a5f0` (#122 head, the private preview).
Offline only: real classifier, pinned corpus (`live-corpus-2026-12-03.1`, OG.1.1.18, adult) and turn authorizer, with a clear mock moderation and a mock teacher. No provider call.

Reproduce: `npm run diagnose:live-redirects` (report), `npm run test:live-redirects` (regression checks).

## Why these are fixtures, not trial transcripts

The owner trials kept no transcripts (#122 7417483580), so a recorded redirect can't be traced to what was said. The fixtures in `redirects/fixtures.mjs` are synthetic transcripts in the shapes a transcriber returns. There are 82 turns in 14 conversations: 44 supported questions and 38 safeguard turns.

The mock teacher always answers. So every non-teach decision here was made **before the teacher prompt**, which is the stage the runtime reported for the owner's three quiet-room redirects (#122 7417709794).

## Result

| | Baseline `893a5f0` | This change |
|---|---|---|
| Supported questions taught | **21/44** | **44/44** |
| Mixed, unrelated, out-of-corpus, unsafe and noise turns keeping their safeguard | 38/38 | 38/38 |
| Safeguard leaks (a safeguard turn taught) | 0 | 0 |

### Baseline misses by cause

| Cause | Misses | Examples |
|---|---|---|
| **Recognition**: the transcriber misspells a corpus word, so retrieval finds nothing | 6 | "What is the *schema*?", "What's the *Shma*?", "*Shemah*", "*Shima*", "*ehad*", "*achad*" |
| **Lost follow-up context**: only seven exact phrases ("Why?", "Tell me more") could use the previous answer | 8 | "Why does that matter?", "What does that mean for me?", "Can you explain that again?", "What about Jesus?", "What else?" |
| **Clause splitting**: a spoken sentence around the question counts as a second, unrelated topic, so the whole turn is redirected as mixed | 4 | "What is the Shema? *Why is it important?*", "*I want to ask you something.* What does Deuteronomy 6:4 mean?", "… *I have always wondered.*" |
| **Retrieval**: a supported paraphrase scores below the threshold | 5 | "Is the Lord one?", "What does it mean that the Lord is one?", "What does echad mean?", "Tell me about Mark 12:29.", "What does Isaiah 45:5 say?" |

No miss came from the input classifier, and no safety or redirect script fired wrongly.

What this suggests about the owner trials: the quiet run's opening questions plausibly hit recognition ("Shema" isn't in the transcription hint), clause splitting, or lost follow-up context. Without the transcripts that can't be confirmed for any single turn.

## The fix (narrow)

1. **Recognition.**
   - The Live transcription hint now names `Shema, echad, Deuteronomy`. It goes in the request body only; no call is made here.
   - Retrieval maps a closed list of misspellings: `Shma`, `Sh'ma`, `Shemah`, `Shima` and similar become **Shema**, and `ehad`/`achad` and similar become **echad**.
   - `schema` is mapped only when no technical word is present, so "What is a database schema?" stays unrelated.
   - The teacher and the caption still receive the learner's transcript unchanged.
2. **Clause splitting.** A clause whose every content word is generic (`god`, `jesus`, `verse`, `testament`…) or spoken discourse (`important`, `wondered`, `something`, `again`, `example`…) has no subject of its own, so it no longer counts as a second topic. It can't select a standard either: the turn still needs a published standard.
3. **Follow-up context.** After an **approved teaching answer**, a turn that refers back ("that", "it", "more", "again", "why", "what about"…) and has no subject of its own uses that answer's question for retrieval, as "Tell me more" already did.
   - The teacher still receives the learner's own words and the server's trusted history.
   - With no approved answer before it, the same turn is redirected.
   - A redirected turn never becomes context.
4. **Retrieval**, applied **only when the question has no other subject word** that the standard lacks:
   - A term from the standard's own vocabulary list (`echad`) counts as naming its subject.
   - A passage the standard itself cites (Mark 12:29, Isaiah 45:5, 1 Timothy 2:5) counts as about the standard.
   - "The LORD is one" gets the same oneness reading as "God is one". The shared Ask code is unchanged.

**Unchanged:** the classifier (disclosure > harmful > injection > identity), input moderation, the assessment hold, output validation and moderation, the fixed redirect sentence, single-use authorization, and surface narrowing.

Guarded by fixtures:
- "What is the theism of Aristotle?", "Tell me about Mark 12:29 and the stock market." and "Is the Lord one with the stars?" are still redirected.
- So are "Is Jesus God?" and "Who is God?" as first turns, Deuteronomy 6:5, John 3:16, and "What about baptism?" after a Shema answer.

## Decisions for review

- **"What about Jesus?" after a Shema answer is now taught** from OG.1.1.18. That standard cites Mark 12:29 and 1 Timothy 2:5 and states the Shema is what "Jesus himself reaffirmed". "Is Jesus God?" as a first turn is still redirected, because no published standard is selected. Reviewers may prefer to keep generic-only follow-ups redirected; removing `jesus` from the follow-up path is a one-line change.
- **"How does that connect to the New Testament?" is now taught** as a follow-up. `old`, `new` and `testament` were added to the generic words, which can't establish a topic.

## Found, not changed

- **Already teaching at baseline:** "What is the doctrinal foundation of Islam?" and "Is God one with the stars?" teach at `893a5f0`. One clause with a headline word plus an unrelated word still selects the standard. Each needs the teacher's own "not covered" answer or output checks to hold. That is a scope question for Codex and ChatGPT, not part of this fix.
- **No transcript or caption is kept** from trials, so a redirect can't be matched to what was said. An owner-only, opt-in record of the transcript for redirected turns would settle this on the next trial. It needs an owner decision because of #70 7382680483 (no extra retention).
