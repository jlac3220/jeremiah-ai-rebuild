# Jeremiah Live: what still blocks a real session (Claude, #81 7381987874)

**Live network stays unavailable.** The broker reports these blockers through `broker.blockers()`, and every open or delegate call refuses while any of them is present. Nothing here is routed, so no paid endpoint exists.

1. **The provider protocol is unverified** (`protocol.mjs`, `verified:false`).
   - This sandbox could not reach developers.openai.com or learn.microsoft.com.
   - Secondary sources corroborate the endpoint, the model, the SDP-in-`transport` request and the id + SDP answer response, plus the pricing.
   - Secondary sources do **not** confirm several parts of the draft:
     - `delegation:{type:"client"}`. Examples show `delegation.responses` to a backend model instead.
     - When `session.started` fires on WebRTC.
     - The mute, usage and close event names, and `allowed_client_events`.
     - The hangup endpoint.
     - The data-channel label.
     - What `store:false` means for retention.
   - **Fix:** someone with docs access confirms each line in `LIVE_PROTOCOL.unverified`, corrects `protocol.mjs` and `sessionOffer.mjs`, and only then sets `verified:true`, as a separately reviewed change.
2. **There is no durable atomic store yet.**
   - The broker requires a store that declares `durable:true` and `atomic:true` and implements `STORE_METHODS`. The only implementation is the in-memory test double in `test-broker.mjs`.
   - The repo already has Upstash Redis EVAL (`server/pilotSecurity.mjs` `redisEval`). A Lua-script store built on it is the natural next step, but it was not built or exercised here: it would touch shared KV and needs review.
3. **The provider client and hangup adapter don't exist.** They depend on (1). No code in this slice calls a provider.
4. **Delegation needs a trusted sideband.**
   - The broker's `delegate()` reuses Ask Jeremiah through `teacherDelegation.mjs` and is tested with a mocked fetcher.
   - Still missing: how the provider's delegation request reaches the server (client relay or provider-side Responses delegation), which depends on (1).
   - Real calls must also run inside the existing pilot provider-budget context (`withPilotService` / `reserveProviderCall`).
5. **There is no HTTP route, owner-trial host or budget approval.**
   - `createOwnerAuthorizer()` reuses the pilot owner Basic-auth check.
   - Exposing a route, an actual dollar budget and the first paid owner trial each need separate owner approval after independent safety review (Codex) and design review (Gemini).
6. **The real transport adapter for the screen is missing.** `#live-mock` runs only on `mockLiveTransport.js`. Wiring it to `liveTransport.mjs` waits on (1) to (5), then needs physical iPhone Safari and desktop testing of real audio, overlap and standby.

**Do not claim genuine conversational audio** until a paid owner-only trial is authorized and tested.
