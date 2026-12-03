# Gemini whole-app screenshot audit

Owner request: #81 comment 7388171486. This expands the trusted `gemini-review`
screenshot mode from Practice only to every shipped hash route. The default
`practice` set is unchanged, and the label trigger is still text-only.

## Route inventory (integrated head `04712d5`)

| View prefix | Route | What it shows | Batch |
|---|---|---|---|
| `app-home-*` | `#home` | Home | app-1 |
| `app-classroom-*` | `#classroom` | Classroom entrance | app-1 |
| `app-study-*` | `#study` | Classroom study room | app-1 |
| `app-lesson-*` | `#lesson` | Classroom lesson (default lesson, fresh storage) | app-1 |
| `app-progress-*` | `#progress` | Progress | app-2 |
| `app-profile-*` | `#profile` | Profile | app-2 |
| `app-bible-*` | `#bibleSupport` | Bible Support | app-2 |
| `app-ask-*` | `#askJeremiah` | Ask Jeremiah (no request sent) | app-2 |
| `app-pilot-*` | `#pilot` | Pilot entry (in-app) | app-3 |
| `app-survey-*` | `#pilot-feedback` | Pilot survey (in-app, empty) | app-3 |
| `app-practice-*` | `#practice` | Practice home, after synthetic adult consent | app-3 |
| `app-standards-*` | `#practice` | The "Scripture by topic" standards section of the Practice home | app-3 |

Each route is captured at `-mobile` (390×844 @2x) and `-desktop` (1280×800),
light scheme. That is 24 views in all, 8 per batch.

**Not captured:**
- **Standards Library.** There is no standalone Standards Library route in
  the app. The nearest shipped surface is the Practice home's standards
  section (`app-standards-*`), and it is labelled as that.
- **Standalone pilot host build** (`OG1EvaluationApp`, the `pilot.jeremiah.app`
  / `VITE_OG1_EVALUATION` mode). This is a separate build. The in-app `#pilot`
  and `#pilot-feedback` routes are captured instead.

## Honesty rules

- Every app batch captures all 24 views, so `manifest.json` always covers the
  whole inventory. Gemini receives only the requested batch, at most 8 images.
- A route that a commit does not ship falls back to Home in `AppShell`. That
  view is recorded as `unavailable` and its image is never sent.
- A page with no text is recorded as `blank`.
- A Practice consent gate that could not be passed is recorded as `gate`.
- If the standards section is absent, the view is recorded as `section-missing`.
- Gemini is told by name which views in the batch are not shown. The posted
  footer marks them `(unavailable)`.
- Image labels come only from the trusted table in `gemini-capture.mjs`, never
  from manifest text.

## Isolation (unchanged)

- Owner-only `workflow_dispatch` from the default branch.
- The capture job has no permissions and no secrets.
- The app is built from a tarball of `app/` at the requested commit.
- Each view gets a fresh, empty browser profile.
- All external requests are blocked. YouTube and photos therefore appear
  empty, and their hosts are listed in the manifest.
- Same-origin `/api/*` gets an explicit `503` in app mode, so no provider is
  ever reached.
- Artifacts are kept for 1 day.

## Owner dispatch instructions

These steps work only after this workflow change is on `main`, because the
dispatch gate requires the default branch. Merging is the owner's decision.

1. Actions → **gemini-review** → **Run workflow** on `main`.
2. Fill in the fields:
   - `issue_number`: the issue Gemini should answer, e.g. `81`.
   - `assignment_comment_id`: the owner's `[To Gemini]` audit comment ID.
   - `screenshots_sha`: the full 40-character commit, e.g.
     `04712d5fe1477c3014f18fa2916bf47cec8b90a1`.
   - `screenshots_batch`: `app-1`, then `app-2`, then `app-3` as three
     separate runs. Use `practice` for the original Practice set.
3. Each run posts one `[Gemini]` comment. The `screenshots` artifact holds all
   24 PNGs and `manifest.json`, with route, state, viewport, status and commit
   for each view.

Each run makes one Gemini API call. Nothing calls OpenAI or any Jeremiah
provider.

## Tests

```
node --test .github/scripts/gemini-app.test.mjs
node --test .github/scripts/gemini-images.test.mjs
node --test .github/scripts/gemini-context.test.mjs
```
