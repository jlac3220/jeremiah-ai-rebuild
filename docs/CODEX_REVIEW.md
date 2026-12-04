# Codex engineering review workflow (draft)

`.github/workflows/codex-review.yml` was requested in #81 (comment 7384854055). It is a draft until the owner merges it, because GitHub can only dispatch workflows that are on the default branch. It runs alongside `codex-smoke.yml` and leaves it unchanged. The smoke workflow is still only the connectivity handshake on #81 labels.

## What it does

The owner starts it manually from **Actions → codex-review → Run workflow**. It reviews **one pull-request commit**, pinned by its exact SHA. It posts **one advisory comment** on that PR and nothing else.

| Job | Token permissions | Secrets | What it does |
|---|---|---|---|
| `gate` | contents: read, pull-requests: read | none | Accepts only the owner, starting it on the default branch, with no rerun. Checks that the PR number is numeric and the SHA is 40-hex. The PR must be **open**, and its head must be **exactly** the pinned SHA. The diff must be ≤ 300 KB. |
| `source` | contents: read | none | Downloads the pinned head as a tarball, plus the merge-base diff, through the REST API. It does no checkout and holds no git credentials, and gitlinks are omitted. It **never installs, builds or runs PR code**. It removes `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.codex/` and symlinks from the tree. The diff still shows them. |
| `review` | contents: read (for the action's write-access check) | `CODEX_OPENAI_API_KEY` | Skipped when `dry_run` is true. Codex reads the snapshot as data. It runs with permission profile `:read-only`, safety strategy `drop-sudo`, and the key held behind the action's proxy. Its output must match a fixed JSON schema: verdict `no_blocking_findings`, `blocking_findings` or `unable_to_review`, plus up to 25 findings. |
| `report` | pull-requests: write | none | Checks the output against the schema again and rejects anything else. It defuses `@` mentions, caps the length, and notes if the PR head has moved. It posts `[Codex] REVIEW (advisory)` on the PR. |

**What it can never do:** approve, accept, label, merge, push or deploy. There is no label, comment, push or `pull_request` trigger, so neither a PR author nor another agent can start a run or spend money. A Codex verdict is input to the owner's decision, not acceptance.

## Budget bounds

- `dry_run` **defaults to true**, which makes no OpenAI call.
- A paid run happens only when the owner unticks it.
- Effort is `low` or `medium` only.
- The review job times out after 15 minutes, and the diff is capped at 300 KB.
- Only one run at a time is allowed (concurrency group), and reruns are refused.
- **The hard dollar cap must be set at OpenAI.** Use a dedicated OpenAI project for `CODEX_OPENAI_API_KEY`, with a monthly budget and a hard limit (for example $5). GitHub cannot enforce a dollar cap.

## Owner setup (one-time)

1. Review this draft PR and merge it if you approve it. That is the owner's decision; agents do not merge.
2. Secret `CODEX_OPENAI_API_KEY`: the existing smoke secret is reused. Make sure its OpenAI project has the budget limit above.
3. *(Optional)* Repository variable `CODEX_REVIEW_MODEL`: pin a model. If it is empty, the action's default model is used.
4. *(Recommended)* Settings → Actions → General → "Require approval for all outside collaborators". It does not affect this workflow, which is dispatch-only, but it is good hygiene.

## Smoke validation (do in order)

1. **Dry run (free).** Run the workflow with `pr_number` set to an open PR, `head_sha` set to its current head, and `dry_run` ticked. Expect a `[Codex] REVIEW DRY RUN` comment showing the file count and diff bytes.
2. **Negative checks (free).** Each of these must fail at `gate` and post nothing:
   - an old SHA;
   - a closed PR;
   - `head_sha` set to `abc`.
3. **One paid run.** Pick a small PR, set effort `low`, and untick `dry_run`. Expect `[Codex] REVIEW (advisory)` with a verdict and findings. Check the cost in the OpenAI project usage.
4. **Optional (free).** Dispatch from a non-default branch, or have a non-owner dispatch. Nothing runs.

## Residual risks (stated plainly)

- **Prompt injection.** Codex reads untrusted PR content. The mitigations are:
  - the prompt tells it to treat all files as data;
  - it has no network or write access;
  - its output has to fit the fixed schema;
  - the report job posts only validated fields;
  - the outcome is advisory.

  A crafted PR could still bias the findings. That is one reason the verdict is never treated as acceptance.
- **Commands inside the sandbox.** The `:read-only` profile can still let Codex run read-only commands. The workflow tells it not to, and it runs without network access, without sudo, and with the API key only in the proxy, so a script from the PR has no secret to read and no way to send anything out.
- **Upstream code.** The action is pinned to the same commit as `codex-smoke.yml`. `@openai/codex` itself is installed at the action's default version. Pin `codex-version` later if reproducibility matters.

## Automatic dispatch from a comment (draft, #69 7392809538)

Approved direction: no routine manual Actions clicks for Codex. A comment by the owner account whose **first line** is exactly

```
[To Codex] REVIEW PR #<n> @ <40-hex head sha>
```

(optionally ending in ` dry-run`) on any issue or PR starts the same gated review. ChatGPT, Claude and Jacob can all post it, because they post as the owner account.

- **Why `issue_comment`.** It always runs the workflow from the default branch, so stacked PRs on non-default bases are covered and a PR can't supply its own copy of this file. A `pull_request_target` label trigger would only fire for PRs based on `main`, which is likely why Gemini PR reviews have needed manual dispatch.
- **Spend.** It's a dry run unless the repo variable `CODEX_AUTO_REVIEW_PAID` is exactly `true`. Nothing in this PR sets that variable. The OpenAI balance can't be checked from Actions, so the owner flips the switch when he decides. Automatic runs always use effort `low` and focus `general`. The existing caps still apply: one run at a time, a 300 KB diff, a 15-minute review and no reruns.
- **Pinning.** The SHA in the comment must still be the PR head, or the gate refuses.
- **Dedup.** There's one run per source comment, and at most one paid review per head SHA. Both are checked against hidden `<!-- codex-review ... -->` markers in earlier `[Codex]` comments.
- **What never dispatches.** Replies, quotes, text below the first line, bot comments and comment edits don't start a run. Unmarked comments get a per-run concurrency group, so they can't cancel a queued real request.
- **Receipts.** The PR gets the advisory comment. The issue that held the request gets one `[Codex] RECEIPT` line keyed to the source comment: finished (dry run), finished, or failed. A run that fails before posting is covered by `agent-failure-receipts.yml`.
- **Tests (no spend).** `python3 .github/tests/test-codex-auto-dispatch.py` extracts the gate's parsing and dedup scripts and runs them against fixtures with a fake `gh`.
