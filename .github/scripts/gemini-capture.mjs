// Screenshot capture for gemini-review.yml (screenshot mode).
// Trusted script: fetched at the workflow commit and blob-verified, like
// gemini-context.mjs. It runs in a job with NO secrets and NO token
// permissions, against an app build of an owner-specified SHA.
//
//   node gemini-capture.mjs <distDir> <outDir> <sha>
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

export function startServer(root) {
  const server = createServer((req, res) => {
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

async function main() {
  const [distDir, outDir, sha] = process.argv.slice(2);
  if (!distDir || !outDir || !sha) {
    console.error('usage: gemini-capture.mjs <distDir> <outDir> <sha>');
    process.exit(2);
  }
  const { chromium } = await import('playwright');
  const m = await capture({ distDir, outDir, sha, chromium });
  for (const s of m.shots) console.log(`${s.name}: ${s.reached ? 'ok' : 'NOT REACHED'} ${s.bytes} bytes, errors=${s.page_errors.length}`);
  if (m.blocked_hosts.length) console.log(`blocked external hosts: ${m.blocked_hosts.join(', ')}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
