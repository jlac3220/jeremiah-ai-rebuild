# Jeremiah Live: what still blocks a real session (Claude, #81 7382533372)

**Live network stays unavailable.** Four independent locks are all closed:

- The server gate (`liveServerGate`) is off.
- The broker's protocol gate needs `verified:true` **and** an empty `unverified` list.
- **Learner safety** (#81 7383105978, see `SAFETY.md`). The safety layer must be accepted: owner-reviewed scripts plus an independent safety acceptance. Neither exists.
- **Pre-playback authorization.** The provider cannot be shown to hold model audio until the server approves it, so `protocol.prePlaybackAuthorization` is false. The recommended route is the controlled speech path in `SAFETY.md`.

No route is mounted under `app/api/`, so no preview or production deployment can serve Live.

## Evidence levels (`protocol.mjs`)

**Documentation-confirmed.** ChatGPT read the official docs on 2026-12-03 (#81 7382120603). The line references are kept in `protocol.mjs`. Claude's sandbox cannot reach developers.openai.com. Confirmed:

- `POST /v1/live/sessions`, with the 201 response returning `session.id` and `transport.sdp`.
- `delegation:{type:"client"}`.
- `allowed_client_events`.
- The `oai-events` data channel. The client waits for `session.started` and never sends `session.start`.
- Mute and unmute, with their acknowledgements.
- `session.usage.updated` and `session.closed`, with `seconds`, `active_seconds` and `paused_seconds`.
- Ending is `session.close` followed by waiting for `session.closed`.
- REST `/hangup` is **SIP only**.

**Live-validated: none.** No paid trial has been authorized or run.

**Still unverified.** These fields are null or isolated, so nothing can depend on a guess:

1. **Sideband URL and authentication** for attaching to an existing WebRTC session (`sideband.url` is null).
2. **Whether a sideband can attach at any time.** Stateless termination from another server instance depends on this.
3. **Whether a sideband `session.close` tears down the browser peer**, and how fast billing stops.
4. **Any provider-side maximum session duration or idle expiry for WebRTC.** This is the only hard stop if our server is down.
5. **Client-delegation request/result event names and payloads** (`delegation.*` are null, so relay is off).
6. **Speech, interruption, standby and transcript event names.** The real screen shows none of them.
7. **The error event shape.**
8. **Whether `paused_seconds` bills at the standby rate.** Until confirmed, settlement bills it at the active rate.
9. **How backend charges appear in usage.** We add our own 1¢ per delegation.
10. **What `store:false` means for retention.**

## Termination design (WebRTC, no SIP hangup)

- **Primary path:** the server holds one trusted sideband per session (`liveHost.mjs`).
  - Owner End and the expiry watchdog send `session.close` there and wait for `session.closed{usage}`.
  - Usage is settled only from that event.
- **If the held sideband is gone:** the server attaches a fresh sideband by session id. This is item 2, unverified.
- **If no `session.closed` arrives:**
  - The record becomes `uncertain` and keeps its whole reservation.
  - It blocks any new session (concurrency is 1).
  - The watchdog keeps retrying, and there is never an automatic restart.
  - The owner can settle it manually from dashboard usage with `reconcile()`.
- **Not yet enforceable:** a hard stop when our server cannot reach the provider at all. That needs item 4.

## Hosting

- **Delegation relay and usage need a long-lived sideband connection**, for up to 5 minutes per session.
  - Vercel serverless functions do not hold a WebSocket open between requests.
  - Options: Vercel Fluid compute with a long max duration, or a small separate always-on worker.
  - This must be decided before mounting the route.
- **The expiry watchdog needs a scheduler.** Options: Vercel Cron (minimum 1 minute) or the same worker.

## Owner checklist before the first real session

These run in this order. Each one is a separate owner approval. None is done or authorized by this PR.

1. Confirm unverified items 1–5 in the official reference, and record them in `protocol.mjs`. This is a reviewed change; it only clears the list.
2. Codex independent safety review and Gemini design review of PR #94 and this PR. This includes **independent acceptance of the learner-safety layer** (`SAFETY.md`) and owner review of the fixed script wording.
3. Choose hosting for the sideband and watchdog (see Hosting).
4. Create a **separate** Upstash database, or approve `{jeremiah-live-trial}:<label>:` in the existing one. The pilot keys `{jeremiah-pilot-v1}:` are never touched either way.
5. Set a trial budget in cents. The suggestion is 100¢, which is about 2 worst-case 5-minute sessions at the 37¢ reservation each.
6. Mount the route (`app/api/jeremiah-live.js` → `createLiveHost`) on an owner-only preview. Then set `JEREMIAH_LIVE_OWNER_TRIAL=owner-approved-trial` and `JEREMIAH_LIVE_BUDGET_CENTS` there only. The gate refuses production.
7. Run the first owner-only session on a physical iPhone (Safari) and on desktop. Check against the provider dashboard usage.
8. Only then move facts from documentation-confirmed to live-validated.

**Do not claim genuine conversational audio** until step 7 is authorized and done.
