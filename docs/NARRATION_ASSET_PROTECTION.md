# Ash narration and Practice: asset protection before gpt-4o-mini-tts retires

> **Dec 24, 2026:** the lesson and Practice now play Jeremiah's Cedar recordings, put in by
> `scripts/add-cedar-lines.mjs`. What follows about Ash clips is history.

Assignment #81 7385780623, item 3 (also JP-08). Tests: `npm run test:narration-assets` (offline).

## Retirement evidence

- **Claim:** `gpt-4o-mini-tts` (and `tts-1`, `tts-1-hd`) shut down on **2027-01-06**. The replacement `gpt-realtime-2.1-mini` is **not** available on `/v1/audio/speech`. No non-deprecated OpenAI model remains on that endpoint.
- **Status:** documentation-cited only. The date comes from ChatGPT's citation (#81 7384854055) and from search summaries of the provider deprecations page and TTS guide. Claude could not open developers.openai.com from the sandbox, and one forum thread said the model was missing from the deprecations page. **The owner or ChatGPT should confirm the date on the live page.** It is recorded in one place, `app/server/modelRetirement.mjs`, so a correction is a one-line reviewed commit.

## Inventory and freeze manifest

`node app/scripts/narration-freeze-manifest.mjs` (offline) builds `docs/evidence/narration-freeze/manifest.json`: every string the shipped server allowlist can narrate, with its cache key, Blob path, length and text hash.

| Kind | Entries | Survives retirement? |
|---|---|---|
| Practice | 116 | **Yes.** All 116 have committed clips in `app/public/practice-audio`. `generate-practice-clips.mjs --verify` reports "OK: 116 clips verified"; one spelling variant uses its same-sound clip. |
| Lesson (classroom) | 43 | **Only if cached.** No clip is committed; they exist only in the private Vercel Blob cache (`jeremiah-audio/<key>.mp3`) or not at all. JP-08 reports 43 classroom Blob objects, which matches this count, but that is unconfirmed until the owner runs the read-only check below. |

- **Owner-run, read-only Blob check:** `BLOB_READ_WRITE_TOKEN=… node app/scripts/narration-freeze-manifest.mjs --blob`. It only reads (no put, no delete) and prints present or missing per key. Claude has not run it; the private store is outside the sandbox.
- If any lesson key is **missing**, it can still be rendered **before 2027-01-06** through the normal narration route (a learner or owner simply plays that scene). This uses the existing allowlist and the pilot's paid budget, with the same Ash voice and settings. No re-voice happens.
- **Recommended preservation step (owner decision):** after the check shows 43 of 43 present, copy those 43 MP3s into the repository like Practice (`app/public/narration-audio/` plus a sha256 manifest). Then they no longer depend on the Blob store at all. This is a separate, small, reviewable change.

## Behaviour changes in this PR (narration route)

`narrationGenerationBlocker` runs **only on a cache miss**, just before the provider call.

| Condition | Before | After |
|---|---|---|
| Model in service, not frozen | Generate, cache, serve | **Unchanged** |
| `JEREMIAH_NARRATION_FROZEN=true` (owner switch; unset by default) | n/a | Serve cache only; a miss returns 503 `narration_frozen` with no provider call |
| On or after the retirement date | Provider call fails with 502 | No provider call; 503 `narrator_model_retired` |

- Cached and committed clips **always keep playing**.
- The learner keeps the on-screen text. `useLessonNarration` already shows "Audio is unavailable right now", which is the captions-only fallback. Practice falls back to on-screen text when a clip is missing (`practiceClips.js`).
- There is **no automatic re-voice, substitute model or substitute voice**. `NARRATOR` (`ash`, `jeremiah-ash-v1`) is unchanged, and a test pins it.
- **Pilot impact before 2027-01-06 with the flag unset: none.** The only new work on the live path is one date comparison on cache misses.

## Owner decisions

1. Confirm the retirement date on the provider's deprecations page.
2. Run the read-only `--blob` check, and approve committing the 43 lesson MP3s once all are present.
3. Set `JEREMIAH_NARRATION_FROZEN=true` in production once the 43 are confirmed, to stop any further paid narration? It is optional; retirement stops generation automatically.
4. Re-voice in Marin is **not** recommended for preservation. If it is wanted for brand consistency, it is a separate decision with its own budget, before 2027-01-06, and it changes every cache key.
