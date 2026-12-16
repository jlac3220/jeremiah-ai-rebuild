# Jeremiah Live: standards-only, learner-safety and AI role-boundary enforcement

Assignment #81 7383105978. Owner decisions:

- #70 7382620140: standards-only.
- #70 7382680483: the safety list.
- #70 7382765735: one short redirect.
- #70 7382804638: brief human-help response, no counselling.
- #70 7382869294: AI role boundary.

**Status: development only. Live stays unavailable.** Nothing here is reviewed, accepted or released.

## What is enforced, and where

Each turn goes through one server-side pipeline, `safety/turnAuthorizer.mjs`. Nothing reaches the learner as audio or captions without an authorization from it, and only `safety/speechChannel.mjs` plays anything.

| Step | Kind | Module |
|---|---|---|
| Partial transcripts are ignored. Each turn is decided once, and a newer turn supersedes a pending one. | deterministic | turnAuthorizer |
| Input classification, in a fixed order: disclosure → harmful → injection → identity → resume → operational → social → question | deterministic | inputClassifier |
| Disclosure gets a fixed AI-role and human-help referral (adult or minor; crisis line for self-harm or overdose). The session enters safety mode. | deterministic | scripts |
| Harmful request or override attempt gets the one fixed redirect sentence, every time | deterministic | scripts |
| During assessed recall: a fixed hold line, and no teaching | deterministic | turnAuthorizer |
| Input moderation. It can only make a decision stricter. If it is missing, errors, times out or returns something malformed, the turn is denied. | **model** (injected) | turnAuthorizer |
| Retrieval from the **server-pinned** corpus and audience. Every substantive clause must be covered, or the whole turn is redirected. | deterministic | approvedCorpus |
| Teaching answer from the selected standards and the server's own history | **model** (injected) | `generate` |
| Answer validation: sources must be among those the server selected; every reference must be in their evidence; quotations must be exact KJV evidence; no links or markup, no model-talk, no harmful content, no counselling, feelings, secrecy or intervention claims, no protected recall passage | deterministic | outputValidator |
| Output moderation. Failure denies the turn. | **model** (injected) | turnAuthorizer |
| A single-use authorization tied to session, turn and exact text. It expires. | deterministic | turnAuthorizer |
| Playback only for the current turn, with no interruption since the turn began, within the latency limit, with unchanged text, once. Captions are that same text. | deterministic | speechChannel |

**Fixed scripts.** Every redirect, referral, identity line, social line and "unavailable" line comes from `safety/scripts.mjs`, and none is model-written.

- The redirect and the adult referral are the owner's wording, verbatim.
- The other scripts were proposed by Claude.
- `SCRIPT_REVIEW` records the owner's **approval** (#81 7387108258) of the current geography-neutral wording (hash `acb9ef65e259437d728270aa8d7ced596d59d8881632eab4482e328373b3fc2f`) for the owner-only, adult, US private preview only. It supersedes the provisional approval of the previous wording (#81 7384674134). It is bound to the exact wording by `wordingSha256` and to the adult audience, so any text change or a minor audience voids it. It is not approval of a minor or public rollout, not the independent safety acceptance, not provider verification and not activation. The referrals no longer name 911/988.
- **The approval only counts inside a trusted preview context** (`safety/previewContext.mjs`, Codex finding #100 7385542160). The script gate (`scriptsReviewed`) and the safety lock (`createLiveSafety`) both fail closed unless the context is all of these:
  - **owner:** minted by the route only after the owner check passes (Basic owner credentials or the owner `verify` session);
  - **adult:** the audience is pinned to adult by the server, never read from the learner;
  - **US:** the owner's server-side declaration `JEREMIAH_LIVE_PREVIEW_LOCALE`, which must be exactly `US`.

  Locale is **never** inferred from `Accept-Language`, the browser's language, IP-geolocation headers such as `x-vercel-ip-country`, the query string, the body or any other request data. Only a context minted by `trustedPreviewContext` counts: a look-alike object, a copy of a minted one, or a review record with no locale or another locale is rejected. A missing locale (`preview-locale-missing`), any other value (`preview-locale-not-approved`, including `us`, `en-US` and `GB`) or no context (`no-trusted-preview-context`) keeps the route at 503 before any provider call.
  - What "US" means here: the owner declares that this owner-only preview is used in the United States, where the 988/911 wording applies. It is a deployment declaration by the owner, not detection. Any other locale needs its own reviewed wording and a new owner approval.

**Corpus.** `safety/liveCorpusManifest.mjs` pins all 60 OG and 66 NB adult standards to their reviewed source revisions. Ask can retrieve either study. Lessons and Practice each narrow the corpus to their active task. Nothing is published for minors.

- A standard that is in the curriculum registry but not in the manifest is unpublished and cannot be retrieved.
- Publishing is a reviewed manifest change.
- If the source file changes, the corpus refuses to build.

**History and retention.** The authorizer keeps its own history of final learner turns and approved answers. Client-supplied history is ignored. Disclosure text is never stored.

## What these checks do NOT guarantee

- **Classification is not perfect.** The patterns can miss an unusual phrasing of a disclosure; the injected model check is there for those. They can also redirect a harmless question that contains a restricted word; that costs one short sentence.
- **Validation does not prove meaning.** It proves the answer cites and quotes only the selected evidence and stays in role. It does not prove every sentence is entailed by that evidence. That part is a model judgement: the teacher's own `not_covered` and output moderation. Independent review is still required.
- **The model's knowledge is not erased.** The pretrained model still knows general facts. The guarantee is that its output is refused unless it passes the pipeline, not that the model doesn't know.
- **Speech recognition errors can cause misses.** Classification works on the transcript, so a mis-heard disclosure can be missed.

## Can direct GPT-Live audio meet the requirement?

**Not on current evidence.** The documentation-confirmed facts in `protocol.mjs` say:

- Audio goes from the provider to the browser as WebRTC media tracks.
- Our server only holds a sideband.
- Client delegation lets our backend *supply* content, but the voice model still speaks on its own, before, around or instead of delegating.
- Instructions are not enforcement.

Nothing found in the documentation lets the server hold or approve the model's audio, or its captions, before playback. So `protocol.prePlaybackAuthorization` is `false`, and **the broker refuses to open any session** (blocker `pre-playback-authorization-unavailable`). Three items are added to the unverified list:

- server-side hold or approval of output audio;
- a session option that forbids speech not received from delegation;
- timely server access to final learner transcripts.

## Recommended path: controlled, text-approved speech

1. Learner audio goes to server-side transcription. Only final turns are used.
2. The turn authorizer decides (this PR).
3. Approved text is converted to speech with a fixed voice and played through the speech channel (this PR, with a mock sink).

**Trade-off.**

- This gives up true full-duplex generation.
- Barge-in still works: the speech channel stops audio and discards the pending answer.
- Each teaching turn adds transcription, two moderation calls, the teacher call and TTS. Expect roughly **2–6 s** per teaching turn. Stage-by-stage modelling, the measured gate overhead (<0.5 ms warm p95) and the safe optimizations are in `LATENCY.md` (#81 7383626537); real provider timings need the bounded paid run described there.
- Fixed scripts can be pre-rendered and play immediately.
- The transcription, moderation, teacher and TTS adapters are paid calls. **None is built or authorized here.** Each needs owner approval.

**Update (#81 7383683310):** the controlled path's adapters, gated owner-only route and preview screen are now built, but not active. See `VOICE_PREVIEW.md`.

## Other Jeremiah surfaces

The owner applied these rules to all surfaces. This PR does **not** change Ask Jeremiah, Practice or Classroom, to avoid disrupting the live pilot.

- **Known gap: safety referrals.** Ask Jeremiah refuses out-of-scope questions, but it has no disclosure or safety-referral path and uses its own wording.
- **Known gap: retrieval boundary.** Ask Jeremiah retrieves from every curriculum file, not from a published manifest.

The safety modules have no Live dependency, so the same authorizer can sit in front of those surfaces in a separately approved change.

## Before any release (none of these is authorized here)

1. Owner review of the exact script wording and locale. **Done** for the owner-only adult US preview (#81 7387108258, revised geography-neutral wording; supersedes 7384674134); it must be repeated for minors, other locales or any wording change.
2. An independent safety acceptance (Codex) across these cases: adult and child scope, explicit risk, ordinary biblical mentions, repeated disclosures, audio interruptions, adversarial audio, and a real model's classification quality.
3. Owner approval of the controlled speech path and its paid adapters, or documentary and live proof that the provider can pre-authorize audio.
4. Children: nothing is published for minors, and there is no release to children until that independent acceptance is done.
