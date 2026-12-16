# Jeremiah Live: controlled speech path latency

Assignment #81 7383626537 (owner request relayed by ChatGPT). Baseline #96 `69f6792`.

**Status: development only.** No paid call, no Live enablement, no deploy. The pre-playback authorization is unchanged. Every variant below still plays only text that the turn authorizer approved, redeemed once by the speech channel, for the current, uninterrupted turn.

Three kinds of numbers appear here, and every figure is labelled with its kind:

| Label | Meaning |
|---|---|
| `measured-offline` | Timed on this machine with `performance.now()` (monotonic). Real code, no provider. |
| `mock-synthetic` | Provider latencies are **planning assumptions** (`latency/mockProviders.mjs`), not measurements. They show the pipeline's shape: which stages add up, and what each optimization removes. |
| `real-provider` | Only from the owner-approved paid run (`bench-latency-real.mjs`). **None exists yet.** |

Reproduce from `app/`: `npm run bench:live-latency` (offline, about 10 s) and `npm run test:live-latency`.

## Stages (one monotonic clock per turn)

`speechEnd → endpoint → finalTranscript → classify → inputModeration → retrieval → teacher → evidenceAuthorization → outputModeration → authorized → ttsFirstBytes → audioOnset`

A stage a turn does not pass through is recorded as null, never 0. For example, a fixed redirect has no teacher stage. The authorizer reports its stages through an optional `onStage` hook. The hook cannot change a decision, and a hook that throws is ignored (tested).

## A. Safety gate overhead — measured-offline

Authorizer plus speech channel, with zero-latency model doubles and a no-op sink. Node 22.23.5, Xeon 2.30 GHz, 2,000 warm iterations per turn type. Cold means the first turn in a **fresh process**.

| Turn | Decision | Cold first turn (ms) | Corpus build (ms) | Warm p50 | p90 | p95 |
|---|---|---|---|---|---|---|
| short question | teach | 15 | 2.6 | 0.21 | 0.35 | 0.47 |
| complex question | teach | 15 | 2.8 | 0.29 | 0.35 | 0.42 |
| off-topic | redirect | 11–24 | 2.5–6.1 | 0.14 | 0.19 | 0.21 |
| harmful request | redirect | 5.6 | 2.6 | 0.003 | 0.003 | 0.004 |
| identity | identity | 7.7 | 2.5 | 0.003 | 0.003 | 0.003 |

**The safety gate is not a latency problem.** Its warm cost is under 0.5 ms at p95. Its cold cost, about 6–25 ms, is mostly JIT warm-up and is paid once per server instance. Running input moderation in parallel does not change the gate's own overhead (warm p50 0.2–0.3 ms).

## B. Controlled speech path — mock-synthetic

These results use the assumptions in `MOCK_ASSUMPTIONS`. None of them is measured:

| Stage | Median | p90 |
|---|---|---|
| Voice-activity-detection hangover | 550 ms | 700 ms |
| Batch speech-to-text (approved class: whisper-1) | 600 ms | 1,100 ms |
| Moderation | 200 ms | 450 ms |
| Teacher first token | 500 ms | 1,100 ms |
| TTS first bytes | 300 ms | 650 ms |
| Device start | 60 ms | 150 ms |

- The teacher generates at 70 tokens/s, with answers of about 35 tokens (short) and 110 tokens (complex).
- A cold session adds 200–300 ms on each provider's first call.
- 150 sessions per cell, 1 cold turn plus 3 warm turns each, with a fixed seed. Each provider has its own random stream, so variants are compared on identical provider draws.

**Speech end → audio onset, ms. Batch STT (the approved model class).**

| Variant | Short p50 / p95 | Complex p50 / p95 | Fixed redirect p50 / p95 |
|---|---|---|---|
| baseline, warm | 3,217 / 4,518 | 4,240 / 5,557 | 1,838 / 2,728 |
| baseline, cold | 4,126 / 5,379 | 5,175 / 6,286 | 2,514 / 3,405 |
| scriptCache, warm | 3,217 / 4,518 | 4,240 / 5,557 | **1,520 / 2,277** |
| parallelModeration, warm | 2,992 / 4,306 | 4,004 / 5,322 | 1,838 / 2,728 |
| ttsPrefetch, warm | 3,030 / 4,254 | 4,036 / 5,307 | 1,838 / 2,728 |
| **allSafe** (all three), warm | **2,782 / 4,010** | **3,793 / 5,088** | **1,520 / 2,277** |
| allSafe, cold | 3,486 / 4,721 | 4,530 / 5,702 | 1,989 / 2,829 |

**Comparison only. Streaming speech-to-text is NOT approved (a different model class).** With allSafe, warm: short 2,293 / 3,356, complex 3,313 / 4,486, redirect **1,077 / 1,567**.

**Interrupted turns.** In the benchmark, the barge-in comes 900 ms after endpoint; the tests also cover 100–3,000 ms. In every variant, **0 of 600 interrupted turns played anything**. The sink stops synchronously when the new turn begins, and the pending decision is either `superseded` or `stale-turn`.

**Where the time goes** (allSafe, short question, warm; p50 per stage):

| Stage | p50 |
|---|---|
| Endpoint | 559 ms |
| Final transcript | 630 ms |
| Input moderation | 201 ms |
| Teacher, full answer (overlapping moderation) | 771 ms |
| Output moderation | 192 ms |
| TTS first bytes (prefetched) | 100 ms |
| Device onset | 63 ms |
| Gate | <1 ms |

**Moderation timeout.** In one cold mock turn, the moderation tail crossed the 3 s timeout, and the turn was correctly denied with the fixed "unavailable" line. The timeout setting is the worst case for that stage.

### Targets (p50 ≤ 1.5 s, p95 ≤ 3 s)

On these assumptions, the targets are **not met for teaching turns** by any safe variant.

- **Teaching turns.** The floor is the time before the server even has the question (VAD hangover plus final transcript, about 1.2 s with batch STT), plus a **complete** teacher answer. Validation and output moderation need the whole text before anything can be authorized.
- **Fixed redirects** with pre-rendered audio reach p50 about 1.5 s with batch STT, and about 1.1 s with streaming STT.

Real measurements may differ either way. These numbers decide what to measure, not what to ship.

## Optimizations

| Optimization | Safe? | Effect (mock, warm p50) | Cost |
|---|---|---|---|
| Pre-rendered fixed scripts (`scriptAudioCache`) | Yes. Fixed, reviewed text. | Redirect −318 ms | One-time TTS for about 15 lines |
| Teacher in parallel with input moderation (`parallelInputModeration`, default off) | Yes. Decisions and traces are identical to the sequential pipeline (tested across 12 prompts × 5 moderation behaviours), and a flag or failure discards the answer. | Teaching −225 to −236 ms | A flagged question still reaches the teacher model, after the deterministic harmful/injection checks and corpus retrieval. One wasted teacher call per flagged turn. |
| TTS prepared during output moderation (`ttsPrefetch`) | Yes. Prepared audio is never emitted unless the channel redeems the authorization. A flagged answer's audio is discarded (tested). | Teaching −187 to −204 ms | TTS is paid for answers that are later denied (rare) |
| Streaming speech-to-text | Gate unaffected; **needs owner approval** of a different model class | About −450 ms on every turn | Different pricing and contract |
| Shorter VAD hangover | Gate unaffected | About −1 ms per ms cut | Cuts off learners who pause; needs an on-phone trial |
| **Not offered:** playing teaching answers sentence by sentence before the whole answer is validated and moderated | **No.** It plays unapproved text. | — | — |
| **Not offered:** skipping output moderation, or reusing one learner's model answer for another learner without review | **No** | — | — |

**Proposal (not built; needs a decision).** A reviewed answer bank for the published standards. Common questions inside `OG.1.1.18` would be answered from pre-approved, pre-rendered answers that are owner-reviewed like the fixed scripts. Those turns would then cost about the same as a fixed redirect (mock p50 about 1.5 s batch, about 1.1 s streaming). Teacher generation would stay as the fallback for everything else. This fits "it only knows the standards". It would be a content-review task, not a safety change.

## C. Real-provider harness (dormant) and the paid test it needs

`latency/realHarness.mjs`, `latency/realRun.mjs` and `bench-latency-real.mjs` run the same controlled session against the real API.

**It refuses before any request** (exit 2) unless all of these hold. These rules were corrected in #81 7386177674 for Codex #97 and #99; see `CORRECTIONS.md`.

- `JEREMIAH_LIVE_LATENCY_PAID=true`;
- `OPENAI_API_KEY` is set;
- the **shared durable ledger** is reachable (Upstash/KV REST credentials of the preview). Owner #81 7384207221 set one cumulative $3 cap for this benchmark and the voice preview together. Every reservation goes onto the preview's Redis counters through an atomic EVAL (`latency/realHarness.mjs` `createLedger`).
- the **committed** approval record `voice/paidApproval.mjs` `VOICE_PAID_APPROVAL` is approved, with `benchmark.approved: true`. There is no approval file: `--approval` is refused. The record changes only through a reviewed commit naming the owner's comment. The run is bound to that record's:
  - exact adapter models (`whisper-1`, `omni-moderation-latest`, `gpt-4o-mini-tts`) and its teacher model, with the verified voice `marin`;
  - positive verified prices. Zero, negative or missing prices refuse.
  - `capCents` (at most 300, shared with the preview);
  - `benchmark.maxTurns` (at most 200);
  - expiry, which must not fall after the TTS model's retirement.

**While it runs:**

- Expiry is re-checked before each reservation and again just before each request leaves. That includes fixture synthesis and pre-rendering.
- Each call reserves a conservative upper bound **before** it is sent:
  - transcription: the verified fixture length, rounded up to whole seconds, plus 1 s;
  - TTS: the approved per-clip maximum, for text within the preview's TTS limit;
  - teacher: (whole request body in bytes + 2048) input tokens, plus the `max_output_tokens` the request sets. The body includes the instructions and the schema.
- If the provider reports teacher usage above the reservation, the excess is added to the ledger and the run stops.
- Turns are counted durably for each approval identity. A replayed approval, a restart or a concurrent run continues the same count.
- The teacher refuses any question whose input moderation has not cleared. `allSafe` (speculative teacher call) is refused on paid providers; the paid plan uses `allSafeSequential` instead.
- The ledger is our pre-send ceiling. It is not the provider's bill: set a provider project budget limit as well.
- It does not touch the pilot ledger or routes. Results keep timings and decisions only. Transcripts, audio and the key are not kept (tested).

**Proposed bounded paid run, for owner approval.** The plan is 2 variants (baseline, allSafeSequential), 120 turns in all:

| Scenario | Sessions × turns | Turns |
|---|---|---|
| Short | 5 × 4 | 20 |
| Complex | 5 × 4 | 20 |
| Redirect | 3 × 5 | 15 |
| Interrupted | 5 × 1 | 5 |
| **Per variant** | | **60** |

It also needs 4 synthetic prompt-audio fixtures and about 15 pre-rendered fixed lines.

| Item | Rough unit (owner to confirm against the pilot pricing config) | Estimate |
|---|---|---|
| Speech-to-text, about 120 × 3–6 s | whisper-1 about $0.006/min | about $0.05 |
| Moderation, about 300 calls | omni-moderation (believed free; owner to confirm) | $0 |
| Teacher, about 80 calls × about 1.5k in / 150 out tokens | depends on chosen model | about $0.05–0.60 |
| TTS: answers, redirects, fixtures, scripts | gpt-4o-mini-tts, about $0.015/min | about $0.10–0.30 |
| **Total estimate** | | **about $0.20–1.00** |
| **Proposed hard cap** | | **$3.00** (reservations are pessimistic) |

**What the paid run still cannot measure:**

- **Endpointing.** This runs in the client, so the harness emulates it as a configured 500 ms hangover after the fixture's known speech end.
- **Device audio onset.** The harness reports server first-bytes instead.
- **Real-network figures.** It also cannot capture iPhone/Safari behaviour or real network conditions.

Measuring those needs a separate on-phone owner session, similar to the Practice "clip audible +N ms" diagnostic. That session would also need approval.

## Decisions needed (none authorized here)

1. **Approve or decline the bounded paid run** above: the cap, the teacher model, the unit prices and an expiry.
2. **Whether to evaluate streaming speech-to-text.** It is a different model class and needs its own approval.
3. **Whether to pursue a reviewed answer bank** for published standards, to put common teaching turns near the target.
4. **Whether the teaching-turn target** should allow for the full-answer safety gate. On the assumptions so far it cannot reach p50 1.5 s without items 2–3.
