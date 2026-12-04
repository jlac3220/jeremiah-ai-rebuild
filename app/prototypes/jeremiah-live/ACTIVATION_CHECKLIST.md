# Jeremiah Live voice preview: private activation checklist

Assignment #81 7385780623, item 4. **Nothing in this file has been done.** No environment variable was changed and nothing was activated, deployed, merged or paid for.

- Config template: `activation/preview.env.template` (no secrets).
- Offline check: `node scripts/live-voice-activation-check.mjs --env-file <filled copy>`. It evaluates the same functions as the route, prints every blocker, and reports secrets only as set or unset. Exit code 0 means every code lock is open.

Today it reports **NOT READY**: the preview gate is off, the locale is unset, the revised geography-neutral scripts await owner approval of their new wording hash, the safety layer has no independent acceptance, the paid approval is not approved, and the configuration is missing.

> **Update, #81 7414709458:** the speech model now depends on the voice, and only a character-billed profile can activate. Use `voice:'onyx'` with `tts:'tts-1'` and price key `usdPerMillionChars`. Marin (`gpt-4o-mini-tts`) is refused with `tts-cost-bound-unenforceable` because its cost has no pre-call ceiling. Where the rows below say Marin, `gpt-4o-mini-tts` or `maxAuthoredClipUsd`, read them with this in mind. The current shortest plan is in `TRIAL_READINESS.md`.

## Locks, in route order (each fails closed)

| # | Lock | Opened by | Evidence it needs |
|---|---|---|---|
| 1 | **Preview gate** → otherwise 404 | Env: `JEREMIAH_LIVE_VOICE_PREVIEW=owner-approved-voice-preview`, and `JEREMIAH_LIVE_VOICE_PREVIEW_BRANCH` equal to the deploying branch. Vercel must report `VERCEL_ENV=preview`. `PILOT_RELEASE_APPROVED` must not be `true`. The pilot hostname is refused. Budget and attempts must be set. | The branch name is the owner's choice |
| 2 | **Owner only** → otherwise 403 | Basic owner credentials, the owner `verify` session, or the server-verified owner passkey (`server/ownerPasskey.mjs`). No unverified or anonymous path. | — |
| 3 | **Trusted context** | Env `JEREMIAH_LIVE_PREVIEW_LOCALE=US`. The audience is pinned to adult by the server. **Limitation:** this is the owner's declaration that the preview is used in the US by the owner. Nothing checks where the device actually is, and nothing may: browser language, IP-country headers and the request are all spoofable and deliberately ignored. It supports the provisional script approval only, and is not an age or location check for any wider audience. | #81 7385684438 |
| 4 | **Safety layer** | `SCRIPT_REVIEW` must match the current wording. **Done:** owner approved the geography-neutral revision (#81 7387108258), bound to `acb9ef65…3fc2f`, adult US scope only; minor rollout unapproved. Also needed: the corpus manifest pin and `VOICE_SAFETY_ACCEPTANCE.independentSafetyAcceptance=true` through a reviewed commit naming the reviewer | Codex per-slice reviews of #96, #97, #99, #100 and #102 with no blocking finding (`REVIEW_COVERAGE.md`) |
| 5 | **Paid approval**, committed in `voice/paidApproval.mjs` | `approved`, `approvalRef` (`#70`/`#81` comment), `approvedBy:'owner'`, `expiresAt`, `capCents ≤ 300`, `voice:'marin'` with `voiceVerified` and evidence. `models` must equal the exact adapter models (`ADAPTER_MODELS`) plus the teacher model. Also required: `pricing` with **positive** prices, plus `pricingEvidence`. The benchmark additionally needs `benchmark.approved:true` and `benchmark.maxTurns`. Expiry is re-checked before every provider attempt | The owner's comment; the provider pricing page on that date |
| 6 | **Model retirement** (new) | `expiresAt` must be **≤ 2027-01-06T00:00Z** while TTS is `gpt-4o-mini-tts` (`approval-outlives-tts-model`). From that date every session is refused (`tts-model-retired`). | `server/modelRetirement.mjs` (date documentation-cited, unverified) |
| 7 | **Prices equal** | Env `PILOT_MODEL_PRICING_JSON` entries must **equal** the committed prices for `whisper-1`, `gpt-4o-mini-tts` and the teacher | Same as 5 |
| 8 | **Server config** | `OPENAI_API_KEY` (a separate OpenAI project with a hard project budget), `JEREMIAH_OPENAI_MODEL_FAST`, `PILOT_SESSION_SECRET` (≥ 32 chars), and the voice `marin` | — |
| 9 | **Ledger** → otherwise 429 | `JEREMIAH_LIVE_VOICE_BUDGET_CENTS` (≤ 300; code ceiling) and `JEREMIAH_LIVE_VOICE_MAX_ATTEMPTS` (≤ 1500). There is **one $3 ledger** in Redis, shared by the preview, the 120-turn benchmark and any future streaming STT, plus the pilot paid daily and monthly budget. | — |

## Exact steps for the owner (in order, each a separate approval)

1. Wait for Codex acceptance of all five slices. Commit the acceptance record (reviewed PR).
2. Verify on the provider's pages: Marin on `gpt-4o-mini-tts`, the three prices, and the retirement date. Commit `VOICE_PAID_APPROVAL` with ref, expiry (≤ 2027-01-06, recommended ≤ 7 days), cap ≤ 300, prices and evidence (reviewed PR).
3. In Vercel → Settings → Environment Variables, add the template's values as **Preview** variables **scoped to the one preview branch**. Never Production.
4. Run the offline check on the same values. Expect exit 0.
5. Deploy that branch's preview. Open `GET /api/jeremiah/live-voice?action=status` as owner. Expect `available:true` and the ledger at its current spend.
6. Run the first session on the owner's iPhone (Safari) and on desktop. Compare spend with the OpenAI dashboard.

## Kill switch (fastest first)

1. **Instant, every instance, no deploy:** exhaust the shared ledger. In the Upstash console for the pilot database, run `SET {jeremiah-pilot-v1}:live-voice:ledger:v1:attempts 1500`. Every later reservation (preview, benchmark, streaming STT) fails with 429 before any provider call. The pilot keys are untouched. Undo by setting it back to the previous value.
2. **Revoke the OpenAI key** for the separate preview project, in the OpenAI dashboard. Every call fails, and the route's fail-closed paths serve captions or 503.
3. **Close the gate:** delete `JEREMIAH_LIVE_VOICE_PREVIEW` from the preview environment and redeploy. The route then answers 404.
4. **Let it expire:** the approval stops every paid call after `expiresAt`, checked before each provider attempt, and in any case at the model retirement date.

The voice-rejection marker (`{jeremiah-pilot-v1}:live-voice:ledger:v1:voice-rejected:marin`) is read before readiness and before every TTS attempt on every instance. If Redis cannot be read, the route fails closed with `voice-rejection-unverified`. Clearing a marker is a deliberate owner action: delete the key, and only after the cause is understood. The per-voice speech lock (`…:speech-lock:marin`, Codex #105) is checked atomically with every TTS charge. An unconfirmed lock blocks every instance until the owner recovers it (VOICE_PREVIEW.md, "Speech synthesis lock and owner recovery").

The live pilot is never affected by any of these. The preview route refuses production and the pilot hostname.

## Not covered by this checklist

- **Streaming STT** (`STREAMING_STT_PLAN.md`) stays dormant. It needs its own approval and a wiring commit, and leaves `JEREMIAH_LIVE_STREAMING_STT` unset.
- **A non-OpenAI TTS provider** (`STREAMING_TTS_PROVIDERS.md`) needs a separate review and approval.
