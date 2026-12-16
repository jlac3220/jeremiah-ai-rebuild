// Deterministic target selection and reply validation for gemini-review.yml.
// No dependencies. Offline tests: node --test .github/scripts/gemini-context.test.mjs
//
//   node gemini-context.mjs gather    -> writes context.txt, prints target id
//   node gemini-context.mjs validate  -> writes body.md, or exits 1 on mismatch
//
// Untrusted inputs (dispatch inputs, issue/comment text, model output) are
// only ever read from env/API and validated here; never interpolated into shell.

import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MARKER = /^\s*\[To Gemini\]/im; // explicit assignment marker, start of a line
export const MAX_PAGES = 30;                  // 3000 comments, bounded
export const TARGET_MAX = 20000;              // assignment is never cut below this
export const TOTAL_MAX = 60000;
export const BACKGROUND_COMMENTS = 12;

const DIGITS = /^[1-9][0-9]{0,19}$/;

export function requireId(value, name) {
  const s = String(value ?? '').trim();
  if (!DIGITS.test(s)) throw new Error(`${name} must be a positive integer, got ${JSON.stringify(s)}`);
  return s;
}

export async function ghGet(fetchImpl, token, path) {
  const res = await fetchImpl(`https://api.github.com/${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!res.ok) throw new Error(`GitHub GET ${path} -> HTTP ${res.status}`);
  return res.json();
}

// Every comment, oldest first. Stops at the first short page; hard cap MAX_PAGES.
export async function fetchAllComments(get, repo, num) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await get(`repos/${repo}/issues/${num}/comments?per_page=100&page=${page}`);
    if (!Array.isArray(batch)) throw new Error('comments response is not an array');
    all.push(...batch);
    if (batch.length < 100) return all;
  }
  throw new Error(`more than ${MAX_PAGES * 100} comments; refusing to guess the target`);
}

const isAiReply = (body) => /^\s*\[(Claude|Gemini)\]/.test(body ?? '');

// Newest owner comment carrying the explicit marker. AI replies are excluded
// even when posted from the owner's account, so a quoted marker can't retarget.
export function selectAssignment(comments, owner) {
  for (let i = comments.length - 1; i >= 0; i--) {
    const c = comments[i];
    if (c?.user?.login === owner && !isAiReply(c.body) && MARKER.test(c.body ?? '')) return c;
  }
  return null;
}

// Exact comment by ID; must belong to this issue/PR and be authored by the owner.
export async function fetchExplicit(get, repo, num, id, owner) {
  const c = await get(`repos/${repo}/issues/comments/${id}`);
  const wantSuffix = `/repos/${repo}/issues/${num}`;
  if (!String(c?.issue_url ?? '').endsWith(wantSuffix)) {
    throw new Error(`comment ${id} does not belong to #${num}`);
  }
  if (c?.user?.login !== owner) throw new Error(`comment ${id} is not authored by the owner`);
  return c;
}

const neutralize = (s) => String(s ?? '').replace(/<(\/?)untrusted_data/gi, '<$1untrusted-data-escaped');

const wrap = (source, text) =>
  `<untrusted_data source="${source}">\n${neutralize(text)}\n</untrusted_data>\n`;

const clip = (s, n) => (s.length <= n ? s : `${s.slice(0, n)}\n[... truncated ...]`);

export function buildContext({ num, issue, comments, target }) {
  const head =
    `## ASSIGNMENT (answer this one): comment ${target.id} on #${num}\n` +
    wrap(`comment ${target.id} by ${target.user.login} at ${target.created_at}`, clip(String(target.body ?? ''), TARGET_MAX));

  let background = `\n## Background (older context, may be truncated; do not answer these)\n`;
  background += wrap(`issue #${num} title and body`, `Title: ${issue?.title ?? ''}\n\n${issue?.body ?? ''}`);
  const others = comments.filter((c) => String(c.id) !== String(target.id)).slice(-BACKGROUND_COMMENTS);
  for (const c of others) background += wrap(`comment ${c.id} by ${c?.user?.login} at ${c.created_at}`, c.body);

  const room = Math.max(0, TOTAL_MAX - head.length);
  return head + clip(background, room);
}

// Model reply must open with the exact required prefix for the target.
export function validateReply(reply, targetId) {
  const id = requireId(targetId, 'target id');
  const text = String(reply ?? '').trim();
  const m = /^\[Gemini\] \(re: comment ([0-9]+)\)/.exec(text);
  if (!m) return { ok: false, reason: 'reply does not start with "[Gemini] (re: comment <id>)"' };
  if (m[1] !== id) return { ok: false, reason: `reply cites comment ${m[1]}, expected ${id}` };
  return { ok: true, body: text.slice(0, 60000) };
}

// Optional provenance footer for screenshot reviews: "<sha> view,view(gate),...".
// Strictly shaped, so nothing free-form from the review job reaches the post.
// App batches (names start "app-") may also carry "(unavailable)" markers.
const VIEWS_RE = /^([0-9a-f]{40}) ([a-z-]{1,40}(?:\((?:gate|unavailable)\))?(?:,[a-z-]{1,40}(?:\((?:gate|unavailable)\))?){0,9})$/;
export function screenshotFooter(views) {
  const v = String(views ?? '').trim();
  if (!v) return '';
  const m = VIEWS_RE.exec(v);
  if (!m) throw new Error('malformed screenshot views line');
  const names = m[2].split(',');
  const app = names.every((x) => x.startsWith('app-'));
  if (!app && names.some((x) => x.startsWith('app-') || x.endsWith('(unavailable)'))) throw new Error('malformed screenshot views line');
  const list = names.map((x) => `\`${x}\``).join(', ');
  const scope = app ? 'app routes' : '\`#practice\`';
  return `\n_Screenshots reviewed: commit \`${m[1].slice(0, 12)}\`, ${scope}, local build with synthetic data: ${list}._\n`;
}

export async function gather(env, fetchImpl = fetch) {
  const repo = env.REPO;
  const owner = env.OWNER;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !owner) throw new Error('REPO/OWNER missing');
  const num = requireId(env.NUM, 'issue number');
  const commentId = env.COMMENT_ID ? requireId(env.COMMENT_ID, 'assignment comment id') : null;
  const get = (p) => ghGet(fetchImpl, env.GH_TOKEN, p);

  const issue = await get(`repos/${repo}/issues/${num}`);
  const comments = await fetchAllComments(get, repo, num);
  const target = commentId
    ? await fetchExplicit(get, repo, num, commentId, owner)
    : selectAssignment(comments, owner);
  if (!target) throw new Error(`no owner comment on #${num} starts a line with "[To Gemini]"`);
  return { targetId: String(target.id), context: buildContext({ num, issue, comments, target }) };
}

async function main() {
  const mode = process.argv[2];
  if (mode === 'gather') {
    const { targetId, context } = await gather(process.env);
    writeFileSync('context.txt', context);
    process.stdout.write(targetId);
  } else if (mode === 'validate') {
    const r = validateReply(process.env.SUMMARY, process.env.TARGET_ID);
    if (!r.ok) {
      console.error(`Rejected, nothing posted: ${r.reason}`);
      process.exit(1);
    }
    const shots = screenshotFooter(process.env.VIEWS);
    writeFileSync('body.md', `${r.body}\n\n---\n_Generated by Gemini via gemini-review workflow_\n${shots}`);
  } else {
    console.error('usage: gemini-context.mjs gather|validate');
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
