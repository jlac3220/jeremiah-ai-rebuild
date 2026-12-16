// Screenshot capture for gemini-review.yml (screenshot mode).
// Trusted script: fetched at the workflow commit and blob-verified, like
// gemini-context.mjs. It runs in a job with NO secrets and NO token
// permissions, against an app build of an owner-specified SHA.
//
//   node gemini-capture.mjs <distDir> <outDir> <sha> [batch]
//
// batch: 'practice' (default, unchanged #practice views) or app-1..app-3.
// Any app-* batch captures the whole fixed app inventory (APP_VIEWS, so the
// manifest always covers every route); only that batch's images are later
// sent to Gemini by gemini-images.mjs.
//
// - Serves the built app from <distDir> with a tiny local static server
//   (no `vite preview`, so no more ref code runs than the build itself).
// - Blocks every request that is not to that local server, so nothing
//   (OpenAI, Vercel, fonts, analytics) is ever contacted.
// - Uses a fresh, empty browser profile per view: synthetic state only,
//   no learner data, no cookies, no credentials.
// - Writes a fixed, bounded set of PNGs plus manifest.json.
// Offline tests: node --test .github/scripts/gemini-capture.test.mjs

import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ROUTE = '/#practice';
export const MAX_HEIGHT = 3000;          // css px; full-page captures are clipped here
export const MAX_BYTES = 4 * 1024 * 1024; // per PNG; larger files are dropped, not sent

// The only views that can ever be produced. gemini-images.mjs re-checks
// manifest names against this list, so a manifest can't smuggle in files.
export const VIEWS = [
  { name: 'consent-mobile-light', state: 'consent', width: 390, height: 844, scale: 2, scheme: 'light', mobile: true },
  { name: 'landing-mobile-light', state: 'landing', width: 390, height: 844, scale: 2, scheme: 'light', mobile: true },
  { name: 'landing-mobile-dark', state: 'landing', width: 390, height: 844, scale: 2, scheme: 'dark', mobile: true },
  { name: 'landing-tablet-light', state: 'landing', width: 820, height: 1180, scale: 1, scheme: 'light', mobile: true },
  { name: 'landing-desktop-light', state: 'landing', width: 1280, height: 800, scale: 1, scheme: 'light', mobile: false },
];

export const SHA_RE = /^[0-9a-f]{40}$/;

// ---- Whole-app inventory (owner request, #81 comment 7388171486) ----
// Hash routes shipped by AppShell (app/src/app/routes.js) at the integrated
// head 04712d5, plus #practice. There is no standalone Standards Library
// route; the nearest shipped surface is the "Scripture by topic" standards
// section on the Practice home, captured as its own labelled state. A route
// that a commit does not ship renders as Home (AppShell fallback) and is
// recorded as unavailable, never substituted.
export const APP_ROUTES = [
  { key: 'home', hash: 'home', title: 'Home', batch: 'app-1' },
  { key: 'classroom', hash: 'classroom', title: 'Classroom entrance', batch: 'app-1' },
  { key: 'study', hash: 'study', title: 'Classroom study room', batch: 'app-1' },
  { key: 'lesson', hash: 'lesson', title: 'Classroom lesson (default lesson, fresh storage)', batch: 'app-1' },
  { key: 'progress', hash: 'progress', title: 'Progress', batch: 'app-2' },
  { key: 'profile', hash: 'profile', title: 'Profile', batch: 'app-2' },
  { key: 'bible', hash: 'bibleSupport', title: 'Bible Support', batch: 'app-2' },
  { key: 'ask', hash: 'askJeremiah', title: 'Ask Jeremiah (no request sent)', batch: 'app-2' },
  { key: 'pilot', hash: 'pilot', title: 'Pilot entry (in-app #pilot)', batch: 'app-3' },
  { key: 'survey', hash: 'pilot-feedback', title: 'Pilot survey (in-app #pilot-feedback, empty)', batch: 'app-3' },
  { key: 'practice', hash: 'practice', title: 'Practice home (after synthetic adult consent)', batch: 'app-3', consent: true },
  { key: 'standards', hash: 'practice', title: 'Standards topics section of Practice home (no standalone Standards Library route)', batch: 'app-3', consent: true, section: true },
];
export const APP_VIEWPORTS = [
  { id: 'mobile', width: 390, height: 844, scale: 2, mobile: true },
  { id: 'desktop', width: 1280, height: 800, scale: 1, mobile: false },
];
export const APP_VIEWS = APP_ROUTES.flatMap((r) => APP_VIEWPORTS.map((vp) => ({
  name: `app-${r.key}-${vp.id}`, route: r.key, hash: r.hash, title: r.title, batch: r.batch,
  consent: r.consent === true, section: r.section === true, state: r.section ? 'standards-section' : (r.consent ? 'landing' : 'default'),
  width: vp.width, height: vp.height, scale: vp.scale, scheme: 'light', mobile: vp.mobile, viewport_id: vp.id,
})));
export const BATCHES = ['practice', 'app-1', 'app-2', 'app-3'];
export const BATCH_RE = /^(practice|app-[1-3])$/;
export const viewsForBatch = (batch) => (batch === 'practice' ? VIEWS : APP_VIEWS.filter((v) => v.batch === batch));
export const MAX_BATCH_IMAGES = 8;
const MIN_TEXT = 10;

// Decide whether a captured app view really shows its route. Pure, so it is
// unit-tested offline. homeText is Home's visible text at the same viewport.
export function classify({ view, text, homeText, consentPassed = true, sectionFound = true }) {
  const t = String(text ?? '').trim();
  if (t.length < MIN_TEXT) return 'blank';
  if (view.route !== 'home' && homeText && t === String(homeText).trim()) return 'unavailable';
  if (view.consent && !consentPassed) return 'gate';
  if (view.section && !sectionFound) return 'section-missing';
  return 'ok';
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.txt': 'text/plain',
};

// Map a request path to a file inside root, or null. Never escapes root.
export function resolveStatic(root, urlPath) {
  let p;
  try { p = decodeURIComponent(String(urlPath).split('?')[0].split('#')[0]); } catch { return null; }
  if (p.includes('\0')) return null;
  if (p === '/' || p === '') p = '/index.html';
  const base = resolve(root);
  const full = resolve(base, `.${p}`);
  if (full !== base && !full.startsWith(base + sep)) return null;
  return full;
}

export function startServer(root, { apiOffline = false } = {}) {
  const server = createServer((req, res) => {
    // App mode: same-origin API calls get an explicit 503 offline error
    // (practice mode keeps its existing 404 for any missing path).
    if (apiOffline && /^\/api(\/|$|\?)/.test(String(req.url))) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end('{"error":"offline screenshot capture"}');
      return;
    }
    let file = resolveStatic(root, req.url);
    try {
      if (!file || !statSync(file).isFile()) file = join(resolve(root), 'index.html'); // SPA fallback
      const body = readFileSync(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404); res.end();
    }
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

export const isLocal = (url, origin) => {
  try { return new URL(url).origin === origin || url.startsWith('data:') || url.startsWith('blob:'); }
  catch { return false; }
};

// Best-effort, synthetic consent: pick "adult learner", tick the boxes inside
// the consent region, press Continue. Returns true once the gate is gone.
// If the app changes, the landing view is simply recorded as not reached.
async function passConsent(page) {
  for (let round = 0; round < 3; round++) {
    const gate = page.locator('[aria-labelledby="pwj-consent-title"], :has(> #pwj-consent-title)').first();
    if (!(await gate.count()) || !(await gate.isVisible().catch(() => false))) return true;
    const adult = gate.locator('input[type="radio"][value="adult"]');
    if (await adult.count()) await adult.first().check();
    const boxes = gate.locator('input[type="checkbox"]');
    for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).check();
    const go = gate.getByRole('button', { name: /continue/i });
    if (!(await go.count()) || !(await go.first().isEnabled())) return false;
    await go.first().click();
    await page.waitForTimeout(400);
  }
  return !(await page.locator('#pwj-consent-title').isVisible().catch(() => false));
}

export async function capture({ distDir, outDir, sha, chromium }) {
  if (!SHA_RE.test(sha)) throw new Error('sha must be 40 lowercase hex characters');
  mkdirSync(outDir, { recursive: true });
  const server = await startServer(distDir);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const shots = [];
  const blocked = new Set();
  try {
    for (const v of VIEWS) {
      const ctx = await browser.newContext({
        viewport: { width: v.width, height: v.height }, deviceScaleFactor: v.scale,
        isMobile: v.mobile, hasTouch: v.mobile, colorScheme: v.scheme,
        serviceWorkers: 'block', permissions: [],
      });
      await ctx.route('**/*', (route) => {
        const u = route.request().url();
        if (isLocal(u, origin)) return route.continue();
        try { blocked.add(new URL(u).host); } catch { /* ignore */ }
        return route.abort();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
      await page.goto(origin + ROUTE, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(600);
      let reached = true;
      if (v.state === 'landing') reached = await passConsent(page);
      await page.waitForTimeout(400);
      const full = await page.evaluate(() => document.documentElement.scrollHeight);
      const height = Math.min(Math.max(full, v.height), MAX_HEIGHT);
      const file = `${v.name}.png`;
      await page.screenshot({ path: join(outDir, file), clip: { x: 0, y: 0, width: v.width, height }, fullPage: true });
      const bytes = statSync(join(outDir, file)).size;
      shots.push({
        name: v.name, file, state: v.state, reached, scheme: v.scheme,
        viewport: `${v.width}x${v.height}`, scale: v.scale, captured_height: height,
        clipped: full > MAX_HEIGHT, bytes, page_errors: errors.slice(0, 5),
      });
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  const manifest = { sha, route: ROUTE, captured_at: new Date().toISOString(), shots, blocked_hosts: [...blocked].sort() };
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

const visibleText = (page) => page.evaluate(() => (document.body?.innerText ?? '').replace(/\s+/g, ' ').trim());

// Whole-app capture: every APP_VIEWS entry, each in a fresh empty context,
// external requests blocked, same-origin /api answered 503.
export async function captureApp({ distDir, outDir, sha, batch, chromium }) {
  if (!SHA_RE.test(sha)) throw new Error('sha must be 40 lowercase hex characters');
  if (!BATCH_RE.test(batch ?? '') || batch === 'practice') throw new Error('app batch must be app-1..app-3');
  mkdirSync(outDir, { recursive: true });
  const server = await startServer(distDir, { apiOffline: true });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const shots = [];
  const blocked = new Set();
  const homeText = {};
  try {
    for (const v of APP_VIEWS) {
      const ctx = await browser.newContext({
        viewport: { width: v.width, height: v.height }, deviceScaleFactor: v.scale,
        isMobile: v.mobile, hasTouch: v.mobile, colorScheme: v.scheme,
        serviceWorkers: 'block', permissions: [],
      });
      await ctx.route('**/*', (route) => {
        const u = route.request().url();
        if (isLocal(u, origin)) return route.continue();
        try { blocked.add(new URL(u).host); } catch { /* ignore */ }
        return route.abort();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
      await page.goto(`${origin}/#${v.hash}`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(800);
      let consentPassed = true;
      if (v.consent) consentPassed = await passConsent(page);
      await page.waitForTimeout(400);
      const text = await visibleText(page);
      if (v.route === 'home') homeText[v.viewport_id] = text;
      let section = null;
      if (v.section) {
        const head = page.locator('#pwj-topics-title');
        if (await head.count()) section = head.first().locator('xpath=ancestor::section[1]');
      }
      const status = classify({ view: v, text, homeText: homeText[v.viewport_id], consentPassed, sectionFound: !!section });
      const file = `${v.name}.png`;
      let height;
      let clipped = false;
      if (section && status === 'ok') {
        await section.scrollIntoViewIfNeeded();
        const box = await section.boundingBox();
        height = Math.min(Math.ceil(box?.height ?? v.height), MAX_HEIGHT);
        clipped = (box?.height ?? 0) > MAX_HEIGHT;
        await section.screenshot({ path: join(outDir, file) });
      } else {
        const full = await page.evaluate(() => document.documentElement.scrollHeight);
        height = Math.min(Math.max(full, v.height), MAX_HEIGHT);
        clipped = full > MAX_HEIGHT;
        await page.screenshot({ path: join(outDir, file), clip: { x: 0, y: 0, width: v.width, height }, fullPage: true });
      }
      const bytes = statSync(join(outDir, file)).size;
      shots.push({
        name: v.name, file, route: `#${v.hash}`, title: v.title, state: v.state, status,
        reached: status === 'ok', batch: v.batch, scheme: v.scheme,
        viewport: `${v.width}x${v.height}`, scale: v.scale, captured_height: height,
        clipped, bytes, page_errors: errors.slice(0, 5),
      });
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  const manifest = {
    sha, mode: 'app', batch, captured_at: new Date().toISOString(),
    synthetic: 'fresh empty browser profile per view; no credentials; external requests blocked; same-origin /api answered 503',
    not_captured: [
      'Standards Library: no standalone route in this app; see app-standards-* (Practice home section)',
      'Standalone pilot host build (OG1EvaluationApp, VITE_OG1_EVALUATION): separate build mode, not part of this capture',
    ],
    shots, blocked_hosts: [...blocked].sort(),
  };
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

async function main() {
  const [distDir, outDir, sha, batchArg] = process.argv.slice(2);
  const batch = batchArg || 'practice';
  if (!distDir || !outDir || !sha || !BATCH_RE.test(batch)) {
    console.error('usage: gemini-capture.mjs <distDir> <outDir> <sha> [practice|app-1|app-2|app-3]');
    process.exit(2);
  }
  const { chromium } = await import('playwright');
  if (batch !== 'practice') {
    const m = await captureApp({ distDir, outDir, sha, batch, chromium });
    for (const s of m.shots) console.log(`${s.name} [${s.batch}] ${s.route}: ${s.status} ${s.bytes} bytes, errors=${s.page_errors.length}`);
    if (m.blocked_hosts.length) console.log(`blocked external hosts: ${m.blocked_hosts.join(', ')}`);
    return;
  }
  const m = await capture({ distDir, outDir, sha, chromium });
  for (const s of m.shots) console.log(`${s.name}: ${s.reached ? 'ok' : 'NOT REACHED'} ${s.bytes} bytes, errors=${s.page_errors.length}`);
  if (m.blocked_hosts.length) console.log(`blocked external hosts: ${m.blocked_hosts.join(', ')}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
