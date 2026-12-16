# Jeremiah Live: review coverage plan for the integrated safety stack

Assignment #81 7385558440. Prepared by Claude. **This is a plan, not an acceptance.** Independent safety acceptance belongs to Codex, and the owner decides.

## Why one review was not enough

The first paid Codex advisory review (run 47155134861, #100 comment 7385542160) saw only #100's diff: 6 files, 17,576 bytes. #100 is the top of a stack, so that review did not cover the safety layer, the latency harness or the voice route below it.

## The stack

| Slice | PR | Branch | Pinned head | Diff from its base |
|---|---|---|---|---|
| Safety gate | #96 | `claude/live-safety-gate` | `69f6792f7b496b4ec445324e0e94771926dcb6ee` | about 119 KB |
| Latency bench | #97 | `claude/live-latency-bench` | `889d3db5f759bd23b2fbf78b788cceb12b83bd0e` | about 84 KB |
| Voice preview | #99 | `claude/modest-knuth-rp071v` | `57e4a3421b6c638b07d5dacb7906d8ca2f66aad2` | about 159 KB |
| Owner script approval | #100 | `claude/modest-knuth-fywhqi` | `4d3cb2818dd9191902ffafb796d38f1669946983` | about 18 KB |
| Trusted US context fix | the draft stacked on #100 | `claude/modest-knuth-6z8ea2` | see the PR | small |

The whole stack, from #96's base `f80129e` to the fix, is about 337 KB across 53 files. That is **over the workflow's 300,000-byte diff cap** (`.github/workflows/codex-review.yml`), so one run cannot review it all.

## Recommended coverage: one run per slice, pinned, bottom up

1. Run `codex-review` once per PR above, using its exact pinned head and `focus: safety-gates`. Each slice fits under the cap. Effort `low` is enough for #100 and the fix; `medium` is recommended for #96 and #99, which hold most of the safety logic.
2. Review bottom up (#96, #97, #99, #100, fix). A later slice's finding can depend on code from an earlier one.
3. If any slice changes after it is reviewed, its pinned SHA no longer matches, and that slice is reviewed again.
4. Full acceptance needs **all five** runs with no blocking findings, plus the cross-cutting checks below. A clean run on one slice is not acceptance of the stack.

Five runs at low or medium effort fit inside a modest OpenAI project budget. The owner sets that hard budget; GitHub cannot cap dollars. Claude makes no paid call.

An alternative is a single review-only draft PR from `f80129e` to the fix head. It needs either the owner to raise the diff cap in the workflow, or the review to exclude tests and docs. I don't recommend either: a narrower review can miss the tests that prove the locks, and raising the cap is a workflow change the owner would have to approve.

## Cross-cutting invariants the reviewer should confirm across slices

Each slice is reviewed alone, so these checks need code from more than one PR:

- **Fail closed end to end.** With the shipped records (`SCRIPT_REVIEW` provisional, `VOICE_SAFETY_ACCEPTANCE` false, `VOICE_PAID_APPROVAL` not approved), no route reaches a provider. This covers `voiceRouteHandler`, `voicePipeline`, `liveSafety` and the broker.
- **Script approval scope.** The approval counts only inside a trusted owner, adult, US context minted from server config after the owner check (`safety/previewContext.mjs`). No request data feeds the locale.
- **Only authorized text is spoken.** Every audio byte comes from text the turn authorizer approved, or from a fixed script, through `speechChannel`. Captions equal the spoken text.
- **Owner only.** The only password-free path is the server-verified owner passkey (`server/ownerPasskey.mjs`). A non-owner gets 403 before any context, pipeline or reservation exists.
- **One $3 ledger.** The voice preview and the #97 benchmark share one cumulative ledger. Every paid attempt reserves an upper bound before the call.
- **KJV and doctrine.** The corpus publishes only `OG.1.1.18` (the Shema) for adults at a pinned source hash. Scripture text is KJV and is checked verbatim. Teaching stays within the approved standards: Apostolic Oneness and continuity from the Old Testament to the New.
- **No production effect.** The preview gate never opens on production, on `pilot.jeremiah.app` or with `PILOT_RELEASE_APPROVED=true`.

## Not done here

- No review was dispatched.
- No paid call was made.
- No acceptance record was written.
- No merge, deploy, settings or variable change was made.

## Consolidated corrections slice (#81 7386177674)

This draft is stacked on #103 `42424d3`. It fixes the Codex #96, #97 and #99 findings and carries the geography-neutral script revision. `CORRECTIONS.md` maps each finding to its source and tests. Review it as one pinned run against its own head. Its diff is limited to `prototypes/jeremiah-live/` and the `test:live-voice` script line in `package.json`.
