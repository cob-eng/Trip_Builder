/**
 * Capture mobile 390x844 reference screenshots from static-examples/robbie-honeymoon-trip.html
 * using local headless Chrome/Edge via CDP (zero npm deps, zero API quota).
 * Outputs screenshots + REPORT.md to docs/visual-qa/robbie-mobile-reference/.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const HTML_PATH = 'C:\\Users\\isaac\\TripBuilderPort\\static-examples\\robbie-honeymoon-trip.html';
const OUT_DIR = 'C:\\Users\\isaac\\TripBuilderPort\\docs\\visual-qa\\robbie-mobile-reference';
const CDP_PORT = Number(process.env.ROBBIE_REF_CDP_PORT ?? 9231);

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
  throw new Error('No local Chromium/Edge binary found.');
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
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`CDP not ready on port ${port}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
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
      }
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJs(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text);
    return res.result?.value;
  }
  async screenshot(path) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(data, 'base64'));
  }
  close() {
    this.ws?.close();
  }
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const browserPath = findBrowser();
  const userDataDir = join(tmpdir(), 'tripbuilder-robbie-ref-chrome');
  mkdirSync(userDataDir, { recursive: true });

  const proc = spawn(
    browserPath,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let client;
  try {
    const wsUrl = await waitForCdp(CDP_PORT);
    client = new CdpClient(wsUrl);
    await client.connect();
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    const fileUrl = pathToFileURL(HTML_PATH).href;
    await client.send('Page.navigate', { url: fileUrl });
    await new Promise((r) => setTimeout(r, 1500));
    await client.evalJs(`(async () => {
      const imgs = Array.from(document.querySelectorAll('img'));
      for (const img of imgs) { img.loading = 'eager'; }
      await Promise.all(imgs.map((img) => img.decode().catch(() => {})));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    })()`);

    const analysis = await client.evalJs(`(() => {
      const imgs = Array.from(document.querySelectorAll('img')).map((img, i) => {
        const r = img.getBoundingClientRect();
        const cs = getComputedStyle(img);
        const parent = img.parentElement;
        const pcs = parent ? getComputedStyle(parent) : null;
        return {
          idx: i,
          alt: (img.alt || '').slice(0, 80),
          naturalW: img.naturalWidth,
          naturalH: img.naturalHeight,
          renderW: Math.round(r.width),
          renderH: Math.round(r.height),
          ratio: r.height ? Number((r.width / r.height).toFixed(2)) : 0,
          top: Math.round(r.top + window.scrollY),
          objectFit: cs.objectFit,
          borderRadius: cs.borderRadius,
          parentClass: parent?.className || '',
          parentAspect: pcs?.aspectRatio || '',
          broken: !img.complete || img.naturalWidth === 0,
        };
      });
      const sections = Array.from(document.querySelectorAll('section, header, main > div, [id]'))
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.height > 120 && (el.id || el.querySelector('h1,h2'));
        })
        .slice(0, 30)
        .map((el) => {
          const r = el.getBoundingClientRect();
          const h = el.querySelector('h1,h2,h3');
          return {
            tag: el.tagName.toLowerCase(),
            id: el.id || '',
            className: (el.className || '').toString().slice(0, 60),
            heading: (h?.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 70),
            top: Math.round(r.top + window.scrollY),
            height: Math.round(r.height),
          };
        });
      return {
        scrollHeight: document.documentElement.scrollHeight,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        imgCount: imgs.length,
        brokenCount: imgs.filter((x) => x.broken).length,
        imgs,
        sections,
      };
    })()`);

    // Helper to find scroll Y by keyword in heading/id/class
    const findY = (keywords, fallbackFrac) => {
      for (const kw of keywords) {
        const hit = analysis.sections.find(
          (s) =>
            s.id.toLowerCase().includes(kw) ||
            s.heading.toLowerCase().includes(kw) ||
            s.className.toLowerCase().includes(kw)
        );
        if (hit) return Math.max(0, hit.top - 16);
      }
      return Math.round(analysis.scrollHeight * fallbackFrac);
    };

    const targets = [
      { name: '01-hero.png', label: 'Hero', y: 0 },
      { name: '02-stops-hotels.png', label: 'Stops & Hotels', y: findY(['stop', 'hotel', 'stay', 'night'], 0.18) },
      { name: '03-excursions.png', label: 'Excursions', y: findY(['excursion', 'experience', 'activit', 'do'], 0.42) },
      { name: '04-transport.png', label: 'Transport', y: findY(['transport', 'flight', 'hop', 'getting'], 0.62) },
      { name: '05-breakdown-sticky.png', label: 'Breakdown & Sticky Total', y: findY(['breakdown', 'total', 'cost', 'budget', 'payment'], 0.78) },
      { name: '06-extensions.png', label: 'Extensions & Export', y: findY(['extension', 'swap', 'add-on', 'gap', 'export'], 0.9) },
    ];

    const captured = [];
    for (const t of targets) {
      await client.evalJs(`window.scrollTo(0, ${t.y}); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
      await new Promise((r) => setTimeout(r, 250));
      const outFile = join(OUT_DIR, t.name);
      await client.screenshot(outFile);
      captured.push({ ...t, path: outFile });
    }

    const reportLines = [
      '# Robbie Mobile Reference (390x844)',
      '',
      `- **Source:** \`static-examples/robbie-honeymoon-trip.html\``,
      `- **Viewport:** \`390x844\` (DPR 2, mobile)`,
      `- **Document Size:** \`${analysis.scrollWidth}x${analysis.scrollHeight}px\` (horizontal overflow: \`${analysis.overflowPx}px\`)`,
      `- **Rendered Images:** \`${analysis.imgCount}\` total, \`${analysis.brokenCount}\` broken`,
      '',
      '## Captured Reference Views',
      '',
      '| Section | Scroll Y | File |',
      '| --- | ---: | --- |',
      ...captured.map((c) => `| ${c.label} | ${c.y}px | \`docs/visual-qa/robbie-mobile-reference/${c.name}\` |`),
      '',
      '## Photo Features to Mirror',
      '',
      '1. **Prominent Real Hero & Stop/Hotel Imagery:** Full-bleed or full-width (`width: 100%`) real location photos with `object-fit: cover`, crisp rounded corners, and zero horizontal overflow at `390px`.',
      '2. **16:10 Excursion Cards:** Landscape `16:10` (`aspect-ratio: 16 / 10`) photo frames on excursion cards with `object-fit: cover` and `loading="lazy"` + explicit `width`/`height` attributes to prevent CLS.',
      '3. **Experience-Conveying Captions & Alt Text:** Captions describe the sensory experience of being there (recognizable landmark/streetscape/activity), never Wikipedia photo-page links or generic stock labels.',
      '4. **Zero Repeats / Honest Named Gaps:** Every city and excursion renders a distinct, accurate cached real image; if an accurate licensed image is unavailable, render a clean named-gap text card instead of a duplicate or generic image.',
      '5. **Sticky Total Unaffected:** Sticky total bar remains compact, unobtrusive, and non-overlapping while scrolling past photo-rich cards on `390x844`.',
      '',
      '## Observed Image Geometry Sample (first 12)',
      '',
      '| # | Render Size | Ratio | Object-Fit | Parent Class | Alt (truncated) |',
      '| ---: | --- | ---: | --- | --- | --- |',
      ...analysis.imgs.slice(0, 12).map(
        (im) =>
          `| ${im.idx} | ${im.renderW}x${im.renderH} | ${im.ratio} | ${im.objectFit} | \`${im.parentClass.slice(0, 32)}\` | ${im.alt.replace(/\|/g, '/')} |`
      ),
      '',
    ];

    writeFileSync(join(OUT_DIR, 'REPORT.md'), reportLines.join('\n'), 'utf8');
    writeFileSync(join(OUT_DIR, 'geometry.json'), JSON.stringify({ captured, analysis }, null, 2), 'utf8');
    console.log(
      `Captured ${captured.length} Robbie mobile reference screenshots (${analysis.imgCount} imgs, ${analysis.brokenCount} broken, overflow=${analysis.overflowPx}px).`
    );
  } finally {
    client?.close();
    proc.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
