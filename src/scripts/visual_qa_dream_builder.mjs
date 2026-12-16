/**
 * Dream Builder (/) state capture: prompt, validation error, loading, results x dark/light x desktop/mobile.
 * Zero deps; local Chromium/Edge via CDP. Usage: VISUAL_QA_CYCLE=before|after node scripts/visual_qa_dream_builder.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const BASE = process.env.VISUAL_QA_BASE_URL ?? 'http://127.0.0.1:3000';
const CYCLE = process.env.VISUAL_QA_CYCLE ?? 'before';
const OUT = 'C:\\Users\\isaac\\TripBuilderPort\\docs\\visual-qa\\2026-12-16-dream-builder';
const PORT = 9333;
mkdirSync(OUT, { recursive: true });
const bin = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find(existsSync);
const proc = spawn(bin, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'dbqa-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) {
  try {
    const t = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = t.find((x) => x.type === 'page')?.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(250);
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(String(e.data));
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params?.exceptionDetails?.exception?.description ?? 'exception');
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
await send('Page.enable'); await send('Runtime.enable');

const audit = `(() => {
  const vw = innerWidth, out = { overflow: document.documentElement.scrollWidth - vw, small: [], clipped: [] };
  document.querySelectorAll('main button, main a, main input:not([type=hidden]), main select, main textarea, header a, header button, header select').forEach((el) => {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden') return;
    if ((r.height < 43.5 || r.width < 43.5) && el.type !== 'checkbox' && el.type !== 'range') out.small.push((el.className || el.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (el.textContent||el.getAttribute('aria-label')||'').trim().slice(0,24) + '"');
    if (r.right > vw + 1) out.clipped.push((el.className || el.tagName) + ' right=' + Math.round(r.right));
  });
  out.small = [...new Set(out.small)].slice(0, 15); out.clipped = out.clipped.slice(0, 8);
  return out;
})()`;
const report = [];
async function shot(name, full = false) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full });
  writeFileSync(join(OUT, `${CYCLE}-dream-${name}.png`), Buffer.from(r.data, 'base64'));
  report.push({ name, ...(await ev(audit)) });
}
for (const [vp, w, h, mobile] of [['desktop', 1280, 800, false], ['mobile', 390, 844, true]]) {
  for (const theme of ['dark', 'light']) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
    await send('Page.navigate', { url: `${BASE}/` }); await sleep(1200);
    await ev(`localStorage.setItem('theme','${theme}'); document.documentElement.setAttribute('data-theme','${theme}')`);
    await sleep(200);
    const k = `${vp}-${theme}`;
    await shot(`${k}-prompt`);
    await ev(`[...document.querySelectorAll('button')].find(b=>/Build Pareto/.test(b.textContent))?.click()`); await sleep(350);
    await shot(`${k}-error`);
    const setP = `(()=>{const i=document.querySelector('textarea');const s=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;s.call(i,'2-week Lisbon and Athens food and history trip');i.dispatchEvent(new Event('input',{bubbles:true}));})()`;
    await ev(setP); await sleep(200);
    await ev(`[...document.querySelectorAll('button')].find(b=>/Build Pareto/.test(b.textContent))?.click()`);
    await sleep(40);
    await shot(`${k}-loading`);
    await sleep(2500);
    await ev(`document.querySelector('.fc-card')?.scrollIntoView({block:'start'})`); await sleep(300);
    await shot(`${k}-results`);
    await ev(`window.scrollTo(0,0)`); await sleep(150);
    await shot(`${k}-full`, true);
  }
}
writeFileSync(join(OUT, `${CYCLE}-dream-audit.json`), JSON.stringify({ errors, report }, null, 2));
for (const r of report) console.log(r.name, 'overflow', r.overflow, 'small', r.small.length, 'clipped', r.clipped.length);
console.log('errors', errors.length);
ws.close(); proc.kill(); process.exit(0);
