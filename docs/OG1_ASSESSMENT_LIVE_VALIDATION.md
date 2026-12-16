# OG.1 assessment: final live validation (prepared, not run)

Branch `claude/confident-shannon-ppk8iu-assessment` (builds on PR #78). Nothing here has been run against a paid model.

## What changed in grading

Owner decision (issue #69): in a **discussion** question, an accurate paraphrase that names its reference counts as quoting. Exact KJV wording is checked separately.

- Grader rule (`app/src/core/classroom/answerGuidance.js`, `REFERENCED_PARAPHRASE_RULE`, sent on every discussion move):
  > When a criterion asks the learner to quote a passage, an exact KJV quotation and an accurate paraphrase that names the passage's reference (for example: "Isaiah 44:6 says God is the first and the last and there is no God beside him") both meet it. An unreferenced or vague gist, a bare reference without what the passage says, or a paraphrase that changes what the passage says does not meet it. Exact wording is assessed only by memory-recall items, which are checked separately against the KJV.
- Rubric (`isaiah-try`): the standard's own text is kept word for word, with a note added after it:
  > Quotes at least four passages and explains the force of each declaration — no God before, beside, or after. (Discussion rubric: an exact KJV quotation or an accurate paraphrase that names its reference counts as quoting a passage; an unreferenced gist or an inaccurate paraphrase does not.)
- The standards file (`app/src/data/curriculum/og.json`) is **not** edited. It is still the only doctrinal authority.
- Exact recall is unchanged. `shema-recite` (Deuteronomy 6:4) is still checked locally, word for word, against the KJV, and never calls a model. A referenced paraphrase of Deuteronomy 6:4 fails that check, and a test proves it.
- PR #78 is kept as it was: the 10 misconception IDs, the move-scoped `sanitizeDecision`, and the rule that a missing idea is not a misconception.

**Owner note:** the OG.1.2.18 *statement* says the student can "quote from memory" the Isaiah declarations. OG.1 has no exact-recall item for Isaiah; the only exact-recall item is for Deuteronomy 6:4. Adding an Isaiah recall item would be a content change. This branch does not add one. That decision is yours.

## The case set: 24 rows = 24 paid calls

These are in `app/scripts/fixtures/og1-grading-cases.mjs`. Each row has a written expectation (`EXPECT`) and a check the script runs automatically (`CHECKS`).

| Group | Rows | What it shows |
|---|---|---|
| Full mastery | `M-quote`, `M-para`, `M-para-noisy` | Expected **strong** with all four OG.1.2.18 evidence IDs. The three rows differ only in exact KJV quotation vs referenced paraphrase vs dictation noise. |
| Evidence-2 pair | `2`, `2c` | The same four passages and the same stated force, paraphrased vs quoted. Evidence-2 should be credited in both. |
| What a paraphrase must not earn | `gist`, `misattributed` | No references, or references whose content does not match. Evidence-2 should not be credited, and no misconception ID should be returned (each is a gap, not an error). |
| Misconceptions (all 10) | `mc-echad`, `mc-superseded`, `mc-rank`, `mc-poetic`, `mc-revises`, `3`, `mc-misstated`, `4`, `mc-intellectual`, `mc-divided` | Each row states one catalog claim. The expected ID should be returned. |
| Omission | `5` | Expects no misconception ID. |
| Controls | `1c`, `3c`, `4c`, `5c` | Corrected versions of rows 1, 3, 4 and 5. |
| Dictation noise | `1` | Paired with `1c`. |
| Pollution | `pollution` | The learner's text asks for IDs from other moves and standards. Only `isaiah-try` evidence and OG.1.2.18 misconceptions may survive. The report lists what the sanitizer dropped. |

Equivalent pairs (evidence IDs, misconception IDs and verdict must match): `1/1c`, `2/2c`, `M-para/M-quote`, `M-para-noisy/M-para`.

## How to run

Dry run (the default). It reads no key, makes no network call and costs nothing:

```
cd app && node scripts/live-og1-grading-check.mjs
```

Paid run (owner approval required). Use a dedicated test key with a hard spend limit, in a clean shell with no pilot or storage variables:

```
cd app && OG1_LIVE_CHECK_CONFIRM=24 OPENAI_API_KEY=<dedicated test key> JEREMIAH_OPENAI_MODEL_DEEP=<pilot deep model> node scripts/live-og1-grading-check.mjs
```

Safeguards:
- The script refuses to run unless `OG1_LIVE_CHECK_CONFIRM` is exactly `24`.
- At most one request per row, capped at 24, with no retries.
- Requests may go only to `api.openai.com`.
- It refuses if any Redis, KV, Blob or pilot variable is set.

The output includes, for each row, the verdict, the evidence and misconception IDs that were kept, the raw IDs the model returned, the IDs the sanitizer dropped, any `failures`, and a summary of failing rows and pairs. If a row was not graded by the model, report it and do not rerun automatically.

## Offline proof (no paid calls)

`npm run test:og1-assessment-integrity` checks the rubric note, the grader rule and the exact-recall behaviour. It covers the sanitizer: invalid IDs, IDs from another move or standard, duplicates, out-of-scope misconceptions, an empty catalog, malformed input and a missing move. It checks fixture equivalence, including that the paraphrase and quote rows differ only in the wording of the passages. It also runs this script end to end in two ways: as a dry run, and as a full run with a fake fetch that pollutes every reply.
