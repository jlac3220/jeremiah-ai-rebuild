# Jeremiah Live — offline engineering foundation

**Activation readiness (#81 7389831940):** see `READINESS.md`, which has the consolidated acceptance matrix, the provider facts still to verify, the config and approval order, the owner-only runbook and the timeout-free recovery procedure. Run `npm run test:live-readiness`.

Issue #91; isolated from approved PR #90. No server or API route, no microphone request on import, no OpenAI credentials or live API call. Run the dependency-free checks from `app/`: `npm run test:live-broker` (transport + broker) and `npm run test:live-mock` (mock owner screen).

Slice 2 (Claude, #81 7381987874):
- `protocol.mjs` holds every provider string. It is marked **UNVERIFIED** and gates every provider path.
- `brokerCore.mjs` is the server-only, fail-closed broker covering auth, budget, concurrency, expiry, hangup, reconciliation and bounded delegation.
- `teacherDelegation.mjs` connects the broker to Ask Jeremiah and the pilot owner check.
- The mock-first owner screen is at `#live-mock` in preview builds only (`src/features/live/`).

Slice 3 (Claude, #81 7382533372): dormant real adapters, all injected, none mounted.
- `protocol.mjs` separates three evidence levels: documentation-confirmed, live-validated (none) and unverified.
- `providerClient.mjs` creates sessions over an injected fetch. `sideband.mjs` is the trusted sideband (close/usage/mute/delegation). There is no SIP REST hangup.
- `redisStore.mjs` is the durable atomic Lua store under `{jeremiah-live-trial}:`. `testRedisDouble.mjs` is its mocked EVAL, checked against real Lua on a throwaway local redis-server.
- `liveRouteHandler.mjs` has the server gate, off by default. `liveHost.mjs` is the composition root.
- `src/features/live/realLiveTransport.js` is the owner screen's real transport, offered only after the server says available.
- Tests: `npm run test:live-broker`, `test:live-mock`, `test:live-e2e` (all offline, in CI).

See `BLOCKERS.md` for what still stands between this and a real session, and the owner checklist.

The session contract targets GPT-Live-1.1 via the documented unified WebRTC SDP exchange. Marin is a provisional audition voice, not a product decision. Only a trusted server can create the provider session; the browser receives an opaque server-owned session reference and SDP answer. The client supports a single user-initiated connection, startup timeout, graceful close and remote hangup fallback. Protocol events establish connection and final usage; captions are not evidence of audible speech. The local timer is NOT a financial enforcement boundary.

Before any paid or hosted trial:
- Implement authenticated adult owner-only exchange and server-side durable atomic budget/concurrency reservation, expiry watchdog and authenticated session hangup; reconcile provider usage and uncertain startup/close (no automatic retry).
- Connect client delegation on a trusted sideband to current standards-backed teaching service. Substantive doctrinal speech must await vetted backend results; evaluate actual grounded responses and interruptions; instructions alone are not a guarantee.
- Validate provider API availability, session config/event contract and storage/retention disclosures; no app recording or persistent transcript storage by default. Explicit microphone consent and visible mute/end; test cancellation/late grant, background, unload and disconnect.
- Add a separate preview-only owner screen using shared VoicePresence, actual audio activity and overlapping speech handling; test physical iPhone Safari and desktop. Keep assessment, independent recall, grades/progress and pilot untouched. Keep Ash fallback.
- First live session only after owner approval of actual budget and security review; active $0.05/min, standby $0.02/min plus backend charges. Use provider-confirmed usage; never claim a client timer is a hard spend cap.

Sources: https://developers.openai.com/api/docs/guides/live
https://developers.openai.com/api/docs/guides/voice-webrtc?api=live
https://developers.openai.com/api/reference/resources/live/methods/create
https://developers.openai.com/api/docs/guides/live-conversations
