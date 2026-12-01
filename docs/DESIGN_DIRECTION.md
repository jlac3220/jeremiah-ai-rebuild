# Jeremiah AI: App-wide Design Direction

**Status:** Owner-endorsed direction, recorded Dec 1, 2026. The owner commented on an iPhone screenshot of Practice with Jeremiah in the *Read before you try* state (1 Timothy 2:5): "I love this look … app should have similar vibes." This was relayed by ChatGPT in #69 comment 7324674627.

**Scope of this document:** It records the direction and proposes a plan. It does **not** authorize a redesign, merge or deployment. Every implementation phase below needs its own owner approval. Gemini should give an independent critique before the owner accepts it.

**Reference build:** `e4180cd` (`app/src/features/practice/PracticeWithJeremiah.css` together with `app/src/theme/jeremiahAppBrand.css`).

---

## 1. The reference look, taken from the code

These are the values the practice screen actually ships. Nothing here is new.

| Role | Implemented value | Source |
|---|---|---|
| Brand header / hero | `--brand-gradient: linear-gradient(125deg,#002366,#003da5 72%,#2155b5)`, bottom radius 26px | `jeremiahAppBrand.css`, `.pwj-head` |
| Flame accent | `--brand-flame-gradient: linear-gradient(100deg,#ffb400,#ff6a00 55%,#e02121)`; solid warm `#ff6a00`; gold label `#ffca70` | brand, `.pwj-pill`, `.pwj-today` |
| Page surface | `--brand-page-gradient: #f8fafc → #f1f5f9 → #e9eef4` | brand |
| Card | `#fff`, 1px `#dfe7f2` border, shadow `0 12px 34px #142b500f` | `.pwj-card`, `.pwj-stage` |
| Soft tint | `#edf3ff` (study panel, segmented control, dock main button) | `--pwj-accent-soft` |
| Ink / muted | `#142b50` / `#5b6b84` | `--pwj-ink`, `--pwj-muted` |
| Primary action | `#003da5`, white text, min-height 52px, radius 14px, weight 780 | `.pwj-primary` |
| Hero primary | flame gradient on the blue hero | `.pwj-today .pwj-primary` |
| Radii | 26 (stage/header), 22–24 (cards/hero), 20 (panels/dock), 14 (buttons/inputs), 12 (grid cells), 999 (pills) | various |
| Headings | Inter, weight 820–870, letter-spacing −.03 to −.045em, `clamp()` sizes | `.pwj-head h1`, `.pwj-ref` |
| Eyebrow | 0.72rem, weight 850, uppercase, letter-spacing .1em, accent colour | `.pwj-eyebrow` |
| Scripture | `Georgia, "Iowan Old Style", "Times New Roman", serif`, 1.14–1.22rem, line-height 1.6–1.75, navy ink | `--pwj-scripture` |
| Focus | 3px `#ff6a00` outline, 2px offset | `.pwj :focus-visible` |
| Column | max-width 640px, 16px side padding | `.pwj-body` |
| Dark mode | bg `#0b1628`, card `#13223a`, ink `#eef3fb`, accent `#8fb3ff`, soft `#1b2f52`, line `#263a5c` | `@media (prefers-color-scheme:dark)` |
| Motion | presence rings, all disabled under `prefers-reduced-motion` | `.pwj-ring` |

**What gives it its character:** one strong blue hero, then calm pale surfaces. Each screen has a single focal card with plenty of space around it. Scripture is set in a serif, separate from the sans-serif interface. The flame is used sparingly, for current, active or focus states only.

## 2. Guardrails (from the owner direction)

- **Extract, don't invent.** Shared tokens must come from the values in §1.
- **Keep what each screen needs for teaching.** That includes lesson scenes, narration and assessment states, contextual imagery, manuscript and poster art, and the lesson toolbar. These keep their own layouts and contrast. Not every screen should copy the practice screen, and empty space should not be added for its own sake.
- **Keep dark mode, mobile safe areas and accessibility.** Contrast must meet WCAG AA. Touch targets stay ≥44px. Reduced motion must be respected. Focus must stay visible.
- **Don't touch the practice engine.** Token work must not change practice logic, voice, mic or recall behaviour. Practice CSS moves onto shared tokens last, and only as a no-visual-change refactor.
- **Doctrine is unchanged.** This is about presentation only. Scripture text stays KJV, rendered exactly as it is now.

## 3. Current gaps found in the code (`e4180cd`)

1. **Two conflicting palettes.** `theme/jeremiahVisualSystem.css` sets `:root --j-blue/--color-accent: #4f5fe5` (indigo). `theme/jeremiahAppBrand.css` overrides it to `#003da5` only inside `.brand-surface`. That class is applied by `AppShell` only when the bottom nav shows, and by Practice. Screens outside it therefore render indigo, not brand blue.
2. **Almost no token adoption.** Practice is the only feature stylesheet that references the shared tokens. The two theme files restyle some navigation screens (`.ld-*`, `.jh-*`, `.app-nav`) by overriding their selectors from outside, not through tokens. The codebase holds about 1,900 distinct hard-coded hex values. The largest are `OG1LessonPlayer.css` (~635 hex literals), `ClassroomPage.css` (~594), `ShemaExperience.css` (~365), `TeacherLedLesson.css` (~238) and `LearningDashboard.css` (~204).
3. **Dark mode exists only in Practice.** No other feature stylesheet has a `prefers-color-scheme` rule. To keep dark mode app-wide, each screen will need dark tokens rather than one-off overrides.
4. **Safe areas are handled only in the shell** (`index.css`, bottom nav). Screens that are full-bleed or have no nav need checking on a notched iPhone.
5. **The Scripture serif is defined only locally** (`--pwj-scripture`). Other screens choose their own Scripture fonts.

## 4. Proposed phased plan

Each phase is a separate candidate SHA with its own owner approval and its own preview. Each is independently reversible.

| Phase | Work | Visual change | Risk |
|---|---|---|---|
| **0. Audit** (no code) | Screenshot every route at 390×844, light and dark, against the practice reference. Rate each one *aligned / adjust / keep distinct (instructional)*. Gemini critiques the audit. | None | None |
| **1. Shared tokens** | New `theme/jeremiahTokens.css` defining §1 as `--j-*` tokens with dark-mode values. Resolve the `#4f5fe5` vs `#003da5` conflict (owner decides which, Rec: `#003da5`, the brand blue). No screen consumes them yet. | None, or only the blue fix | Low |
| **2. Shared components** | Small class set: `j-hero`, `j-card`, `j-btn-primary/quiet/link`, `j-eyebrow`, `j-scripture`, `j-pill`, `j-notice`. Practice's `.pwj-*` aliases these with **pixel-identical output**, verified by screenshot diff. | None | Low |
| **3. Navigation screens** | Home/dashboard, Progress, Profile, Bible Support, Ask Jeremiah, Classroom entrance and pilot landing adopt the tokens and components. These are the screens the owner sees most. | Yes | Medium |
| **4. Lesson chrome only** | Lesson toolbar, overview, survey and exit-exam framing. Lesson scenes, narration and assessment states are explicitly excluded. | Small | Medium |
| **5. Dark mode and safe-area pass** | Extend dark tokens to the Phase 3–4 screens and run a notch/safe-area check on device. | Yes (dark only) | Low |

**Acceptance for each phase:** existing tests and build pass; screenshots before and after for light, dark and 390px width; the axe/contrast check shows no new failures; practice screenshots are unchanged; owner and Gemini review on preview before anything goes further.

## 5. Questions for Gemini's critique

1. Should the blue hero appear on every navigation screen, or only on the home and practice entry screens, with other screens using a lighter header?
2. Where is the practice look wrong for teaching? For example, would long lesson reading do better with a warmer or paper surface than cool grey?
3. Is the flame accent overused or underused as a "current/active" signal?
4. Is the Scripture serif readable at length on small iPhones in dark mode?
