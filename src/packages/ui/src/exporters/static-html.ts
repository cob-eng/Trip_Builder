import type { DestinationGridCard, RobbieTripModel } from '../types.js';
import {
  computeTripTotals,
  createDefaultSelection,
  formatSignedUsd,
  formatUsd,
  isVerifiedTruthLabel,
} from './csv-export.js';

export function escHtml(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeUrl(raw: string | undefined): string {
  if (!raw) return '#';
  const trimmed = raw.trim();
  if (trimmed.startsWith('//')) return '#';
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./')
  ) {
    return trimmed;
  }
  return '#';
}

/**
 * Offline & local-cache image guard: permits ONLY safe local asset paths
 * (e.g. "./assets/foo.jpg", "assets/foo.jpg", or "/images/cache/...").
 * Rejects remote http(s):// URLs, data: scripts, protocol-relative URLs, and path traversal.
 */
export function isLocalOfflinePhoto(path: string | undefined): boolean {
  if (!path) return false;
  const trimmed = path.trim();
  if (/^(https?:)?\/\//i.test(trimmed)) return false;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return false;
  if (trimmed.includes('..')) return false;
  return (
    trimmed.startsWith('./') ||
    trimmed.startsWith('assets/') ||
    trimmed.startsWith('/images/cache/')
  );
}

function serializeSafeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const FALLBACK_ROBBIE_CSS = `.robbie-shell,body.robbie-page{--bg:#f7f5f0;--card:#ffffff;--ink:#1c2b33;--muted:#4c5e67;--line:#e3ded2;--control-border:#7c8b93;--accent:#a93764;--accent-ink:#ffffff;--accent-soft:#fbeef3;--sea:#14506e;--sea-ink:#ffffff;--sea-soft:#e8f1f5;--good:#166942;--good-soft:#e6f4ec;--warn:#8a5404;--warn-soft:#fdf3e0;--radius:18px;}
@media (prefers-color-scheme:dark){.robbie-shell,body.robbie-page{--bg:#10181d;--card:#182329;--ink:#edf2f4;--muted:#a7b6bd;--line:#2a3941;--control-border:#637985;--accent:#f08bb0;--accent-ink:#180a10;--accent-soft:#33202a;--sea:#8fc6de;--sea-ink:#0d1a22;--sea-soft:#1b2e3a;--good:#6fd3a3;--good-soft:#173326;--warn:#f2c169;--warn-soft:#332a17;}}
*{box-sizing:border-box}html{scroll-behavior:smooth;overflow-x:clip;scroll-padding-top:76px;scroll-padding-bottom:112px}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation-duration:0.01ms!important;animation-iteration-count:1!important;transition-duration:0.01ms!important}}
body{margin:0;background:var(--bg);color:var(--ink);font-family:"Public Sans",system-ui,sans-serif;font-size:16px;line-height:1.55;padding-bottom:112px}
main{max-width:880px;margin:0 auto;padding:0 16px 48px}main:focus{outline:none}h1,h2,h3{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;margin:0}
.robbie-shell [id],body.robbie-page [id]{scroll-margin-top:84px}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}.exc:focus-visible{outline:3px solid var(--sea);outline-offset:3px}
.skip-link{position:fixed;top:8px;left:8px;z-index:100;min-height:44px;padding:10px 16px;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-weight:700;text-decoration:none;display:inline-flex;align-items:center;transform:translateY(-200%)}
.skip-link:focus,.skip-link:focus-visible{transform:translateY(0);outline:3px solid var(--ink);outline-offset:2px}
button,.nav a,label.hotel,.exc,.totalbar a{min-height:44px}button{font:inherit;cursor:pointer}.hero,.section-head,.stop-head{text-align:center}.hero{padding:24px 0 10px}
.route,.nav{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;list-style:none;padding:0}.route li,.card,.hop{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:14px}
.banner,.gap{background:var(--warn-soft);border:1px dashed var(--warn);border-radius:var(--radius);padding:14px;margin-top:14px;text-align:left}.gap-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-bottom:4px}
.presets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:18px 0 6px}.preset,.shape-btn{background:var(--card);border:2px solid var(--line);border-radius:var(--radius);padding:14px;color:var(--ink)}
.preset[aria-pressed="true"],.shape-btn[aria-pressed="true"]{border-color:var(--accent);background:var(--accent-soft)}
.preset .showing-badge{display:none;font-size:.7rem;font-weight:700;text-transform:uppercase;padding:3px 8px;border-radius:999px;background:var(--accent);color:var(--accent-ink)}.preset[aria-pressed="true"] .showing-badge{display:inline-flex}
.nights-split-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:12px}.nights-split-grid button:disabled{opacity:1;color:var(--ink);background:var(--bg);border:1.5px dashed var(--control-border)}
.hotels{display:grid;gap:10px}label.hotel{display:flex;gap:12px;border:1.5px solid var(--line);border-radius:14px;padding:12px;cursor:pointer}.hprice{text-align:right;font-variant-numeric:tabular-nums}.hprice-breakdown{display:flex;flex-direction:column;align-items:flex-end;gap:2px}.gross.no-credit{font-size:1.02rem;font-weight:700;color:var(--ink)}.no-credit-sub{font-size:.8rem;color:var(--muted)}.net{color:var(--good);font-weight:700}.credit-line{font-size:.82rem;color:var(--sea);font-weight:600}
.exc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.exc{display:block;width:100%;text-align:left;background:var(--card);border:1.5px solid var(--line);border-radius:14px;overflow:hidden;padding:0;color:var(--ink)}.exc[aria-pressed="true"]{border:2px solid var(--accent);background:var(--accent-soft)}
.exc-no-photo{width:100%;aspect-ratio:16/10;background:var(--sea-soft);padding:14px;display:flex;flex-direction:column;justify-content:space-between}.exc-body{display:flex;gap:10px;padding:12px}
.exc .state{border:1.5px solid var(--control-border);border-radius:999px;padding:4px 10px;font-weight:700;font-size:.78rem;white-space:nowrap}.exc[aria-pressed="true"] .state{background:var(--accent);color:var(--accent-ink);border-color:var(--accent)}
table{width:100%;border-collapse:collapse}th,td{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left}td.r,th.r{text-align:right;font-variant-numeric:tabular-nums}
.totalbar{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--line);padding:10px 16px;z-index:20}
.totalbar .inner{max-width:880px;margin:0 auto;display:flex;align-items:center;gap:12px}.totalbar .total-live{display:flex;align-items:center;gap:12px;flex:1;min-width:0}.totalbar .amount{margin-left:auto;font-weight:700;color:var(--accent);font-size:1.3rem;font-variant-numeric:tabular-nums}
.actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:10px;margin-top:14px}.actions button{width:100%;border-radius:12px;border:1.5px solid var(--sea);background:var(--sea);color:var(--sea-ink);font-weight:700;padding:10px}
.actions button.secondary{background:var(--card);color:var(--sea)}
.feedback-ok,.feedback-alert{margin:12px 0 0;padding:10px 12px;border-radius:10px;font-size:.88rem;font-weight:600}.feedback-ok{background:var(--good-soft);border:1px solid var(--good);color:var(--good)}.feedback-alert{background:var(--warn-soft);border:1.5px solid var(--warn);color:var(--warn)}
@media (max-width:600px){.ledger-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}.ledger-table,.ledger-table tbody{display:block;width:100%}.ledger-table tbody tr{display:grid;gap:4px;padding:10px 0;border-bottom:1px solid var(--line)}.ledger-table tbody td{display:flex;justify-content:space-between;padding:2px 0;border:0;text-align:right}.ledger-table tbody td::before{content:attr(data-label);font-size:.78rem;color:var(--muted);font-weight:600}.ledger-table tbody td[data-label="Item"],.ledger-table tbody tr.total td[data-label="Total"]{display:block;text-align:left;font-weight:700}.ledger-table tbody td[data-label="Item"]::before,.ledger-table tbody tr.total td[data-label="Total"]::before{display:none}}
@media (max-width:560px){.presets,.exc-grid{grid-template-columns:1fr}.route{flex-direction:column}.hotel .hprice{width:100%;display:flex;flex-direction:row;justify-content:space-between;align-items:baseline;padding:8px 0 0 32px;border-top:1px solid var(--line)}.hotel .gross.no-credit{order:2}}
@media print{.skip-link,.totalbar,.nav,.actions,.presets,.split-toggle{display:none!important}}`;

const FALLBACK_FIVE_CITIES_CSS = `:root,.fc-shell,body.five-cities-page{--bg:#FAF7F2;--card:#ffffff;--ink:#1A1A1A;--mut:#4f5d66;--line:#dde3e7;--control-border:#7b8992;--acc:#0E7C66;--acc-ink:#ffffff;--acc-soft:#e6f4f0;--warn:#8a3b12;--warn-soft:#fdf2ec;--chip:#eceee9;--radius:16px;}
@media (prefers-color-scheme:dark){:root,.fc-shell,body.five-cities-page{--bg:#111618;--card:#192125;--ink:#f2f5f6;--mut:#a8b6be;--line:#2b383f;--control-border:#637985;--acc:#3ec9a7;--acc-ink:#07241d;--acc-soft:#13312b;--warn:#f2a279;--warn-soft:#321f17;--chip:#222d33;}}
*{box-sizing:border-box}html{scroll-behavior:smooth;overflow-x:clip;scroll-padding-top:76px;scroll-padding-bottom:112px}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation-duration:0.01ms!important;animation-iteration-count:1!important;transition-duration:0.01ms!important}}
body{margin:0;background:var(--bg);color:var(--ink);font-family:"Inter",system-ui,sans-serif;font-size:16px;line-height:1.55;padding-bottom:96px}
:focus-visible{outline:3px solid var(--acc);outline-offset:2px}
.skip-link{position:fixed;top:8px;left:8px;z-index:100;min-height:44px;padding:10px 16px;border-radius:999px;background:var(--acc);color:var(--acc-ink);font-weight:700;text-decoration:none;display:inline-flex;align-items:center;transform:translateY(-200%)}
.skip-link:focus,.skip-link:focus-visible{transform:translateY(0);outline:3px solid var(--ink);outline-offset:2px}
.fc-wrap{max-width:1120px;margin:0 auto;padding:20px 16px 64px}.fc-wrap:focus{outline:none}.fc-hero{text-align:center}
h1,h2{text-align:center;min-width:min(100%,160px);word-break:normal;overflow-wrap:break-word}
.motif{height:1px;width:min(220px,60%);margin:14px auto;border:0;background:var(--acc);opacity:.45}
.fc-search{min-height:48px;padding:10px 16px;border-radius:999px;border:1.5px solid var(--control-border);background:var(--card);color:var(--ink);width:100%}
button:not(.fc-card){min-height:44px;padding:8px 14px;border-radius:999px;border:1.5px solid var(--control-border);background:var(--card);color:var(--ink);font:inherit;font-weight:600;cursor:pointer}
button[aria-pressed="true"],.fc-btn-primary{background:var(--acc);color:var(--acc-ink);border-color:var(--acc)}
.fc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;margin-top:16px}
.fc-card{background:var(--card);border:1.5px solid var(--line);border-radius:var(--radius);padding:16px;text-align:left;display:flex;flex-direction:column;gap:8px;width:100%;min-height:140px;color:var(--ink);font:inherit;cursor:pointer}
.fc-card-top{display:flex;justify-content:space-between;gap:12px}.fc-price-big{font-size:20px;font-weight:700;color:var(--acc);font-variant-numeric:tabular-nums}.fc-price-gap{font-size:13px;font-weight:700;color:var(--warn)}
.fc-empty-state{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:24px 20px;margin-top:16px;text-align:center}
.fc-sheet-backdrop{position:fixed;inset:0;background:rgba(10,16,20,.56);display:flex;align-items:flex-end;justify-content:center;z-index:40;padding:16px}.fc-sheet-backdrop[hidden]{display:none}
.fc-sheet{background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:20px;width:100%;max-width:680px;max-height:88vh;overflow-y:auto;padding:20px}.fc-sheet-bar{display:flex;justify-content:flex-end}
.fc-sticky{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--line);padding:10px 16px;z-index:20}
@media (max-width:420px){.fc-grid{grid-template-columns:1fr}.fc-card-top{flex-direction:column}}
@media print{.skip-link,.fc-controls,.fc-sticky,.fc-sheet-backdrop{display:none!important}}`;

/**
 * Renders a 100% self-contained, offline-working single-file HTML snapshot
 * of the 9-section Robbie single-trip report.
 * - Zero remote <img>, <script>, or <link rel="stylesheet"> references
 * - Zero AI imagery, dev panels, or personal account data
 * - Working vanilla JS recalculation state machine + CSV download + Copy Summary + Print
 */
export function renderOfflineRobbieHtml(
  trip: RobbieTripModel,
  cssText?: string
): string {
  const selection = createDefaultSelection(trip);
  const initialTotals = computeTripTotals(trip, selection);
  const css = cssText && cssText.trim().length > 0 ? cssText : FALLBACK_ROBBIE_CSS;

  const stopsHtml = trip.stops
    .map((stop) => {
      const selectedId = selection.selectedHotelByStop[stop.id] ?? '';
      const hasSplitEligible = stop.hotels.some((h) => h.splitEligible);
      const hotelsHtml = stop.hotels
        .map((hotel) => {
          const checked = hotel.id === selectedId ? ' checked' : '';
          const verified = isVerifiedTruthLabel(hotel.provenance.truthLabel) && hotel.grossUsd !== null;
          const capCredit = verified ? Math.max(0, Math.min(hotel.creditUsd, hotel.grossUsd as number)) : 0;
          const netVal = verified ? Math.max(0, (hotel.grossUsd as number) - capCredit) : null;
          const priceHtml = verified
            ? capCredit > 0
              ? `<div class="hprice-breakdown"><div class="gross">Gross ${escHtml(formatUsd(hotel.grossUsd as number))}</div><div class="credit-line">Credit −${escHtml(formatUsd(capCredit))}</div></div><div class="net">Net ${escHtml(formatUsd(netVal as number))}</div>`
              : `<div class="gross no-credit">${escHtml(formatUsd(hotel.grossUsd as number))}</div><div class="no-credit-sub">No credit applied</div>`
            : `<div class="gross">${escHtml(hotel.provenance.truthLabel.toUpperCase())} (not in total)</div><div class="net excluded">Excluded from total</div>`;

          return `<label class="hotel" data-stop="${escHtml(stop.id)}" data-hotel="${escHtml(hotel.id)}">
            <input type="radio" name="hotel-${escHtml(stop.id)}" value="${escHtml(hotel.id)}"${checked}>
            <div class="grow">
              <div class="hname">${escHtml(hotel.name)} <span class="tag">${escHtml(hotel.tier)}</span> <span class="tag ${verified ? 'good' : 'warn'}">${escHtml(hotel.provenance.truthLabel)}</span>${hotel.contingentCredit ? ' <span class="tag warn">contingent</span>' : ''}${hotel.nonEditCreditNote ? ` <span class="tag warn">${escHtml(hotel.nonEditCreditNote)}</span>` : ''}</div>
              <div class="hmeta">${escHtml(hotel.neighborhood)} · ${escHtml(hotel.cancellation)} · ${escHtml(hotel.perks.join(' · '))}</div>
              <div class="hmeta">Source: ${escHtml(hotel.provenance.source)} · Checked ${escHtml(hotel.provenance.checkedAt)}</div>
            </div>
            <div class="hprice">
              ${priceHtml}
            </div>
          </label>`;
        })
        .join('\n');

      const splitHtml = hasSplitEligible
        ? `<div class="nights-split-grid" role="group" aria-label="Stay split controls">
            <button type="button" class="js-split-off" data-stop="${escHtml(stop.id)}" aria-pressed="true">${escHtml(stop.nights)}n single</button>
            <button type="button" class="js-split-on" data-stop="${escHtml(stop.id)}" aria-pressed="false">2+2 split</button>
            <button type="button" disabled>${escHtml(stop.nights)} nights</button>
            <button type="button" class="js-split-btn" data-stop="${escHtml(stop.id)}" aria-pressed="false">Split OFF</button>
          </div>`
        : '';

      return `<section class="stop" id="stop-${escHtml(stop.id)}">
        <div class="stop-head">
          <div class="eyebrow">${escHtml(stop.country)}</div>
          <h2>${escHtml(stop.city)}</h2>
          <div class="dates">${escHtml(stop.datesLabel)} · ${escHtml(stop.nights)} nights</div>
        </div>
        <div class="card">
          <h3>Hotel picks for ${escHtml(stop.city)}</h3>
          <div class="hotels">${hotelsHtml}</div>
          ${splitHtml}
          <p class="small">${escHtml(stop.paymentNote)}</p>
        </div>
      </section>`;
    })
    .join('\n');

  const shapesHtml = trip.shapes
    .map((shape) => {
      const pressed = shape.id === selection.selectedShapeId ? 'true' : 'false';
      const priceTag =
        shape.unpricedNights > 0 || !isVerifiedTruthLabel(shape.truthLabel) || shape.deltaUsd === null
          ? `Unpriced (${shape.unpricedNights > 0 ? `${shape.unpricedNights} unpriced nights` : shape.truthLabel} — excluded from total)`
          : shape.deltaUsd === 0
            ? 'Baseline ($0 delta)'
            : `${formatSignedUsd(shape.deltaUsd)} (${shape.truthLabel})`;

      return `<button type="button" class="shape-btn js-shape-btn" data-shape="${escHtml(shape.id)}" aria-pressed="${pressed}">
        <span class="shape-title">${escHtml(shape.title)} <span class="tag ${shape.unpricedNights > 0 || !isVerifiedTruthLabel(shape.truthLabel) ? 'warn' : 'good'}">${escHtml(shape.truthLabel)}</span></span>
        <span class="small">${escHtml(shape.summary)}</span>
        <span class="shape-giveup"><strong>Give-up:</strong> ${escHtml(shape.giveUp)}</span>
        <span class="small"><strong>Price impact:</strong> ${escHtml(priceTag)}</span>
      </button>`;
    })
    .join('\n');

  const paymentHtml = trip.paymentRouting
    .map(
      (rule) => `<div class="pay-row">
        <div>
          <strong>${escHtml(rule.stopLabel)}</strong>${rule.contingent ? ' <span class="tag warn">contingent</span>' : ''}
          <div class="small">${escHtml(rule.strategy)}${rule.contingentReason ? ` — ${escHtml(rule.contingentReason)}` : ''}</div>
        </div>
        <div class="r"><strong>${rule.creditUsd > 0 ? `−${escHtml(formatUsd(rule.creditUsd))}` : '$0'}</strong></div>
      </div>`
    )
    .join('\n');

  const eraserHtml = trip.eraserOption
    ? `<label class="toggle-line">
        <input type="checkbox" id="js-eraser-toggle">
        <div>
          <strong>${escHtml(trip.eraserOption.label)}</strong>${trip.eraserOption.contingent ? ' <span class="tag warn">contingent</span>' : ''}
          <div class="small">${escHtml(trip.eraserOption.description)} (up to ${escHtml(formatUsd(trip.eraserOption.maxOffsetUsd))} offset — ${escHtml(trip.eraserOption.note)})</div>
        </div>
      </label>`
    : '';

  // Group excursions by stop
  const excGroups = trip.stops
    .map((stop) => {
      const items = trip.excursions.filter((e) => e.stopId === stop.id);
      if (items.length === 0) return '';
      const cards = items
        .map((exc) => {
          const pressed = exc.defaultEnabled ? 'true' : 'false';
          const verified = isVerifiedTruthLabel(exc.truthLabel) && exc.priceUsd !== null;
          const mediaHtml = isLocalOfflinePhoto(exc.localPhotoPath)
            ? `<img class="ephoto" src="${escHtml(exc.localPhotoPath)}" alt="${escHtml(exc.localPhotoAlt ?? exc.title)}" loading="lazy">`
            : `<div class="exc-no-photo">
                <span class="city-kicker">${escHtml(exc.city)} · ${escHtml(exc.category.replace(/_/g, ' '))}</span>
                <span class="card-lead">${escHtml(exc.durationLabel)} · ${escHtml(exc.perGroupNote)}</span>
                <span class="no-photo-note">Verified details below · photo pending</span>
              </div>`;

          return `<div>
            <button type="button" class="exc js-exc-btn" data-exc="${escHtml(exc.id)}" aria-pressed="${pressed}">
              ${mediaHtml}
              <div class="exc-body">
                <span class="state">${exc.defaultEnabled ? '✓ On' : 'Off'}</span>
                <div class="grow">
                  <div class="ename">${escHtml(exc.title)}</div>
                  <div class="small">${escHtml(exc.summary)} · ${escHtml(exc.durationLabel)}</div>
                </div>
                <div class="eprice">${verified ? escHtml(formatUsd(exc.priceUsd as number)) : 'Excluded'}</div>
              </div>
            </button>
            <div class="exc-src">Source: <a href="${escHtml(safeUrl(exc.sourceUrl))}" rel="noopener noreferrer">${escHtml(exc.source)}</a> · Checked ${escHtml(exc.checkedAt)} · Label: ${escHtml(exc.truthLabel)}</div>
          </div>`;
        })
        .join('\n');

      return `<div class="exc-group">
        <h3>${escHtml(stop.city)}</h3>
        <div class="exc-grid">${cards}</div>
      </div>`;
    })
    .join('\n');

  const hopsHtml = trip.hops
    .map((hop) => {
      const verified = isVerifiedTruthLabel(hop.truthLabel) && hop.fareUsd !== null;
      return `<div class="${verified ? 'hop' : 'gap'}">
        <div class="route-line">${escHtml(hop.fromCity)} → ${escHtml(hop.toCity)} <span class="tag ${verified ? 'good' : 'warn'}">${escHtml(hop.truthLabel)}</span></div>
        <div class="small">${escHtml(hop.datesLabel)} · ${escHtml(hop.mode)} · ${escHtml(hop.durationLabel)}</div>
        <p>${verified ? `<strong>${escHtml(formatUsd(hop.fareUsd as number))}</strong> (${escHtml(hop.source)}, checked ${escHtml(hop.checkedAt)})` : `<strong>Named gap (not in total):</strong> ${escHtml(hop.gapReason ?? 'Unpriced hop')}`}</p>
        ${hop.leads.length > 0 ? `<div class="small">Documented leads: ${escHtml(hop.leads.join(' · '))}</div>` : ''}
      </div>`;
    })
    .join('\n');

  const extensionsHtml = trip.extensions
    .map(
      (ext) => `<div class="gap">
        <label class="toggle-line" style="margin-top:0">
          <input type="checkbox" class="js-ext-toggle" data-ext="${escHtml(ext.id)}">
          <div>
            <strong>${escHtml(ext.title)}</strong> <span class="tag warn">${escHtml(ext.kind.replace(/_/g, ' '))}</span> <span class="tag warn">not in total</span>
            <div class="small">${escHtml(ext.transitLabel)} · <strong>Give-up:</strong> ${escHtml(ext.giveUp)}</div>
            <div class="small"><strong>Gap:</strong> ${escHtml(ext.gapReason)} (${escHtml(ext.estimatedDeltaNote)})</div>
          </div>
        </label>
      </div>`
    )
    .join('\n');

  const gapsHtml = trip.gaps
    .map(
      (gap) => `<div class="gap">
        <div class="gap-head"><strong>${escHtml(gap.title)}</strong> <span class="tag warn">${escHtml(gap.code)}</span></div>
        <p class="small">${escHtml(gap.detail)} — <em>Affected:</em> ${escHtml(gap.affectedItem)}. <em>Next step:</em> ${escHtml(gap.actionHint)}</p>
      </div>`
    )
    .join('\n');

  const payloadJson = serializeSafeJsonForScript(trip);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="data:,">
<title>${escHtml(trip.title)}</title>
<style>
${css}
</style>
</head>
<body class="robbie-page">
<a href="#main-content" class="skip-link">Skip to main content</a>
<main id="main-content" tabindex="-1" class="robbie-main">
  <!-- 1. Hero + Route Pills + Freshness Banner + Section Nav -->
  <header class="hero" id="top">
    <div class="eyebrow">Verified Trip Snapshot · ${escHtml(trip.travelers)} Travelers</div>
    <h1>${escHtml(trip.title)}</h1>
    <p class="sub">${escHtml(trip.subtitle)}</p>
    <ul class="route">
      ${trip.routePills.map((p) => `<li>${escHtml(p.stop)} <span>${escHtml(p.nightsLabel)}</span></li>`).join('')}
    </ul>
    <div class="banner">
      <strong>Freshness &amp; truth scope:</strong> ${escHtml(trip.freshnessLabel)} (checked ${escHtml(trip.checkedAt)}). ${escHtml(trip.claimDisclaimer)} Estimates and gaps are strictly excluded from totals and CSV exports.
    </div>
    <nav class="nav" aria-label="Trip sections">
      <a href="#stops">Hotels &amp; presets</a>
      <a href="#shape">Ways to shape it</a>
      <a href="#payment">Payment routing</a>
      <a href="#excursions">Excursions &amp; sights</a>
      <a href="#hops">Getting between stops</a>
      <a href="#breakdown">Breakdown &amp; CSV</a>
      <a href="#extensions">Extension scout</a>
      <a href="#gaps">Named gaps</a>
    </nav>
  </header>

  <!-- 2. Value / Mid / Luxury Presets + Stops -->
  <section class="section-block" id="stops">
    <div class="section-head">
      <div class="eyebrow">Step 1 · Stays</div>
      <h2>Choose a preset or pick per stop</h2>
      <p class="sub">Every toggle updates the sticky total bar and ledger live. Credits are capped at gross room cost.</p>
    </div>
    <div class="presets" role="group" aria-label="Trip hotel tier presets">
      <button type="button" class="preset js-preset-btn" data-preset="value" aria-pressed="${trip.defaultPreset === 'value' ? 'true' : 'false'}">
        <span class="preset-main"><span class="name">Value <span class="showing-badge">Showing</span></span><span class="note">Smart baseline, lower outlay</span></span>
        <span class="price" id="preset-price-value">--</span>
      </button>
      <button type="button" class="preset js-preset-btn" data-preset="mid" aria-pressed="${trip.defaultPreset === 'mid' ? 'true' : 'false'}">
        <span class="preset-main"><span class="name">Mid-Range <span class="showing-badge">Showing</span></span><span class="note">Premium feel without luxury markup</span></span>
        <span class="price" id="preset-price-mid">--</span>
      </button>
      <button type="button" class="preset js-preset-btn" data-preset="luxury" aria-pressed="${trip.defaultPreset === 'luxury' ? 'true' : 'false'}">
        <span class="preset-main"><span class="name">Luxury <span class="showing-badge">Showing</span></span><span class="note">Flagship hotels &amp; perks</span></span>
        <span class="price" id="preset-price-luxury">--</span>
      </button>
    </div>
    ${stopsHtml}
  </section>

  <!-- 3. Ways to Shape It -->
  <section class="section-block" id="shape">
    <div class="section-head">
      <div class="eyebrow">Step 2 · Worth Deciding</div>
      <h2>Ways to shape it</h2>
      <p class="sub">Each mode names its explicit give-up. Selecting an unpriced shape immediately relabels the total as a Partial Total and excludes unpriced nights.</p>
    </div>
    <div class="shape-grid">${shapesHtml}</div>
  </section>

  <!-- 4. Payment Routing -->
  <section class="section-block" id="payment">
    <div class="section-head">
      <div class="eyebrow">Step 3 · Generic Payment Routing</div>
      <h2>Credits &amp; points offsets</h2>
      <p class="sub">Generic user-configurable rules only. Contingent stacking or offer-specific terms are flagged and never assumed settled.</p>
    </div>
    <div class="card">
      ${paymentHtml}
      ${eraserHtml}
    </div>
  </section>

  <!-- 5. Excursions & Sights -->
  <section class="section-block" id="excursions">
    <div class="section-head">
      <div class="eyebrow">Step 4 · Experiences</div>
      <h2>Excursions &amp; sights</h2>
      <p class="sub">Anchors default on; optional add-ons default off. Every enabled excursion lists source, URL, and checked date in the CSV export.</p>
    </div>
    ${excGroups}
  </section>

  <!-- 6. Getting Between Stops -->
  <section class="section-block" id="hops">
    <div class="section-head">
      <div class="eyebrow">Step 5 · Transfers</div>
      <h2>Getting between stops</h2>
      <p class="sub">Verified fares enter the ledger; unpriced hops remain named gaps with documented leads.</p>
    </div>
    ${hopsHtml}
  </section>

  <!-- 7. Breakdown + Export Actions -->
  <section class="section-block" id="breakdown">
    <div class="section-head">
      <div class="eyebrow">Step 6 · Truth Ledger</div>
      <h2>Selected breakdown &amp; exports</h2>
      <p class="sub" id="js-breakdown-subtitle">${escHtml(initialTotals.totalLabel)}</p>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table class="ledger-table">
          <thead>
            <tr><th>Item</th><th>Status</th><th class="r">Gross USD</th><th class="r">Credits</th><th class="r">Net USD</th></tr>
          </thead>
          <tbody id="js-ledger-body"></tbody>
        </table>
      </div>
      <div class="actions">
        <button type="button" id="js-csv-btn">Download RFC-4180 CSV</button>
        <button type="button" class="secondary" id="js-copy-btn">Copy Plain Summary</button>
        <button type="button" class="secondary" id="js-print-btn">Print / Save PDF</button>
        <button type="button" class="secondary" id="js-copy-code-btn">Copy Plan Code</button>
      </div>
      <div class="plan-code-box">
        <input type="text" id="js-plan-code-input" aria-label="Lossless Plan Code" placeholder="Paste TBP1 Plan Code to restore exact selections...">
        <button type="button" class="secondary" id="js-load-code-btn">Load Plan Code</button>
      </div>
      <p id="js-export-feedback" hidden></p>
    </div>
  </section>

  <!-- 8. Extension Scout at Bottom -->
  <section class="section-block" id="extensions">
    <div class="section-head">
      <div class="eyebrow">Step 7 · Optional Ideas</div>
      <h2>Extension scout</h2>
      <p class="sub">Within-trip swaps, day trips, or contingent flight changes. Unpriced extensions are strictly kept out of verified totals.</p>
    </div>
    ${extensionsHtml}
  </section>

  <!-- 9. Named Gaps & Source Provenance -->
  <section class="section-block" id="gaps">
    <div class="section-head">
      <div class="eyebrow">Step 8 · Honesty Ledger</div>
      <h2>Named gaps &amp; quarantined items</h2>
      <p class="sub">Any estimate or missing quote is isolated here and excluded from numeric totals and CSV sum cells.</p>
    </div>
    ${gapsHtml}
    <div id="js-dynamic-quarantine"></div>
  </section>

  <footer class="robbie-footer">
    <p>Offline static snapshot generated by TripBuilderPort. Indicative prices checked ${escHtml(trip.checkedAt)}; verify live terms on provider checkout before purchasing.</p>
  </footer>
</main>

<aside class="totalbar" aria-label="Selected total bar">
  <div class="inner">
    <div class="total-live" aria-live="polite" aria-atomic="true">
      <div class="label" id="js-total-label">${escHtml(initialTotals.totalLabel)}</div>
      <div class="amount" id="js-total-amount">${escHtml(formatUsd(initialTotals.verifiedNetUsd))}</div>
    </div>
    <a href="#breakdown">Ledger ↓</a>
  </div>
</aside>

<script>
(function(){
  const TRIP = ${payloadJson};
  const VERIFIED = new Set(["live", "cached", "manual"]);
  const state = {
    preset: TRIP.defaultPreset || "value",
    selectedHotelByStop: {},
    splitByStop: {},
    selectedShapeId: (TRIP.shapes.find(function(s){return s.mode==="baseline";}) || TRIP.shapes[0] || {id:""}).id,
    eraserEnabled: false,
    enabledExcursionIds: new Set(TRIP.excursions.filter(function(e){return e.defaultEnabled;}).map(function(e){return e.id;})),
    selectedExtensionIds: new Set()
  };

  TRIP.stops.forEach(function(stop){
    state.selectedHotelByStop[stop.id] = (stop.defaultHotelByPreset && stop.defaultHotelByPreset[state.preset]) || (stop.hotels[0] ? stop.hotels[0].id : "");
    state.splitByStop[stop.id] = false;
  });

  function roundUsd(n){ return Math.round(n * 100) / 100; }
  function fmtUsd(n){
    var num = Number(n);
    var abs = Math.abs(num);
    var s = abs.toLocaleString("en-US", {
      minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
      maximumFractionDigits: 2
    });
    return num < 0 ? "−$" + s : "$" + s;
  }
  function setFeedback(msg, isError){
    var el = document.getElementById("js-export-feedback");
    if(!el) return;
    el.hidden = !msg;
    el.className = isError ? "feedback-alert" : "feedback-ok";
    el.setAttribute("role", isError ? "alert" : "status");
    el.setAttribute("aria-live", isError ? "assertive" : "polite");
    el.textContent = isError ? "⚠ " + msg : msg;
  }
  function esc(s){
    return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  }
  function csvCell(v){
    if(v === null || v === undefined) return "";
    var s = typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(2)) : String(v);
    if(typeof v === "string"){
      var t = s.replace(/^ +/, "");
      var c = t.charAt(0);
      if(c==="=" || c==="+" || c==="-" || c==="@" || c==="\t" || c==="\r" || s.charAt(0)==="\t" || s.charAt(0)==="\r"){
        s = "'" + s;
      }
    }
    if(/[",\r\n]/.test(s)) return '"' + s.replace(/"/g,'""') + '"';
    return s;
  }

  function resolveHotel(stop, hotelsMap){
    var id = hotelsMap[stop.id];
    return stop.hotels.find(function(h){return h.id===id;}) || stop.hotels[0];
  }

  function computeTotals(customHotels){
    var hotelsMap = customHotels || state.selectedHotelByStop;
    var hotelsGross = 0, hotelsCredits = 0, hopsUsd = 0, excUsd = 0, shapeDelta = 0;
    var unpriced = [], shortExcl = [], quarantined = [], ledgerRows = [];

    TRIP.stops.forEach(function(stop){
      var h = resolveHotel(stop, hotelsMap);
      if(!h){ unpriced.push(stop.city + ": no hotel"); shortExcl.push(stop.city + " hotel"); return; }
      var useSplit = Boolean(state.splitByStop[stop.id] && h.splitEligible);
      var gross = useSplit && typeof h.splitGrossUsd === "number" ? h.splitGrossUsd : h.grossUsd;
      var rawCredit = useSplit && typeof h.splitCreditUsd === "number" ? h.splitCreditUsd : h.creditUsd;
      if(!VERIFIED.has(h.provenance.truthLabel) || gross === null || !Number.isFinite(gross)){
        unpriced.push(stop.city + " hotel (" + h.name + ") excluded (" + h.provenance.truthLabel + ")");
        shortExcl.push(stop.city + " hotel");
        quarantined.push({label: stop.city + " — " + h.name, truth: h.provenance.truthLabel, reason: "Not in verified total"});
        ledgerRows.push({item: stop.city + " · " + h.name, status: "EXCLUDED (" + h.provenance.truthLabel + ")", gross: null, credit: null, net: null});
        return;
      }
      var cap = Math.max(0, Math.min(rawCredit, gross));
      hotelsGross += gross;
      hotelsCredits += cap;
      ledgerRows.push({item: stop.city + " · " + h.name + (useSplit ? " (2+2 split)" : ""), status: h.provenance.truthLabel, gross: gross, credit: cap, net: roundUsd(gross - cap)});
    });

    var activeShape = TRIP.shapes.find(function(s){return s.id === state.selectedShapeId;});
    if(activeShape && activeShape.mode !== "baseline"){
      if(activeShape.unpricedNights > 0 || !VERIFIED.has(activeShape.truthLabel) || activeShape.deltaUsd === null){
        var msg = activeShape.unpricedNights > 0 ? activeShape.title + " adds " + activeShape.unpricedNights + " unpriced night(s)" : activeShape.title + " excluded (" + activeShape.truthLabel + ")";
        unpriced.push(msg);
        var m = activeShape.title.match(/nights?\s+(.+)$/i);
        shortExcl.push(activeShape.unpricedNights > 0 ? "+" + activeShape.unpricedNights + "n " + (m ? m[1].trim() : "shape") : activeShape.title.split(":")[0].trim());
        quarantined.push({label: "Shape: " + activeShape.title, truth: activeShape.truthLabel, reason: msg});
        ledgerRows.push({item: "Shape · " + activeShape.title, status: "GAP (not in total)", gross: null, credit: null, net: null});
      } else {
        shapeDelta = activeShape.deltaUsd;
        ledgerRows.push({item: "Shape · " + activeShape.title, status: activeShape.truthLabel, gross: shapeDelta, credit: 0, net: shapeDelta});
      }
    }

    TRIP.hops.forEach(function(hop){
      if(!VERIFIED.has(hop.truthLabel) || hop.fareUsd === null){
        unpriced.push("Hop " + hop.fromCity + " -> " + hop.toCity + " (" + (hop.gapReason || hop.truthLabel) + ")");
        shortExcl.push(hop.fromCity.toLowerCase().indexOf("home") !== -1 ? "open-jaw flight" : hop.fromCity + "→" + hop.toCity);
        quarantined.push({label: "Hop: " + hop.fromCity + " -> " + hop.toCity, truth: hop.truthLabel, reason: hop.gapReason || "Unpriced"});
        ledgerRows.push({item: "Hop · " + hop.fromCity + " -> " + hop.toCity, status: "GAP (not in total)", gross: null, credit: null, net: null});
      } else {
        hopsUsd += hop.fareUsd;
        ledgerRows.push({item: "Hop · " + hop.fromCity + " -> " + hop.toCity, status: hop.truthLabel, gross: hop.fareUsd, credit: 0, net: hop.fareUsd});
      }
    });

    TRIP.excursions.forEach(function(exc){
      if(!state.enabledExcursionIds.has(exc.id)) return;
      if(!VERIFIED.has(exc.truthLabel) || exc.priceUsd === null){
        unpriced.push("Excursion " + exc.title + " (" + exc.truthLabel + ")");
        shortExcl.push(exc.city + " excursion");
        quarantined.push({label: "Excursion: " + exc.title, truth: exc.truthLabel, reason: "Excluded (" + exc.truthLabel + ")"});
        ledgerRows.push({item: "Excursion · " + exc.title, status: "EXCLUDED (" + exc.truthLabel + ")", gross: null, credit: null, net: null});
      } else {
        excUsd += exc.priceUsd;
        ledgerRows.push({item: "Excursion · " + exc.title, status: exc.truthLabel, gross: exc.priceUsd, credit: 0, net: exc.priceUsd});
      }
    });

    TRIP.extensions.forEach(function(ext){
      if(!state.selectedExtensionIds.has(ext.id)) return;
      unpriced.push("Extension " + ext.title + " (" + ext.gapReason + ")");
      shortExcl.push(ext.title.split("(")[0].trim().slice(0, 26));
      quarantined.push({label: "Extension: " + ext.title, truth: ext.truthLabel, reason: ext.gapReason});
      ledgerRows.push({item: "Extension · " + ext.title, status: "GAP (not in total)", gross: null, credit: null, net: null});
    });

    var verifiedGross = roundUsd(hotelsGross + hopsUsd + excUsd + shapeDelta);
    var preEraser = Math.max(0, roundUsd(verifiedGross - hotelsCredits));
    var eraser = state.eraserEnabled && TRIP.eraserOption ? roundUsd(Math.min(TRIP.eraserOption.maxOffsetUsd, preEraser)) : 0;
    if(eraser > 0){
      ledgerRows.push({item: TRIP.eraserOption.label, status: TRIP.eraserOption.contingent ? "contingent offset" : "offset", gross: 0, credit: eraser, net: -eraser});
    }
    var verifiedCredits = roundUsd(hotelsCredits + eraser);
    var verifiedNet = Math.max(0, roundUsd(verifiedGross - verifiedCredits));
    var isPartial = unpriced.length > 0;
    var exclSummary = shortExcl.length ? " (" + shortExcl.slice(0,2).join(", ") + (shortExcl.length > 2 ? ", +" + (shortExcl.length - 2) + " more" : "") + ")" : "";
    return {
      verifiedGross: verifiedGross,
      verifiedCredits: verifiedCredits,
      verifiedNet: verifiedNet,
      eraserApplied: eraser,
      isPartial: isPartial,
      label: isPartial ? ("Partial total · " + unpriced.length + " unpriced " + (unpriced.length === 1 ? "item" : "items") + " excluded" + exclSummary) : "Verified selected total (net after capped credits)",
      unpriced: unpriced,
      quarantined: quarantined,
      ledgerRows: ledgerRows
    };
  }

  function updatePresetPreviews(){
    ["value","mid","luxury"].forEach(function(tier){
      var map = {};
      TRIP.stops.forEach(function(s){ map[s.id] = (s.defaultHotelByPreset && s.defaultHotelByPreset[tier]) || (s.hotels[0] ? s.hotels[0].id : ""); });
      var t = computeTotals(map);
      var el = document.getElementById("preset-price-" + tier);
      if(el) el.textContent = fmtUsd(t.verifiedNet) + (t.isPartial ? " partial" : "");
    });
  }

  function render(){
    var totals = computeTotals();
    document.getElementById("js-total-amount").textContent = fmtUsd(totals.verifiedNet);
    document.getElementById("js-total-label").textContent = totals.label;
    document.getElementById("js-breakdown-subtitle").textContent = totals.label;

    var tbody = document.getElementById("js-ledger-body");
    var html = totals.ledgerRows.map(function(r){
      return "<tr><td data-label='Item'>" + esc(r.item) + "</td><td data-label='Truth'>" + esc(r.status) + "</td><td class='r' data-label='Gross'>" +
        (r.gross === null ? "—" : esc(fmtUsd(r.gross))) + "</td><td class='r' data-label='Credits'>" +
        (r.credit === null ? "—" : (r.credit > 0 ? "−" + esc(fmtUsd(r.credit)) : "$0")) + "</td><td class='r' data-label='Net USD'>" +
        (r.net === null ? "Excluded" : esc(fmtUsd(r.net))) + "</td></tr>";
    }).join("");
    html += "<tr class='total'><td colspan='2' data-label='Total'>" + esc(totals.label) + "</td><td class='r' data-label='Gross'>" + esc(fmtUsd(totals.verifiedGross)) +
      "</td><td class='r' data-label='Credits'>−" + esc(fmtUsd(totals.verifiedCredits)) + "</td><td class='r' data-label='Net USD'>" + esc(fmtUsd(totals.verifiedNet)) + "</td></tr>";
    tbody.innerHTML = html;

    var qEl = document.getElementById("js-dynamic-quarantine");
    if(totals.quarantined.length){
      qEl.innerHTML = totals.quarantined.map(function(q){
        return "<div class='gap'><div class='gap-head'><strong>" + esc(q.label) + "</strong> <span class='tag warn'>" + esc(q.truth) + " quarantined</span></div><div class='small'>" + esc(q.reason) + "</div></div>";
      }).join("");
    } else {
      qEl.innerHTML = "";
    }
    updatePresetPreviews();
  }

  function buildCsv(){
    var totals = computeTotals();
    var rows = [["Stop","Dates","Hotel","Gross USD","Credits","Note"]];
    TRIP.stops.forEach(function(stop){
      var h = resolveHotel(stop, state.selectedHotelByStop);
      var useSplit = Boolean(state.splitByStop[stop.id] && h && h.splitEligible);
      var gross = h ? (useSplit && typeof h.splitGrossUsd === "number" ? h.splitGrossUsd : h.grossUsd) : null;
      var credit = h ? (useSplit && typeof h.splitCreditUsd === "number" ? h.splitCreditUsd : h.creditUsd) : 0;
      if(!h || !VERIFIED.has(h.provenance.truthLabel) || gross === null){
        rows.push(["Gap", stop.datesLabel, h ? "Gap: " + h.name : "Gap: no hotel", "", "", "EXCLUDED (not in total)"]);
      } else {
        var cap = Math.max(0, Math.min(credit, gross));
        rows.push([stop.city, stop.datesLabel, h.name, gross, cap, "Truth: " + h.provenance.truthLabel + " | Source: " + h.provenance.source + " | Checked: " + h.provenance.checkedAt + (useSplit ? " | 2+2 split active" : "")]);
      }
    });
    TRIP.hops.forEach(function(hop){
      if(!VERIFIED.has(hop.truthLabel) || hop.fareUsd === null){
        rows.push(["Gap", hop.datesLabel, "Hop: " + hop.fromCity + " -> " + hop.toCity, "", "", "GAP (not in total): " + (hop.gapReason || "unpriced")]);
      } else {
        rows.push([hop.fromCity + " -> " + hop.toCity, hop.datesLabel, hop.mode + " transfer", hop.fareUsd, 0, "Truth: " + hop.truthLabel + " | Source: " + hop.source + " | Checked: " + hop.checkedAt]);
      }
    });
    TRIP.excursions.forEach(function(exc){
      if(!state.enabledExcursionIds.has(exc.id)) return;
      var meta = "Source: " + exc.source + " | URL: " + exc.sourceUrl + " | Checked: " + exc.checkedAt;
      if(!VERIFIED.has(exc.truthLabel) || exc.priceUsd === null){
        rows.push(["Gap", exc.city, "Excursion: " + exc.title, "", "", "EXCLUDED (not in total) | " + meta]);
      } else {
        rows.push([exc.city, "Excursion", exc.title, exc.priceUsd, 0, "Truth: " + exc.truthLabel + " | " + meta]);
      }
    });
    var shape = TRIP.shapes.find(function(s){ return s.id === state.selectedShapeId; });
    if(shape){
      if(shape.unpricedNights > 0 || !VERIFIED.has(shape.truthLabel) || shape.deltaUsd === null){
        rows.push(["Gap", "Shape", "Shape: " + shape.title, "", "", "UNPRICED (" + shape.unpricedNights + "n excluded; Partial Total) | Give-up: " + shape.giveUp]);
      } else if(shape.deltaUsd !== 0){
        rows.push(["Shape", TRIP.checkedAt, shape.title, shape.deltaUsd, 0, "Truth: " + shape.truthLabel + " | Give-up: " + shape.giveUp]);
      }
    }
    if(state.eraserEnabled && TRIP.eraserOption && totals.eraserApplied > 0){
      rows.push(["Payment", TRIP.checkedAt, TRIP.eraserOption.label, 0, totals.eraserApplied, "Contingent eraser offset | " + TRIP.eraserOption.note]);
    }
    TRIP.extensions.forEach(function(ext){
      if(!state.selectedExtensionIds.has(ext.id)) return;
      rows.push(["Gap", "Extension", "Extension: " + ext.title, "", "", "UNPRICED (not in total) | Give-up: " + ext.giveUp + " | Gap: " + ext.gapReason]);
    });
    TRIP.gaps.forEach(function(g){
      rows.push(["Gap", g.code, g.title, "", "", "GAP (not in total): " + g.detail]);
    });
    rows.push([totals.isPartial ? "PARTIAL TOTAL (gaps excluded)" : "VERIFIED TOTAL", TRIP.checkedAt, "Net USD: " + totals.verifiedNet, totals.verifiedGross, totals.verifiedCredits, totals.label]);
    return rows.map(function(r){ return r.map(csvCell).join(","); }).join("\r\n") + "\r\n";
  }

  document.querySelectorAll(".js-preset-btn").forEach(function(btn){
    btn.addEventListener("click", function(){
      var tier = btn.getAttribute("data-preset");
      state.preset = tier;
      document.querySelectorAll(".js-preset-btn").forEach(function(b){ b.setAttribute("aria-pressed", String(b === btn)); });
      TRIP.stops.forEach(function(stop){
        var pick = (stop.defaultHotelByPreset && stop.defaultHotelByPreset[tier]) || (stop.hotels[0] ? stop.hotels[0].id : "");
        state.selectedHotelByStop[stop.id] = pick;
        var radio = document.querySelector('input[name="hotel-' + stop.id + '"][value="' + pick + '"]');
        if(radio) radio.checked = true;
      });
      render();
    });
  });

  document.querySelectorAll('label.hotel input[type="radio"]').forEach(function(inp){
    inp.addEventListener("change", function(){
      var stopId = inp.closest("label.hotel").getAttribute("data-stop");
      state.selectedHotelByStop[stopId] = inp.value;
      render();
    });
  });

  function setSplit(stopId, on){
    state.splitByStop[stopId] = Boolean(on);
    var offBtn = document.querySelector('.js-split-off[data-stop="' + stopId + '"]');
    var onBtn = document.querySelector('.js-split-on[data-stop="' + stopId + '"]');
    var togBtn = document.querySelector('.js-split-btn[data-stop="' + stopId + '"]');
    if(offBtn) offBtn.setAttribute("aria-pressed", String(!state.splitByStop[stopId]));
    if(onBtn) onBtn.setAttribute("aria-pressed", String(state.splitByStop[stopId]));
    if(togBtn){
      togBtn.setAttribute("aria-pressed", String(state.splitByStop[stopId]));
      togBtn.textContent = state.splitByStop[stopId] ? "Split ON" : "Split OFF";
    }
    render();
  }
  document.querySelectorAll(".js-split-off").forEach(function(btn){
    btn.addEventListener("click", function(){ setSplit(btn.getAttribute("data-stop"), false); });
  });
  document.querySelectorAll(".js-split-on").forEach(function(btn){
    btn.addEventListener("click", function(){ setSplit(btn.getAttribute("data-stop"), true); });
  });
  document.querySelectorAll(".js-split-btn").forEach(function(btn){
    btn.addEventListener("click", function(){
      var stopId = btn.getAttribute("data-stop");
      setSplit(stopId, !state.splitByStop[stopId]);
    });
  });

  document.querySelectorAll(".js-shape-btn").forEach(function(btn){
    btn.addEventListener("click", function(){
      state.selectedShapeId = btn.getAttribute("data-shape");
      document.querySelectorAll(".js-shape-btn").forEach(function(b){ b.setAttribute("aria-pressed", String(b === btn)); });
      render();
    });
  });

  var eraserEl = document.getElementById("js-eraser-toggle");
  if(eraserEl){
    eraserEl.addEventListener("change", function(){
      state.eraserEnabled = eraserEl.checked;
      render();
    });
  }

  document.querySelectorAll(".js-exc-btn").forEach(function(btn){
    btn.addEventListener("click", function(){
      var id = btn.getAttribute("data-exc");
      if(state.enabledExcursionIds.has(id)){
        state.enabledExcursionIds.delete(id);
        btn.setAttribute("aria-pressed", "false");
        btn.querySelector(".state").textContent = "Off";
      } else {
        state.enabledExcursionIds.add(id);
        btn.setAttribute("aria-pressed", "true");
        btn.querySelector(".state").textContent = "✓ On";
      }
      render();
    });
  });

  document.querySelectorAll(".js-ext-toggle").forEach(function(inp){
    inp.addEventListener("change", function(){
      var id = inp.getAttribute("data-ext");
      if(inp.checked) state.selectedExtensionIds.add(id);
      else state.selectedExtensionIds.delete(id);
      render();
    });
  });

  document.getElementById("js-csv-btn").addEventListener("click", function(){
    var csv = buildCsv();
    var blob = new Blob([csv], {type: "text/csv;charset=utf-8"});
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = (TRIP.id || "trip-plan") + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setFeedback("Downloaded RFC-4180 CSV with gaps quarantined.", false);
  });

  document.getElementById("js-copy-btn").addEventListener("click", function(){
    var t = computeTotals();
    var text = TRIP.title + "\\n" + t.label + ": " + fmtUsd(t.verifiedNet) + " (Gross " + fmtUsd(t.verifiedGross) + ", Credits -" + fmtUsd(t.verifiedCredits) + ")\\nChecked: " + TRIP.checkedAt;
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(function(){
        setFeedback("Copied plain summary to clipboard.", false);
      });
    } else {
      setFeedback(text, false);
    }
  });

  document.getElementById("js-print-btn").addEventListener("click", function(){ window.print(); });
  document.getElementById("js-copy-code-btn").addEventListener("click", function(){
    var snap = {
      v: 1,
      kind: "robbie",
      payload: {
        preset: state.preset,
        selectedHotelByStop: state.selectedHotelByStop,
        splitByStop: state.splitByStop,
        selectedShapeId: state.selectedShapeId,
        eraserEnabled: state.eraserEnabled,
        enabledExcursionIds: Array.from(state.enabledExcursionIds),
        selectedExtensionIds: Array.from(state.selectedExtensionIds)
      }
    };
    var code = "TBP1." + btoa(unescape(encodeURIComponent(JSON.stringify(snap)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
    var inp = document.getElementById("js-plan-code-input");
    if(inp) inp.value = code;
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(code).then(function(){
        setFeedback("Copied lossless Plan Code to clipboard.", false);
      });
    } else {
      setFeedback("Generated lossless Plan Code.", false);
    }
  });
  document.getElementById("js-load-code-btn").addEventListener("click", function(){
    var raw = (document.getElementById("js-plan-code-input").value || "").trim();
    if(!raw.startsWith("TBP1.")){ setFeedback("Invalid Plan Code — please paste a valid TBP1 code.", true); return; }
    try {
      var b64 = raw.slice(5).replace(/-/g,"+").replace(/_/g,"/");
      while(b64.length % 4) b64 += "=";
      var env = JSON.parse(decodeURIComponent(escape(atob(b64))));
      if(!env || env.v !== 1 || env.kind !== "robbie" || !env.payload) throw new Error("bad");
      var p = env.payload;
      state.preset = p.preset || state.preset;
      state.selectedHotelByStop = p.selectedHotelByStop || state.selectedHotelByStop;
      state.splitByStop = p.splitByStop || state.splitByStop;
      state.selectedShapeId = p.selectedShapeId || state.selectedShapeId;
      state.eraserEnabled = Boolean(p.eraserEnabled);
      state.enabledExcursionIds = new Set(p.enabledExcursionIds || []);
      state.selectedExtensionIds = new Set(p.selectedExtensionIds || []);
      // Sync DOM controls with loaded plan code state
      document.querySelectorAll(".js-preset-btn").forEach(function(b){
        b.setAttribute("aria-pressed", String(b.getAttribute("data-preset") === state.preset));
      });
      TRIP.stops.forEach(function(stop){
        var pick = state.selectedHotelByStop[stop.id];
        if(pick){
          var radio = document.querySelector('input[name="hotel-' + stop.id + '"][value="' + pick + '"]');
          if(radio) radio.checked = true;
        }
        var on = Boolean(state.splitByStop[stop.id]);
        var offBtn = document.querySelector('.js-split-off[data-stop="' + stop.id + '"]');
        var onBtn = document.querySelector('.js-split-on[data-stop="' + stop.id + '"]');
        var togBtn = document.querySelector('.js-split-btn[data-stop="' + stop.id + '"]');
        if(offBtn) offBtn.setAttribute("aria-pressed", String(!on));
        if(onBtn) onBtn.setAttribute("aria-pressed", String(on));
        if(togBtn){ togBtn.setAttribute("aria-pressed", String(on)); togBtn.textContent = on ? "Split ON" : "Split OFF"; }
      });
      document.querySelectorAll(".js-shape-btn").forEach(function(b){
        b.setAttribute("aria-pressed", String(b.getAttribute("data-shape") === state.selectedShapeId));
      });
      if(eraserEl) eraserEl.checked = state.eraserEnabled;
      document.querySelectorAll(".js-exc-btn").forEach(function(btn){
        var id = btn.getAttribute("data-exc");
        var active = state.enabledExcursionIds.has(id);
        btn.setAttribute("aria-pressed", String(active));
        var st = btn.querySelector(".state");
        if(st) st.textContent = active ? "✓ On" : "Off";
      });
      document.querySelectorAll(".js-ext-toggle").forEach(function(inp){
        inp.checked = state.selectedExtensionIds.has(inp.getAttribute("data-ext"));
      });
      render();
      setFeedback("Loaded Plan Code losslessly.", false);
    } catch(e){
      setFeedback("Invalid Plan Code — please paste a valid TBP1 code.", true);
    }
  });
  render();
})();
</script>
</body>
</html>
`;
}

/**
 * Renders a 100% self-contained, offline-working single-file HTML snapshot
 * of the Five Cities / 110 Destinations Summer 2027 grid.
 */
export function renderOfflineGridHtml(
  destinations: DestinationGridCard[],
  cssText?: string
): string {
  const css = cssText && cssText.trim().length > 0 ? cssText : FALLBACK_FIVE_CITIES_CSS;
  const alignedCount = destinations.filter((d) => d.alignedHeadlineUsd !== null).length;
  const totalCount = destinations.length;
  const payloadJson = serializeSafeJsonForScript(destinations);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="data:,">
<title>Summer 2027 Destinations Grid — ${alignedCount}/${totalCount} Same-Date Aligned</title>
<style>
${css}
</style>
</head>
<body class="five-cities-page">
<a href="#main-content" class="skip-link">Skip to main content</a>
<main id="main-content" tabindex="-1" class="fc-wrap">
  <header class="fc-hero">
    <div class="fc-kicker">Summer 2027 · Truth-Labeled Explorer</div>
    <h1>${totalCount} Destinations, Honest Same-Date Totals</h1>
    <p class="fc-lede">Headline totals appear strictly where a checked flight and a checked hotel align on the exact same sampled departure date (${alignedCount}/${totalCount}). Unaligned cities name their gap instead of inventing a sum.</p>
    <hr class="motif" aria-hidden="true">
  </header>

  <section class="fc-truth-note" aria-label="Truth methodology">
    <strong>Truth discipline:</strong> Sampled across 6 summer 2027 departures (Jun 1, Jun 15, Jun 29, Jul 13, Jul 27, Aug 10). Only same-date flight + hotel pairs receive a headline total. Other destinations list their individual checked components and explicit gap reason (not in total). Indicative snapshot only — fares move and checkout terms are not verified.
  </section>

  <section class="fc-controls" aria-label="Filters and stay length">
    <div class="fc-search-row">
      <input id="js-search" class="fc-search" type="search" placeholder="Search city, country, or region..." aria-label="Search destinations">
    </div>
    <div class="fc-chips" id="js-region-chips" role="group" aria-label="Region filters">
      <button type="button" class="fc-chip" data-region="ALL" aria-pressed="true">All regions</button>
      <button type="button" class="fc-chip" data-region="Europe" aria-pressed="false">Europe</button>
      <button type="button" class="fc-chip" data-region="Asia" aria-pressed="false">Asia</button>
      <button type="button" class="fc-chip" data-region="Americas" aria-pressed="false">Americas</button>
      <button type="button" class="fc-chip" data-region="Middle East &amp; Africa" aria-pressed="false">Middle East &amp; Africa</button>
      <button type="button" class="fc-chip" data-region="Oceania" aria-pressed="false">Oceania</button>
      <button type="button" class="fc-chip" id="js-aligned-only" aria-pressed="false">Aligned totals only (${alignedCount})</button>
    </div>
    <div class="fc-nights-bar">
      <div class="fc-nights-group" role="group" aria-label="Stay length toggle">
        <span><strong>Stay length:</strong></span>
        <button type="button" class="js-night-btn" data-nights="5" aria-pressed="true">5 nights (sampled)</button>
        <button type="button" class="js-night-btn" data-nights="7" aria-pressed="false">7 nights</button>
        <button type="button" class="js-night-btn" data-nights="10" aria-pressed="false">10 nights</button>
        <button type="button" class="js-night-btn" data-nights="14" aria-pressed="false">14 nights</button>
      </div>
      <div class="fc-meta-count" id="js-live-count" aria-live="polite" aria-atomic="true">${totalCount} shown · ${alignedCount} aligned</div>
    </div>
    <div class="fc-dates-strip" aria-label="Sampled departure dates">
      <span>Sampled dates:</span>
      <span class="fc-date-pill">Jun 1, 2027</span>
      <span class="fc-date-pill">Jun 15, 2027</span>
      <span class="fc-date-pill">Jun 29, 2027</span>
      <span class="fc-date-pill">Jul 13, 2027</span>
      <span class="fc-date-pill">Jul 27, 2027</span>
      <span class="fc-date-pill">Aug 10, 2027</span>
    </div>
    <div class="fc-extrap-banner" id="js-extrap-banner" hidden>
      <strong>Hotel-nightly extrapolation:</strong> Computed via exact formula <code>2 * sampled_flight_pp + nights * cached_hotel_nightly</code> from the 5-night sampled baseline. Longer stays (7 / 10 / 14 nights) are labeled hotel-nightly extrapolation — never mixed into direct 5-night live quotes.
    </div>
  </section>

  <section class="fc-grid" id="js-grid" aria-label="Destinations list"></section>
</main>

<div class="fc-sheet-backdrop" id="js-sheet" hidden>
  <div class="fc-sheet" role="dialog" aria-modal="true" aria-labelledby="js-sheet-title">
    <div class="fc-sheet-bar">
      <button type="button" class="fc-sheet-close" id="js-sheet-close" aria-label="Close city detail">Close</button>
    </div>
    <div class="fc-sheet-head">
      <div class="fc-kicker" id="js-sheet-region"></div>
      <h2 id="js-sheet-title"></h2>
      <p class="fc-lede" id="js-sheet-sensory"></p>
      <hr class="motif" aria-hidden="true">
    </div>
    <div id="js-sheet-body"></div>
  </div>
</div>

<aside class="fc-sticky" aria-label="Grid truth summary">
  <div class="fc-sticky-inner">
    <span id="js-sticky-summary" aria-live="polite" aria-atomic="true">${alignedCount}/${totalCount} aligned headline totals · Unaligned cities show named gaps</span>
    <span>Baseline: 5n summer 2027</span>
  </div>
</aside>

<script>
(function(){
  const DESTINATIONS = ${payloadJson};
  var state = { query: "", region: "ALL", alignedOnly: false, nights: 5 };
  var lastSheetTrigger = null;

  function esc(s){
    return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  }
  function fmtUsd(n){
    return "$" + Math.round(n).toLocaleString("en-US");
  }
  function calcDisplayPrice(d){
    if(d.alignedHeadlineUsd === null) return null;
    if(state.nights === 5) return d.alignedHeadlineUsd;
    var flightPp = typeof d.sampledFlightPp === "number" ? d.sampledFlightPp : (d.flightUsd !== null ? d.flightUsd / 2 : null);
    var hotelNightly = typeof d.cachedHotelNightly === "number" ? d.cachedHotelNightly : (d.hotel5nUsd !== null ? d.hotel5nUsd / 5 : null);
    if(flightPp === null || hotelNightly === null) return null;
    return Math.round(2 * flightPp + state.nights * hotelNightly);
  }

  function closeSheet(){
    var sheet = document.getElementById("js-sheet");
    if(!sheet || sheet.hidden) return;
    sheet.hidden = true;
    if(lastSheetTrigger && lastSheetTrigger.isConnected){ lastSheetTrigger.focus(); }
  }

  function openSheet(d, triggerEl){
    lastSheetTrigger = triggerEl || document.activeElement;
    var price = calcDisplayPrice(d);
    document.getElementById("js-sheet-region").textContent = d.region + " · " + d.country;
    document.getElementById("js-sheet-title").textContent = d.city;
    document.getElementById("js-sheet-sensory").textContent = d.sensoryLine;
    var body = "";
    if(price !== null){
      body += "<p><strong>" + (state.nights === 5 ? "Aligned 5n headline total: " : "Extrapolated " + state.nights + "n total (from 5n baseline): ") + esc(fmtUsd(price)) + "</strong> · Departure " + esc(d.alignedDate) + " (" + esc(d.truthLabel) + ")</p>";
    } else {
      body += "<p style='color:var(--warn)'><strong>Named Gap (excluded — no aligned headline total):</strong> " + esc(d.gapReason || "Flight and hotel dates do not align on the same sampled departure.") + "</p>";
    }
    body += "<table class='fc-ledger'><thead><tr><th>Component</th><th>Date / Source</th><th class='num'>Amount</th></tr></thead><tbody>";
    body += "<tr><td>Flight (roundtrip)</td><td>" + esc(d.flightDate || "Unchecked") + " · " + esc(d.flightSource) + "</td><td class='num'>" + (d.flightUsd !== null ? esc(fmtUsd(d.flightUsd)) : "Gap") + "</td></tr>";
    body += "<tr><td>Hotel (" + state.nights + "n" + (state.nights > 5 ? " extrapolated" : " sampled") + ")</td><td>" + esc(d.hotelDate || "Unchecked") + " · " + esc(d.hotelSource) + "</td><td class='num'>" + (d.hotel5nUsd !== null ? esc(fmtUsd(Math.round((d.hotel5nUsd / 5) * state.nights))) : "Gap") + "</td></tr>";
    body += "</tbody></table>";
    body += "<p style='margin-top:12px;font-size:13px;color:var(--mut)'><strong>Best season:</strong> " + esc(d.bestSeason) + "<br><strong>Checked:</strong> " + esc(d.checkedAt) + "<br><strong>Nearby corridors:</strong> " + esc((d.nearbyCorridors || []).join(", ") || "Standalone gateway") + "</p>";
    document.getElementById("js-sheet-body").innerHTML = body;
    document.getElementById("js-sheet").hidden = false;
    document.getElementById("js-sheet-close").focus();
  }

  function render(){
    var q = state.query.trim().toLowerCase();
    var filtered = DESTINATIONS.filter(function(d){
      if(state.region !== "ALL" && d.region !== state.region) return false;
      if(state.alignedOnly && d.alignedHeadlineUsd === null) return false;
      if(q && !(d.city + " " + d.country + " " + d.region + " " + d.sensoryLine).toLowerCase().includes(q)) return false;
      return true;
    });

    var alignedVisible = filtered.filter(function(d){ return d.alignedHeadlineUsd !== null; }).length;
    document.getElementById("js-live-count").textContent = filtered.length + " shown · " + alignedVisible + " aligned";
    document.getElementById("js-extrap-banner").hidden = state.nights === 5;
    document.getElementById("js-sticky-summary").textContent =
      alignedVisible + "/" + filtered.length + " shown have same-date aligned totals · " +
      (filtered.length - alignedVisible) + " named gaps excluded";

    var grid = document.getElementById("js-grid");
    if(filtered.length === 0){
      grid.style.display = "block";
      grid.innerHTML = "<div class='fc-empty-state' role='status'><h3>No destinations match these filters</h3><p>Reset your search or region filters to view all " + DESTINATIONS.length + " destinations.</p><button type='button' class='fc-btn-primary' id='js-reset-filters'>Reset all filters</button></div>";
      var resetBtn = document.getElementById("js-reset-filters");
      if(resetBtn){
        resetBtn.addEventListener("click", function(){
          state.query = ""; state.region = "ALL"; state.alignedOnly = false;
          document.getElementById("js-search").value = "";
          document.querySelectorAll("#js-region-chips .fc-chip[data-region]").forEach(function(b){ b.setAttribute("aria-pressed", String(b.getAttribute("data-region") === "ALL")); });
          document.getElementById("js-aligned-only").setAttribute("aria-pressed", "false");
          render();
          document.getElementById("js-search").focus();
        });
      }
      return;
    }
    grid.style.display = "";
    grid.innerHTML = filtered.map(function(d){
      var price = calcDisplayPrice(d);
      var priceHtml = price !== null
        ? "<div class='fc-price-big'>" + esc(fmtUsd(price)) + "</div><div class='fc-price-sub'>" + esc(d.alignedDate) + (state.nights > 5 ? " · extrap." : " · 5n") + "</div>"
        : "<div class='fc-price-gap'>Named gap</div><div class='fc-price-sub'>" + esc(d.gapCode || "UNALIGNED") + "</div>";
      var badgeHtml = price !== null
        ? "<span class='fc-badge aligned'>" + (state.nights === 5 ? "Aligned · " + esc(d.truthLabel) : "Hotel-nightly extrapolation (" + state.nights + "n)") + "</span>"
        : "<span class='fc-badge gap'>Excluded · " + esc(d.gapCode || "GAP") + "</span>";
      return "<button type='button' class='fc-card' data-id='" + esc(d.id) + "'>" +
        "<div class='fc-card-top'><div class='fc-card-title'><div class='fc-city-name'>" + esc(d.city) + "</div><div class='fc-city-sub'>" + esc(d.country) + " · " + esc(d.region) + "</div></div>" +
        "<div class='fc-price-col'>" + priceHtml + "</div></div>" +
        "<p class='fc-sensory'>" + esc(d.sensoryLine) + "</p>" +
        "<div class='fc-badges'>" + badgeHtml + "<span class='fc-badge'>" + esc(d.bestSeason) + "</span></div>" +
      "</button>";
    }).join("");

    grid.querySelectorAll(".fc-card").forEach(function(card){
      card.addEventListener("click", function(){
        var id = card.getAttribute("data-id");
        var found = DESTINATIONS.find(function(x){ return x.id === id; });
        if(found) openSheet(found, card);
      });
    });
  }

  document.getElementById("js-search").addEventListener("input", function(e){
    state.query = e.target.value;
    render();
  });
  document.querySelectorAll("#js-region-chips .fc-chip[data-region]").forEach(function(btn){
    btn.addEventListener("click", function(){
      state.region = btn.getAttribute("data-region");
      document.querySelectorAll("#js-region-chips .fc-chip[data-region]").forEach(function(b){ b.setAttribute("aria-pressed", String(b === btn)); });
      render();
    });
  });
  document.getElementById("js-aligned-only").addEventListener("click", function(e){
    state.alignedOnly = !state.alignedOnly;
    e.currentTarget.setAttribute("aria-pressed", String(state.alignedOnly));
    render();
  });
  document.querySelectorAll(".js-night-btn").forEach(function(btn){
    btn.addEventListener("click", function(){
      state.nights = Number(btn.getAttribute("data-nights"));
      document.querySelectorAll(".js-night-btn").forEach(function(b){ b.setAttribute("aria-pressed", String(b === btn)); });
      render();
    });
  });
  document.getElementById("js-sheet-close").addEventListener("click", closeSheet);
  document.getElementById("js-sheet").addEventListener("click", function(e){
    if(e.target.id === "js-sheet") closeSheet();
  });
  document.addEventListener("keydown", function(e){
    if(e.key === "Escape") closeSheet();
  });

  render();
})();
</script>
</body>
</html>
`;
}
