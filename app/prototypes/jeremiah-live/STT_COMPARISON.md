# Streaming vs turn-based transcription: labeled offline comparison

Assignment #81 7418310357. Baseline `893a5f0` (the #122 head that the owner trial ran). Branch `claude/modest-knuth-s2pplh`. The active preview is unchanged.

**Everything here is offline:** virtual time, seeded randomness, mock providers, no network, no key, no paid call. Every latency and microphone level is a **planning assumption** (`STT_PATH_ASSUMPTIONS`, `MOCK_ASSUMPTIONS`, `LEVEL_ASSUMPTIONS`). The absolute numbers are not predictions. The owner's real desktop runs were slower (median 3.6–5.6 s, with up to ~8.4 s to the first TTS bytes on a teaching turn). Only the **difference between paths** and the **turn counts** are meaningful.

Reproduce from `app/`:

```
npm run bench:live-stt-compare            # 40 seeds per scene, prints the tables below
npm run test:live-stt-compare             # 22 offline checks
```

## What was built

| Piece | File | Status |
|---|---|---|
| Streaming-turn controller (browser) | `src/features/live/streamingTurns.js` | **Dormant.** No page imports it (a test checks this). |
| Candidate detector options | `src/features/live/handsFree.js`: `bargeInGapMs` (default `0`) and `adaptFloorDuringPlayback` (default `true`) | Off. The defaults reproduce the trial detector exactly. The existing 11 detector checks pass unchanged. |
| Labeled scenes | `stt-compare/scenes.mjs` | 9 scenes. |
| Closed-loop simulator | `stt-compare/simulate.mjs` | The real detector, controller, turn authorizer and speech channel. |
| Benchmark and report | `bench-stt-compare.mjs` | Deterministic: the same seeds give the same report. |
| Tests | `test-stt-compare.mjs` | 22 checks. |

**The streaming controller** uses the **same turn detector** as the trial, so its start, end, noise handling and barge-in behaviour are the same. Audio streams to a transcription-only session **only while a turn is open**. Each turn is either committed or cleared. Only a **completed** transcript for a committed item becomes a learner turn; partials are for display only. Turns are delivered in commit order. An empty final transcript (music, a cough) is dropped before it reaches the server. A failed final, a timeout or a session error each fail closed with a fixed reason. Any model-audio or response event is ignored.

**The server path is unchanged.** The transcript is text, and it goes through the full turn authorizer, moderation, ledger and the approved-before-playback speech channel. In the simulation, every answer that played had been authorized.

## Scenes (labeled)

| Scene | Contents |
|---|---|
| `quiet-question` | "What does the Shema say?" in a quiet room. |
| `music-soft` / `music-loud` | Music only. Nobody is speaking to Jeremiah. |
| `background-far` / `background-near` | Off-topic background talk only: across the room, or near the device. |
| `question-over-music` | The question over loud music. |
| `question-over-background` | The question while someone nearby is talking. |
| `follow-up` | The question, Jeremiah's answer, then the intentional follow-up "Tell me more." |
| `interruption` | The question, then "What do you mean?" spoken over Jeremiah's answer, 1.5 s into playback. |

**How turns are scored.** Each turn is scored against the labels:
- **Clean:** the intended words only.
- **Contaminated:** the intended words plus background words.
- **Truncated** or **missed.**
- **False turn:** no intended speech. These are split into false *speech* and false *noise*.

False turns are counted separately from recognition of the intended question. Latency is measured from the **labeled end of the learner's words**, not from the detector's last voiced frame.

## Results (40 seeds per scene, mock-synthetic)

### Detector: current {}

| Scene | Path | Intended | Clean | Contam. | Trunc. | Missed | Taught | False turns (/min) | False at server | False answers played | End of words → transcript at server p50 | → first playback p50 / p90 | Transcribed s/min | Sent s/min | Barge-in | Follow-up taught |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| quiet-question | turn-based | 40 | 40 | 0 | 0 | 0 | 40 | 0 (0) | 0 | 0 | 1759 | 5765 / 7132 | 10.6 | 10.6 | — | — |
| quiet-question | streaming | 40 | 40 | 0 | 0 | 0 | 40 | 0 (0) | 0 | 0 | 1116 | 5041 / 6121 | 10.6 | 10.6 | — | — |
| music-soft | turn-based | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 | 0 | — | — / — | 0 | 0 | — | — |
| music-soft | streaming | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 | 0 | — | — / — | 0 | 0 | — | — |
| music-loud | turn-based | 0 | 0 | 0 | 0 | 0 | 0 | 80 (4) | 80 | 0 | — | — / — | 58 | 58 | — | — |
| music-loud | streaming | 0 | 0 | 0 | 0 | 0 | 0 | 80 (4) | 0 | 0 | — | — / — | 58 | 59.9 | — | — |
| background-far | turn-based | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 | 0 | — | — / — | 0 | 0 | — | — |
| background-far | streaming | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 | 0 | — | — / — | 0 | 28 | — | — |
| background-near | turn-based | 0 | 0 | 0 | 0 | 0 | 0 | 103 (5.15) | 103 | 103 | — | — / — | 36.7 | 36.7 | — | — |
| background-near | streaming | 0 | 0 | 0 | 0 | 0 | 0 | 141 (7.05) | 141 | 141 | — | — / — | 35.3 | 44.4 | — | — |
| question-over-music | turn-based | 40 | 40 | 0 | 0 | 0 | 40 | 0 (0) | 0 | 0 | 10779 | 14785 / 16152 | 54.4 | 54.4 | — | — |
| question-over-music | streaming | 40 | 40 | 0 | 0 | 0 | 40 | 0 (0) | 0 | 0 | 10136 | 14061 / 15141 | 54.4 | 59.9 | — | — |
| question-over-background | turn-based | 40 | 0 | 38 | 0 | 2 | 0 | 16 (1.5) | 16 | 16 | — | — / — | 32.9 | 32.9 | — | — |
| question-over-background | streaming | 40 | 0 | 38 | 0 | 2 | 0 | 37 (3.47) | 37 | 37 | — | — / — | 37.8 | 51.1 | — | — |
| follow-up | turn-based | 80 | 80 | 0 | 0 | 0 | 80 | 0 (0) | 0 | 0 | 1724 | 5265 / 6671 | 8.1 | 8.1 | — | 100% |
| follow-up | streaming | 80 | 80 | 0 | 0 | 0 | 80 | 0 (0) | 0 | 0 | 1111 | 4617 / 5906 | 8.1 | 8.1 | — | 100% |
| interruption | turn-based | 80 | 40 | 0 | 0 | 40 | 40 | 0 (0) | 0 | 0 | 1759 | 5765 / 7132 | 4.7 | 4.7 | 0% | 0% |
| interruption | streaming | 80 | 40 | 0 | 0 | 40 | 40 | 0 (0) | 0 | 0 | 1116 | 5041 / 6121 | 4.7 | 4.7 | 0% | 0% |

### Detector: candidate {"bargeInGapMs":100,"adaptFloorDuringPlayback":false}

| Scene | Path | Intended | Clean | Contam. | Trunc. | Missed | Taught | False turns (/min) | False at server | False answers played | End of words → transcript at server p50 | → first playback p50 / p90 | Transcribed s/min | Sent s/min | Barge-in | Follow-up taught |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| quiet-question | turn-based | 40 | 40 | 0 | 0 | 0 | 40 | 0 (0) | 0 | 0 | 1759 | 5765 / 7132 | 10.6 | 10.6 | — | — |
| quiet-question | streaming | 40 | 40 | 0 | 0 | 0 | 40 | 0 (0) | 0 | 0 | 1116 | 5041 / 6121 | 10.6 | 10.6 | — | — |
| music-soft | turn-based | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 | 0 | — | — / — | 0 | 0 | — | — |
| music-soft | streaming | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 | 0 | — | — / — | 0 | 0 | — | — |
| music-loud | turn-based | 0 | 0 | 0 | 0 | 0 | 0 | 80 (4) | 80 | 0 | — | — / — | 58 | 58 | — | — |
| music-loud | streaming | 0 | 0 | 0 | 0 | 0 | 0 | 80 (4) | 0 | 0 | — | — / — | 58 | 59.9 | — | — |
| background-far | turn-based | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 | 0 | — | — / — | 0 | 0 | — | — |
| background-far | streaming | 0 | 0 | 0 | 0 | 0 | 0 | 0 (0) | 0 | 0 | — | — / — | 0 | 28 | — | — |
| background-near | turn-based | 0 | 0 | 0 | 0 | 0 | 0 | 125 (6.25) | 125 | 123 | — | — / — | 42.8 | 42.8 | — | — |
| background-near | streaming | 0 | 0 | 0 | 0 | 0 | 0 | 176 (8.8) | 162 | 162 | — | — / — | 42 | 51.7 | — | — |
| question-over-music | turn-based | 40 | 40 | 0 | 0 | 0 | 40 | 0 (0) | 0 | 0 | 10779 | 14785 / 16152 | 54.4 | 54.4 | — | — |
| question-over-music | streaming | 40 | 40 | 0 | 0 | 0 | 40 | 0 (0) | 0 | 0 | 10136 | 14061 / 15141 | 54.4 | 59.9 | — | — |
| question-over-background | turn-based | 40 | 0 | 38 | 0 | 2 | 0 | 22 (2.06) | 22 | 22 | — | — / — | 34.9 | 34.9 | — | — |
| question-over-background | streaming | 40 | 0 | 38 | 0 | 2 | 0 | 44 (4.13) | 41 | 41 | — | — / — | 39.8 | 55.3 | — | — |
| follow-up | turn-based | 80 | 80 | 0 | 0 | 0 | 80 | 0 (0) | 0 | 0 | 1724 | 5265 / 6671 | 8.1 | 8.1 | — | 100% |
| follow-up | streaming | 80 | 80 | 0 | 0 | 0 | 80 | 0 (0) | 0 | 0 | 1111 | 4617 / 5906 | 8.1 | 8.1 | — | 100% |
| interruption | turn-based | 80 | 80 | 0 | 0 | 0 | 80 | 0 (0) | 0 | 0 | 1716 | 5265 / 6671 | 8.6 | 8.6 | 100% (488 ms) | 100% |
| interruption | streaming | 80 | 80 | 0 | 0 | 0 | 80 | 0 (0) | 0 | 0 | 1112 | 4617 / 5906 | 8.6 | 8.6 | 100% (489 ms) | 100% |


The rows are totals over 40 runs. For the follow-up and interruption scenes, "Intended" counts both learner utterances.

## Findings

1. **Streaming saves about 0.65–0.7 s at p50 and about 1 s at p90, and nothing else.** For a quiet question, the time from the end of the learner's words to the transcript reaching the server drops from 1.76 s to 1.12 s at p50 (2.25 s to 1.25 s at p90), because there is no upload and no batch transcription after the turn ends. First playback moves from 5.77 s to 5.04 s at p50. The 0.85 s silence wait before a turn ends is the same on both paths.
2. **Streaming does not reduce false turns.** Both paths use the same energy detector, so music and background speech open turns equally often. Streaming actually shows *more* false turns per minute with nearby talk (7.1 vs 5.2), only because each redirect plays sooner, which gives the room more time to open the next turn. The one gain: empty music turns are dropped on the device (80 → 0 at the server), although they are still transcribed.
3. **Nearby talk ruins the intended question on both paths.** In `question-over-background`, 38 of 40 questions were contaminated with the neighbour's words and **0 were taught**. The authorizer redirects a mixed transcript such as "Did you see the game last night? What does the Shema say?" This is the most likely explanation for the owner's noisy-room result (8 redirects and 1 teach in 9 turns).
4. **Loud music holds a turn open until the 14.5 s cap.** The energy detector keeps hearing "voice" after the learner stops, so first playback comes about 14 s after the question on **both** paths. Streaming can't fix this as configured, because with `turn_detection: null` there are no partial transcripts before the commit to end the turn on (see blocker P4).
5. **Interruption: in this model, the trial detector never barges in on natural speech (0 of 40 runs on either path). It is a detector issue, not a transcription issue.** There are two causes:
   - (a) While Jeremiah plays, a pending barge-in is cancelled by **one** frame below the 0.045 playback threshold, and the normal dips between syllables fall below it.
   - (b) The noise floor adapts to Jeremiah's own echo, so the barge-in threshold (4.5 × floor) rises above the learner's voice once the echo residual reaches about 0.015.

   The 11 existing detector tests use a constant voice level, so they never caught this. The **candidate** sets `bargeInGapMs: 100` (it tolerates syllable dips only while Jeremiah is speaking) and `adaptFloorDuringPlayback: false`. With it, barge-in works in 40 of 40 runs, the playback stops about 0.49 s after the learner starts, the interrupting follow-up is taught in 40 of 40 runs, and echo alone never interrupts. The cost is slightly more false barge-ins from nearby talk (5.2 → 6.3 per minute). Barge-in success by echo residual (20 runs each):

   | Echo residual | Trial detector | Gap only | Candidate (gap + frozen floor) |
   |---|---|---|---|
   | 0.005 | 0/20 | 20/20 | 20/20 |
   | 0.010 | 0/20 | 20/20 | 20/20 |
   | 0.015 | 0/20 | 2/20 | 20/20 |
   | 0.022 | 0/20 | 0/20 | 20/20 |
   | 0.030 | 0/20 | — | 20/20 |

   **This is a model prediction.** The interruption check in the owner's trial report is the real test. The live client is unchanged.
6. **Follow-up continuity is the same on both paths:** "Tell me more." was taught in 80 of 80 runs. Continuity comes from the server's history, not from the transcription path.

## Precise blockers for wiring streaming transcription

| # | Kind | Blocker |
|---|---|---|
| **P1** | Provider fact, cost bound | `createSttSessionMinter` reserves a **60 s** worst case, but `expires_after` on a client secret bounds how long the *secret* is valid. It does not bound how much audio the browser streams into the session once it is open (unverified). If the provider documents no per-session audio or duration limit, the worst case can't be enforced before the call. This is the same class of problem as Marin's `tts-cost-bound-unenforceable`. Ways to close it: (a) the owner confirms a provider-documented session duration limit, and we reserve that; or (b) relay the audio through our own server, which needs a persistent-socket host rather than Vercel functions, and so a separate hosting approval. |
| **P2** | Provider fact, billing | The billing unit (per minute or per audio token for `gpt-4o-mini-transcribe` / `gpt-live-transcribe`) is unverified. So is whether **cleared** (uncommitted) audio is billed. Far background talk sends 28 s/min that is all cleared; the "Sent" column is the upper bound. |
| **P3** | Provider fact | The endpoint, session body and event names are still unverified. The provider docs are unreachable from this sandbox (HTTP 000 on 2026-12-04). |
| **P4** | Provider fact, architecture | Whether partial transcripts arrive **before** a commit when `turn_detection: null`. Without them, streaming can't end a turn on words instead of on energy, which is the only streaming-specific fix for finding 4. |
| **P5** | Device | Streaming PCM on iPhone Safari (WebRTC, or an AudioWorklet over WebSocket) has not been tested on a device. The current path uses `MediaRecorder` AAC. |
| **P6** | Wiring, not done | The server needs `action=stt-session` (mint) and a spoken-text turn action in `voiceRouteHandler`, behind the existing gate → owner → readiness order. The typed `text/plain` path already uses the same authorizer, but the trial report should label these turns as spoken. A Codex safety review is needed before wiring. |

## Recommendation

- **Streaming transcription is a modest latency gain** (about 0.7 s at p50), and it is blocked on P1–P5. It does not address the noise problems the owner saw.
- **The larger levers are elsewhere:**
  - The teacher generation and full-answer validation before TTS (several seconds in the owner's runs).
  - Energy-only turn detection under music and nearby talk (findings 3 and 4).
  - Barge-in (finding 5).
- **Suggested next step (owner/ChatGPT decision):** enable the candidate detector options on a preview branch after review, then confirm the interruption check on iPhone Safari and desktop. A voice-aware endpoint (for example a speech/music classifier on the device, or provider semantic turn detection if P4 allows it) is a separate design item.
