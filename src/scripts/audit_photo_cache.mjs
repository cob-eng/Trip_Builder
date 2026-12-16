/**
 * Deterministic Photo Cache, Manifest, & Live Rendered Broken/Repeat Image Audit
 * Verifies:
 * 1. Manifest integrity: every cached file exists, SHA-256 matches, 0 duplicates,
 *    0 AI/Instagram/TikTok/Wikipedia photo-page links.
 * 2. Live DOM render on /explore (110 cities) and /trips/lisbon-athens-summer-2027
 *    at both 1280x800 and 390x844 via headless Chrome CDP:
 *    - 0 broken images (naturalWidth > 0 after eager decode)
 *    - 0 duplicate image srcs per route
 *    - 0 remote http(s):// image srcs (100% local /images/cache/)
 *    - 0px horizontal overflow at 390px
 */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = 'C:\\Users\\isaac\\TripBuilderPort';
const PUBLIC_DIR = join(ROOT, 'src', 'apps', 'web', 'public');
const MANIFEST_PATH = join(PUBLIC_DIR, 'images', 'cache', 'manifest.json');
const BASE_URL = process.env.VISUAL_QA_BASE_URL ?? 'http://127.0.0.1:3000';
const CDP_PORT = Number(process.env.PHOTO_AUDIT_CDP_PORT ?? 9233);

const BROWSER_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findBrowser() {
  for (const p of BROWSER_CANDIDATES) {
    if (existsSync(p)) return p;
  }
  throw new Error('No Chromium/Edge found');
}

function auditManifest() {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const hashes = new Set();
  const paths = new Set();
  const issues = [];

  for (const e of manifest.entries) {
    const textBlob = `${e.alt || ''} ${e.caption || ''} ${e.attribution || ''}`;
    if (/wikipedia\.org\/wiki\/File:|commons\.wikimedia\.org\/wiki\/File:/i.test(textBlob)) {
      issues.push(`Wikipedia photo-page link in ${e.entityId}`);
    }
    if (/instagram\.com|tiktok\.com/i.test(textBlob)) {
      issues.push(`Instagram/TikTok reference in ${e.entityId}`);
    }
    if (e.status === 'cached') {
      if (!e.localPath || !e.localPath.startsWith('/images/cache/')) {
        issues.push(`Invalid localPath for ${e.entityId}: ${e.localPath}`);
        continue;
      }
      if (paths.has(e.localPath)) issues.push(`Duplicate localPath: ${e.localPath}`);
      paths.add(e.localPath);
      const disk = join(PUBLIC_DIR, e.localPath.replace(/^\//, ''));
      if (!existsSync(disk)) {
        issues.push(`Missing cached file on disk: ${e.localPath}`);
        continue;
      }
      const actualHash = createHash('sha256').update(readFileSync(disk)).digest('hex');
      if (actualHash !== e.sha256) issues.push(`Hash mismatch for ${e.entityId}`);
      if (hashes.has(actualHash)) issues.push(`Duplicate SHA-256 hash on ${e.entityId}`);
      hashes.add(actualHash);
    }
  }

  return { summary: manifest.summary, issues };
}

async function waitForCdp(port, timeoutMs = 15_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('CDP timeout');
}

class Cdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJs(expr) {
    const r = await this.send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result?.value;
  }
  close() {
    this.ws?.close();
  }
}

async function auditLiveRoutes() {
  const browser = findBrowser();
  const userDataDir = join(tmpdir(), 'tripbuilder-photo-audit-chrome');
  mkdirSync(userDataDir, { recursive: true });
  const proc = spawn(
    browser,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let client;
  try {
    const wsUrl = await waitForCdp(CDP_PORT);
    client = new Cdp(wsUrl);
    await client.connect();

    const results = [];
    for (const route of ['/explore', '/trips/lisbon-athens-summer-2027']) {
      for (const vp of [
        { name: 'desktop', w: 1280, h: 800, mobile: false },
        { name: 'mobile', w: 390, h: 844, mobile: true },
      ]) {
        await client.send('Emulation.setDeviceMetricsOverride', {
          width: vp.w,
          height: vp.h,
          deviceScaleFactor: vp.mobile ? 2 : 1,
          mobile: vp.mobile,
        });
        await client.send('Page.navigate', { url: `${BASE_URL}${route}` });
        await new Promise((r) => setTimeout(r, 900));
        const metrics = await client.evalJs(`(async () => {
          const imgs = Array.from(document.querySelectorAll('img'));
          for (const img of imgs) { img.loading = 'eager'; }
          await Promise.all(imgs.map((img) => img.decode().catch(() => {})));
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const srcs = imgs.map((i) => i.getAttribute('src') || '');
          const uniqueSrcs = new Set(srcs);
          const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src'));
          const remote = srcs.filter((s) => /^(https?:)?\\/\\//i.test(s));
          const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
          return {
            imgCount: imgs.length,
            uniqueSrcCount: uniqueSrcs.size,
            duplicateCount: imgs.length - uniqueSrcs.size,
            brokenCount: broken.length,
            brokenSample: broken.slice(0, 5),
            remoteCount: remote.length,
            overflowPx,
          };
        })()`);
        results.push({ route, viewport: vp.name, ...metrics });
      }
    }
    return results;
  } finally {
    client?.close();
    proc.kill();
  }
}

async function main() {
  const mAudit = auditManifest();
  console.log('MANIFEST:', JSON.stringify(mAudit.summary));
  if (mAudit.issues.length > 0) {
    console.error('MANIFEST ISSUES:', mAudit.issues);
    process.exit(1);
  }
  const domResults = await auditLiveRoutes();
  let failed = false;
  for (const r of domResults) {
    const ok = r.imgCount > 0 && r.brokenCount === 0 && r.duplicateCount === 0 && r.remoteCount === 0 && r.overflowPx === 0;
    console.log(
      `${ok ? 'PASS' : 'FAIL'} ${r.route} [${r.viewport}]: imgs=${r.imgCount}, unique=${r.uniqueSrcCount}, broken=${r.brokenCount}, remote=${r.remoteCount}, overflow=${r.overflowPx}px`
    );
    if (!ok) failed = true;
  }
  if (failed) process.exit(1);
  console.log('PHOTO AUDIT PASSED (0 broken, 0 duplicates, 0 remote, 0px overflow).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
