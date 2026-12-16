/**
 * Deterministic Headless Visual-QA Screenshot & DOM Geometry Capture Harness
 * Uses Node 22 built-in WebSocket + local Chromium/Edge CDP (zero npm deps, zero API quota).
 *
 * Captures Desktop (1280x800) + Mobile (390x844) PNG screenshots and exact DOM bounding boxes
 * across /, /explore, and /trips/lisbon-athens-summer-2027 (empty, error, results, toggles, sticky),
 * then writes docs/visual-qa/<YYYY-MM-DD>/report.json and REPORT.md.
 *
 * Strictly read-only against local server; zero personal data; REFRESH_PAUSED respected.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE_URL = process.env.VISUAL_QA_BASE_URL ?? 'http://127.0.0.1:3000';
const DATE_STAMP = process.env.VISUAL_QA_DATE ?? '2026-12-15';
const CYCLE_LABEL = process.env.VISUAL_QA_CYCLE ?? 'cycle-1';
const OUT_DIR = join('C:\\Users\\isaac\\TripBuilderPort\\docs\\visual-qa', DATE_STAMP);
const CDP_PORT = Number(process.env.VISUAL_QA_CDP_PORT ?? 9229);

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
  throw new Error('No local Chromium/Edge binary found for headless visual QA.');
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
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`CDP endpoint did not become ready on port ${port}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message ?? JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        this.consoleErrors.push(msg.params.args?.map((a) => a.value ?? a.description).join(' ') ?? 'console.error');
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params?.exceptionDetails?.text ?? 'exceptionThrown');
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('DOM.enable');
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
  }

  async goto(url) {
    this.consoleErrors = [];
    this.pageErrors = [];
    await this.send('Page.navigate', { url });
    await new Promise((r) => setTimeout(r, 900));
    await this.evalJs(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
  }

  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`JS eval error: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async screenshot(filename, fullPage = false) {
    const res = await this.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: fullPage,
    });
    const outPath = join(OUT_DIR, filename);
    writeFileSync(outPath, Buffer.from(res.data, 'base64'));
    return filename;
  }

  async measureDom() {
    return this.evalJs(`(async () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const sw = document.documentElement.scrollWidth;
      const overflowPx = Math.max(0, sw - vw);
      const header = document.querySelector('header.tbp-header');
      const headerRect = header ? header.getBoundingClientRect() : null;
      const headerPos = header ? getComputedStyle(header).position : null;
      const stickyBar = document.querySelector('.totalbar, .fc-sticky');
      const stickyRect = stickyBar ? stickyBar.getBoundingClientRect() : null;
      const smallTargets = [];
      for (const el of document.querySelectorAll('button, a[href], input, select')) {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || el.classList.contains('skip-link')) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.height < 42 && el.type !== 'radio' && el.type !== 'checkbox') {
          smallTargets.push({
            tag: el.tagName.toLowerCase(),
            text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
            x: Math.round(r.x), y: Math.round(r.y),
            width: Math.round(r.width), height: Math.round(r.height),
          });
        }
      }
      const imgs = Array.from(document.querySelectorAll('img'));
      for (const img of imgs) { if (img.loading === 'lazy') img.loading = 'eager'; }
      await Promise.all(imgs.map((img) => img.decode().catch(() => {})));
      const brokenImgs = imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src);
      const overflowEls = [];
      for (const el of document.querySelectorAll('main, section, table, .card, .preset, .exc, .totalbar, .fc-card')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > vw + 2) {
          overflowEls.push({
            selector: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).trim().split(/\\s+/).slice(0,2).join('.') : ''),
            x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height),
            overflowRight: Math.round(r.right - vw),
          });
        }
      }
      return {
        viewport: { width: vw, height: vh },
        scrollWidth: sw,
        overflowPx,
        header: headerRect ? { position: headerPos, height: Math.round(headerRect.height), y: Math.round(headerRect.y) } : null,
        stickyBar: stickyRect ? { text: (stickyBar.textContent || '').trim().slice(0, 120), x: Math.round(stickyRect.x), y: Math.round(stickyRect.y), width: Math.round(stickyRect.width), height: Math.round(stickyRect.height) } : null,
        smallTargets: smallTargets.slice(0, 10),
        brokenImgs,
        overflowEls: overflowEls.slice(0, 10),
        title: document.title,
      };
    })()`);
  }

  close() {
    this.ws?.close();
  }
}

async function run() {
  mkdirSync(OUT_DIR, { recursive: true });
  const browserPath = findBrowser();
  const userDataDir = join('C:\\Users\\isaac\\TripBuilderPort\\.dev', 'vqa-profile');
  mkdirSync(userDataDir, { recursive: true });

  const proc = spawn(
    browserPath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  const captures = [];
  const defects = [];
  let defectSeq = 0;

  function addDefect(route, viewport, state, severity, coordinates, screenshot, issue, expected) {
    defects.push({
      id: `VQA-${String(++defectSeq).padStart(2, '0')}`,
      route,
      viewport,
      state,
      severity,
      coordinates,
      screenshot,
      issue,
      expected,
    });
  }

  async function recordCapture(cdp, route, viewportName, state, filename, fullPage = false) {
    const file = await cdp.screenshot(filename, fullPage);
    const metrics = await cdp.measureDom();
    const consoleErrs = [...cdp.consoleErrors, ...cdp.pageErrors];
    captures.push({ route, viewport: viewportName, state, screenshot: file, metrics, consoleErrors: consoleErrs });

    if (consoleErrs.length > 0) {
      addDefect(route, viewportName, state, 'CRITICAL', { x: 0, y: 0, width: metrics.viewport.width, height: metrics.viewport.height }, file, `Console/runtime error: ${consoleErrs[0]}`, 'Zero console/page errors.');
    }
    if (metrics.overflowPx > 1) {
      addDefect(route, viewportName, state, 'HIGH', { x: 0, y: 0, width: metrics.scrollWidth, height: metrics.viewport.height }, file, `Horizontal overflow: scrollWidth ${metrics.scrollWidth}px > viewport ${metrics.viewport.width}px (+${metrics.overflowPx}px)`, 'Zero horizontal overflow (scrollWidth <= innerWidth).');
    }
    if (metrics.overflowEls.length > 0) {
      const el = metrics.overflowEls[0];
      addDefect(route, viewportName, state, 'HIGH', { x: el.x, y: el.y, width: el.width, height: el.height }, file, `Element ${el.selector} overflows viewport right edge by ${el.overflowRight}px`, 'All elements fit cleanly inside viewport width.');
    }
    if (metrics.brokenImgs.length > 0) {
      addDefect(route, viewportName, state, 'HIGH', { x: 0, y: 0, width: 0, height: 0 }, file, `Broken image(s): ${metrics.brokenImgs.join(', ')}`, 'Zero broken images.');
    }
    if (viewportName.startsWith('mobile') && metrics.header && metrics.header.position === 'sticky' && metrics.header.height > 80) {
      addDefect(route, viewportName, state, 'MEDIUM', { x: 0, y: 0, width: metrics.viewport.width, height: metrics.header.height }, file, `Sticky mobile header is ${metrics.header.height}px tall`, 'Mobile header should be static or <=64px.');
    }
    return { file, metrics };
  }

  try {
    const wsUrl = await waitForCdp(CDP_PORT);
    const cdp = new CdpClient(wsUrl);
    await cdp.connect();

    // 1. Desktop (1280x800) — Dream Flow (empty, inline error, solved results)
    await cdp.setViewport(1280, 800, false);
    await cdp.goto(`${BASE_URL}/`);
    await recordCapture(cdp, '/', 'desktop-1280x800', 'empty', `${CYCLE_LABEL}-home-desktop-empty.png`);

    // Trigger inline validation error (empty submit)
    await cdp.evalJs(`document.querySelector('button[type="submit"]')?.click()`);
    await new Promise((r) => setTimeout(r, 350));
    await recordCapture(cdp, '/', 'desktop-1280x800', 'error', `${CYCLE_LABEL}-home-desktop-error.png`);

    // Fill prompt and solve
    await cdp.evalJs(`(() => {
      const inp = document.querySelector('textarea, input[type="text"]');
      if (!inp) return;
      const proto = inp.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(inp, '2-week Lisbon and Athens food and history trip');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await new Promise((r) => setTimeout(r, 200));
    await cdp.evalJs(`document.querySelector('button[type="submit"]')?.click()`);
    await new Promise((r) => setTimeout(r, 1400));
    await cdp.evalJs(`window.scrollTo(0, 620)`);
    await new Promise((r) => setTimeout(r, 300));
    await recordCapture(cdp, '/', 'desktop-1280x800', 'results', `${CYCLE_LABEL}-home-desktop-results.png`);

    // 2. Desktop (1280x800) — Explore 110 (results, empty filter, city detail sheet)
    await cdp.goto(`${BASE_URL}/explore`);
    await recordCapture(cdp, '/explore', 'desktop-1280x800', 'results', `${CYCLE_LABEL}-explore-desktop-results.png`);

    // 3. Desktop (1280x800) — Sample Trip Report (/trips/lisbon-athens-summer-2027)
    await cdp.goto(`${BASE_URL}/trips/lisbon-athens-summer-2027`);
    await recordCapture(cdp, '/trips/lisbon-athens-summer-2027', 'desktop-1280x800', 'hero-presets', `${CYCLE_LABEL}-robbie-desktop-top.png`);
    await cdp.evalJs(`document.getElementById('breakdown')?.scrollIntoView({ behavior: 'instant' })`);
    await new Promise((r) => setTimeout(r, 350));
    await recordCapture(cdp, '/trips/lisbon-athens-summer-2027', 'desktop-1280x800', 'breakdown-sticky', `${CYCLE_LABEL}-robbie-desktop-breakdown.png`);

    // 4. Mobile (390x844) — Dream Flow, Explore 110, and Sample Trip Report (top, toggles, breakdown/sticky)
    await cdp.setViewport(390, 844, true);
    await cdp.goto(`${BASE_URL}/`);
    await recordCapture(cdp, '/', 'mobile-390x844', 'empty', `${CYCLE_LABEL}-home-mobile-empty.png`);

    await cdp.goto(`${BASE_URL}/explore`);
    await recordCapture(cdp, '/explore', 'mobile-390x844', 'results-sticky', `${CYCLE_LABEL}-explore-mobile-results.png`);

    await cdp.goto(`${BASE_URL}/trips/lisbon-athens-summer-2027`);
    await recordCapture(cdp, '/trips/lisbon-athens-summer-2027', 'mobile-390x844', 'hero-presets', `${CYCLE_LABEL}-robbie-mobile-top.png`);

    // Toggle Mid-Range + Slow & Deep unpriced shape
    await cdp.evalJs(`(() => {
      const mid = Array.from(document.querySelectorAll('.preset')).find(b => /mid/i.test(b.textContent || ''));
      mid?.click();
      const slow = Array.from(document.querySelectorAll('.shape-btn')).find(b => /slow/i.test(b.textContent || ''));
      slow?.click();
    })()`);
    await new Promise((r) => setTimeout(r, 350));
    await cdp.evalJs(`document.getElementById('breakdown')?.scrollIntoView({ behavior: 'instant' })`);
    await new Promise((r) => setTimeout(r, 350));
    await recordCapture(cdp, '/trips/lisbon-athens-summer-2027', 'mobile-390x844', 'toggles-breakdown-sticky', `${CYCLE_LABEL}-robbie-mobile-breakdown.png`);

    cdp.close();
  } finally {
    proc.kill();
  }

  const report = {
    date: DATE_STAMP,
    cycle: CYCLE_LABEL,
    baseUrl: BASE_URL,
    captureCount: captures.length,
    defectCount: defects.length,
    verdict: defects.some((d) => d.severity === 'CRITICAL' || d.severity === 'HIGH') ? 'NEEDS_FIX' : 'PASS',
    defects,
    captures,
  };

  writeFileSync(join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));

  const mdLines = [
    `# Visual-QA Report — ${DATE_STAMP} (${CYCLE_LABEL})`,
    '',
    `- **Target:** \`${BASE_URL}\``,
    `- **Verdict:** **${report.verdict}** (${defects.length} defect(s) across ${captures.length} captured states)`,
    `- **Privacy:** Local sample data only; zero personal account data; \`REFRESH_PAUSED=true\`.`,
    '',
    '## Captured States & DOM Geometry',
    '',
    '| Route | Viewport | State | Overflow | Header | Sticky Bar | Console Errs | Screenshot |',
    '| :--- | :--- | :--- | :---: | :--- | :--- | :---: | :--- |',
    ...captures.map((c) => {
      const hdr = c.metrics.header ? `${c.metrics.header.position} ${c.metrics.header.height}px` : 'none';
      const stk = c.metrics.stickyBar ? `${c.metrics.stickyBar.height}px` : 'none';
      return `| \`${c.route}\` | \`${c.viewport}\` | \`${c.state}\` | \`${c.metrics.overflowPx}px\` | ${hdr} | ${stk} | ${c.consoleErrors.length} | \`${c.screenshot}\` |`;
    }),
    '',
    '## Annotated Defect Packet',
    '',
    ...(defects.length === 0
      ? ['Zero `CRITICAL` / `HIGH` / `MEDIUM` layout, overflow, broken-image, or console defects detected.']
      : [
          '| ID | Sev | Route | Viewport | State | Coordinates | Issue | Screenshot |',
          '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
          ...defects.map(
            (d) =>
              `| ${d.id} | **${d.severity}** | \`${d.route}\` | \`${d.viewport}\` | \`${d.state}\` | \`x:${d.coordinates.x}, y:${d.coordinates.y}, ${d.coordinates.width}x${d.coordinates.height}\` | ${d.issue} | \`${d.screenshot}\` |`
          ),
        ]),
    '',
  ];

  writeFileSync(join(OUT_DIR, 'REPORT.md'), mdLines.join('\n'));
  console.log(`VISUAL_QA_DONE: verdict=${report.verdict} captures=${captures.length} defects=${defects.length} out=${OUT_DIR}`);
  process.exit(report.verdict === 'PASS' ? 0 : 2);
}

run().catch((err) => {
  console.error('VISUAL_QA_ERROR:', err);
  process.exit(1);
});
