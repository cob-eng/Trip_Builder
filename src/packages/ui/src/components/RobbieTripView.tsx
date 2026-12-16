'use client';

import React, { useMemo, useState } from 'react';
import type {
  DestinationSpritePhoto,
  PresetTier,
  RobbieTripModel,
  TripSelectionState,
} from '../types.js';
import {
  applyPresetSelection,
  computeTripTotals,
  createDefaultSelection,
  exportPlanCsv,
  formatSignedUsd,
  formatUsd,
  isVerifiedTruthLabel,
  resolveSelectedHotel,
} from '../exporters/csv-export.js';
import { exportPlainSummary } from '../exporters/summary-export.js';
import {
  decodePlanCode,
  encodePlanCode,
  isNonWikipediaBookingUrl,
  isYoutubeOnlyUrl,
} from '../exporters/plan-code.js';
import {
  isLocalOfflinePhoto,
  renderOfflineRobbieHtml,
  safeUrl,
} from '../exporters/static-html.js';

export interface RobbieTripViewProps {
  trip: RobbieTripModel;
  offlineCssText?: string | undefined;
  showDevDisclaimers?: boolean | undefined;
  embedded?: boolean | undefined;
  dataFreshnessNote?: string | undefined;
  onEditPreferences?: (() => void) | undefined;
  topExtraSlot?: React.ReactNode | undefined;
}

function renderRobbieSpritePhoto(
  photo: DestinationSpritePhoto,
  className: string
): React.JSX.Element {
  const spritePosPct =
    photo.count > 1 ? (photo.pos / (photo.count - 1)) * 100 : 0;
  return (
    <span
      className={className}
      role="img"
      aria-label={photo.alt}
      style={{
        backgroundImage: `url(${photo.spriteUrl})`,
        backgroundSize: `${photo.count * 100}% auto`,
        backgroundPosition: `${spritePosPct}% 50%`,
      }}
    />
  );
}

export function RobbieTripView({
  trip,
  offlineCssText,
  showDevDisclaimers,
  embedded = false,
  dataFreshnessNote,
  onEditPreferences,
  topExtraSlot,
}: RobbieTripViewProps): React.JSX.Element {
  const showDev =
    showDevDisclaimers ??
    (process.env.NEXT_PUBLIC_SHOW_DEV_DISCLAIMERS === 'true' ||
      process.env.NODE_ENV !== 'production');
  const [selection, setSelection] = useState<TripSelectionState>(() =>
    createDefaultSelection(trip)
  );
  const [exportFeedback, setExportFeedback] = useState<string>('');
  const [exportFeedbackKind, setExportFeedbackKind] = useState<
    'status' | 'error'
  >('status');
  const [planCodeInput, setPlanCodeInput] = useState<string>('');

  const totals = useMemo(
    () => computeTripTotals(trip, selection),
    [trip, selection]
  );

  const presetPreviews = useMemo(() => {
    const tiers: PresetTier[] = ['value', 'mid', 'luxury'];
    const result: Record<PresetTier, { net: number; isPartial: boolean }> = {
      value: { net: 0, isPartial: false },
      mid: { net: 0, isPartial: false },
      luxury: { net: 0, isPartial: false },
    };
    for (const tier of tiers) {
      const previewSel = applyPresetSelection(trip, tier, selection);
      const previewTotals = computeTripTotals(trip, previewSel);
      result[tier] = {
        net: previewTotals.verifiedNetUsd,
        isPartial: previewTotals.isPartialTotal,
      };
    }
    return result;
  }, [trip, selection]);

  function handlePresetChange(preset: PresetTier): void {
    setSelection((prev) => applyPresetSelection(trip, preset, prev));
  }

  function handleHotelPick(stopId: string, hotelId: string): void {
    setSelection((prev) => ({
      ...prev,
      selectedHotelByStop: {
        ...prev.selectedHotelByStop,
        [stopId]: hotelId,
      },
    }));
  }

  function handleSplitToggle(stopId: string): void {
    setSelection((prev) => ({
      ...prev,
      splitByStop: {
        ...prev.splitByStop,
        [stopId]: !prev.splitByStop[stopId],
      },
    }));
  }

  function handleShapeSelect(shapeId: string): void {
    setSelection((prev) => ({ ...prev, selectedShapeId: shapeId }));
  }

  function handleExcursionToggle(excId: string): void {
    setSelection((prev) => {
      const exists = prev.enabledExcursionIds.includes(excId);
      return {
        ...prev,
        enabledExcursionIds: exists
          ? prev.enabledExcursionIds.filter((id) => id !== excId)
          : [...prev.enabledExcursionIds, excId],
      };
    });
  }

  function handleExtensionToggle(extId: string): void {
    setSelection((prev) => {
      const exists = prev.selectedExtensionIds.includes(extId);
      return {
        ...prev,
        selectedExtensionIds: exists
          ? prev.selectedExtensionIds.filter((id) => id !== extId)
          : [...prev.selectedExtensionIds, extId],
      };
    });
  }

  function triggerDownload(
    filename: string,
    content: string,
    mimeType: string
  ): void {
    if (typeof window === 'undefined') return;
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleDownloadCsv(): void {
    const csv = exportPlanCsv(trip, selection);
    triggerDownload(`${trip.id}.csv`, csv, 'text/csv;charset=utf-8');
    setExportFeedbackKind('status');
    setExportFeedback(
      'Downloaded RFC-4180 CSV with gaps & estimates strictly quarantined.'
    );
  }

  async function handleCopySummary(): Promise<void> {
    const summary = exportPlainSummary(trip, selection);
    setExportFeedbackKind('status');
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      navigator.clipboard.writeText
    ) {
      try {
        await navigator.clipboard.writeText(summary);
        setExportFeedback('Copied plain-text summary to clipboard.');
        return;
      } catch {
        // Fallback notice below
      }
    }
    setExportFeedback('Summary prepared (clipboard unavailable in this context).');
  }

  function handleDownloadOfflineHtml(): void {
    const html = renderOfflineRobbieHtml(trip, offlineCssText);
    triggerDownload(
      `${trip.id}-offline.html`,
      html,
      'text/html;charset=utf-8'
    );
    setExportFeedbackKind('status');
    setExportFeedback(
      'Exported self-contained offline HTML snapshot (zero external dependencies).'
    );
  }

  function handlePrint(): void {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  async function handleCopyPlanCode(): Promise<void> {
    const code = encodePlanCode('robbie', selection);
    setPlanCodeInput(code);
    setExportFeedbackKind('status');
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      navigator.clipboard.writeText
    ) {
      try {
        await navigator.clipboard.writeText(code);
        setExportFeedback('Copied lossless Plan Code to clipboard.');
        return;
      } catch {
        // Fallback notice
      }
    }
    setExportFeedback('Generated lossless Plan Code below.');
  }

  function handleLoadPlanCode(): void {
    const decoded = decodePlanCode<TripSelectionState>(planCodeInput, 'robbie');
    if (!decoded) {
      setExportFeedbackKind('error');
      setExportFeedback('Invalid Plan Code — please paste a valid TBP1 code.');
      return;
    }
    setSelection(decoded.payload);
    setExportFeedbackKind('status');
    setExportFeedback('Loaded Plan Code losslessly.');
  }

  const reportBody = (
    <>
        {/* 1. Hero + route pills + freshness banner + section nav */}
        <header className="hero" id="top">
          <div className="eyebrow">
            {embedded ? 'Live & Cached Trip Report' : 'Verified Trip Snapshot'} ·{' '}
            {trip.travelers} Traveler{trip.travelers === 1 ? '' : 's'}
          </div>
          <h1>{trip.title}</h1>
          <p className="sub">{trip.subtitle}</p>
          {onEditPreferences ? (
            <div className="hero-actions">
              <button
                type="button"
                className="robbie-pill-btn"
                onClick={onEditPreferences}
              >
                ← Edit trip prompt &amp; preferences
              </button>
            </div>
          ) : null}
          {isLocalOfflinePhoto(trip.heroPhotoPath) ? (
            <figure className="hero-photo-fig">
              <img
                className="hero-photo"
                src={trip.heroPhotoPath}
                alt={trip.heroPhotoAlt ?? trip.title}
                width={trip.heroPhotoWidth ?? 960}
                height={trip.heroPhotoHeight ?? 540}
                decoding="async"
              />
              {trip.heroPhotoCaption ? (
                <figcaption className="photo-caption">
                  <span>{trip.heroPhotoCaption}</span>
                  {trip.heroPhotoAttribution ? (
                    <span className="photo-credit">
                      {trip.heroPhotoAttribution}
                    </span>
                  ) : null}
                </figcaption>
              ) : null}
            </figure>
          ) : null}
          <ul className="route">
            {trip.routePills.map((pill) => (
              <li key={`${pill.stop}-${pill.nightsLabel}`}>
                {pill.stop} <span>{pill.nightsLabel}</span>
              </li>
            ))}
          </ul>
          <div className="banner">
            {showDev ? (
              <>
                <strong>Freshness &amp; truth scope:</strong>{' '}
                {dataFreshnessNote ?? trip.freshnessLabel} (checked{' '}
                {trip.checkedAt}). {trip.claimDisclaimer} Estimates and named
                gaps are quarantined out of verified totals and CSV exports.
              </>
            ) : (
              <>
                <strong>
                  {dataFreshnessNote ?? `Prices checked ${trip.checkedAt}`}
                </strong>{' '}
                · Checked {trip.checkedAt} · Re-check live before booking.
              </>
            )}
          </div>
          <nav className="nav" aria-label="Trip report sections">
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

        {topExtraSlot ?? null}

        {/* 2. Value / Mid / Luxury presets + stops with hotel picks & 2+2 split toggles */}
        <section className="section-block" id="stops">
          <div className="section-head">
            <div className="eyebrow">Step 1 · Stays</div>
            <h2>Value, Mid-Range, or Luxury — or pick per stop</h2>
            <p className="sub">
              Every toggle recalculates the sticky total bar and truth ledger
              live. Credits are capped cleanly at room gross.
            </p>
          </div>
          <div
            className="presets"
            role="group"
            aria-label="Trip hotel tier presets"
          >
            {(
              [
                ['value', 'Low Cost (Value)', 'Smart baseline, lower cash outlay'],
                [
                  'mid',
                  'Mid-Range',
                  'Premium feel without flagship luxury markup',
                ],
                ['luxury', 'High Cost (Luxury)', 'Flagship properties & resort perks'],
              ] as const
            ).map(([tier, label, note]) => (
              <button
                key={tier}
                type="button"
                className="preset"
                aria-pressed={selection.preset === tier}
                onClick={() => handlePresetChange(tier)}
              >
                <span className="preset-main">
                  <span className="name">
                    {label}
                    <span className="showing-badge">Showing</span>
                  </span>
                  <span className="note">{note}</span>
                </span>
                <span className="price">
                  {formatUsd(presetPreviews[tier].net)}
                  {presetPreviews[tier].isPartial ? ' partial' : ''}
                </span>
              </button>
            ))}
          </div>

          {trip.stops.map((stop) => {
            const activeHotelId = selection.selectedHotelByStop[stop.id] ?? '';
            const splitActive = Boolean(selection.splitByStop[stop.id]);
            const hasSplitEligible = stop.hotels.some((h) => h.splitEligible);

            return (
              <section
                className="stop"
                id={`stop-${stop.id}`}
                key={stop.id}
              >
                <div className="stop-head">
                  <div className="eyebrow">{stop.country}</div>
                  <h2>{stop.city}</h2>
                  <div className="dates">
                    {stop.datesLabel} · {stop.nights} nights
                  </div>
                </div>
                {isLocalOfflinePhoto(stop.localPhotoPath) ? (
                  <figure className="stop-photo-fig">
                    <img
                      className="stop-photo"
                      src={stop.localPhotoPath}
                      alt={stop.localPhotoAlt ?? `${stop.city}, ${stop.country}`}
                      width={stop.localPhotoWidth ?? 800}
                      height={stop.localPhotoHeight ?? 600}
                      loading="lazy"
                      decoding="async"
                    />
                    {stop.localPhotoCaption ? (
                      <figcaption className="photo-caption">
                        <span>{stop.localPhotoCaption}</span>
                        {stop.localPhotoAttribution ? (
                          <span className="photo-credit">
                            {stop.localPhotoAttribution}
                          </span>
                        ) : null}
                      </figcaption>
                    ) : null}
                  </figure>
                ) : null}
                <div className="card">
                  <h3>Hotel picks in {stop.city}</h3>
                  <div className="hotels">
                    {stop.hotels.map((hotel) => {
                      const isSelected = hotel.id === activeHotelId;
                      const useSplit = Boolean(
                        splitActive && hotel.splitEligible
                      );
                      const gross =
                        useSplit && typeof hotel.splitGrossUsd === 'number'
                          ? hotel.splitGrossUsd
                          : hotel.grossUsd;
                      const rawCredit =
                        useSplit && typeof hotel.splitCreditUsd === 'number'
                          ? hotel.splitCreditUsd
                          : hotel.creditUsd;
                      const verified =
                        isVerifiedTruthLabel(hotel.provenance.truthLabel) &&
                        gross !== null;
                      const cappedCredit = verified
                        ? Math.max(0, Math.min(rawCredit, gross))
                        : 0;
                      const net = verified
                        ? Math.max(0, gross - cappedCredit)
                        : null;

                      return (
                        <label
                          key={hotel.id}
                          className={`hotel${isSelected ? ' selected' : ''}`}
                        >
                          <input
                            type="radio"
                            name={`hotel-${stop.id}`}
                            value={hotel.id}
                            checked={isSelected}
                            onChange={() => handleHotelPick(stop.id, hotel.id)}
                          />
                          {isLocalOfflinePhoto(hotel.localPhotoPath) ? (
                            <img
                              className="hotel-thumb"
                              src={hotel.localPhotoPath}
                              alt={hotel.localPhotoAlt ?? hotel.name}
                              width={hotel.localPhotoWidth ?? 120}
                              height={hotel.localPhotoHeight ?? 90}
                              loading="lazy"
                              decoding="async"
                            />
                          ) : hotel.spritePhoto &&
                            isLocalOfflinePhoto(hotel.spritePhoto.spriteUrl) ? (
                            renderRobbieSpritePhoto(
                              hotel.spritePhoto,
                              'hotel-thumb hotel-thumb-sprite'
                            )
                          ) : null}
                          <div className="grow">
                            <div className="hname">
                              {hotel.name}
                              <span className="tag">{hotel.tier}</span>
                              <span
                                className={`tag ${verified ? 'good' : 'warn'}`}
                              >
                                {hotel.provenance.truthLabel}
                              </span>
                              {hotel.contingentCredit ? (
                                <span className="tag warn">contingent</span>
                              ) : null}
                              {hotel.nonEditCreditNote ? (
                                <span className="tag warn">
                                  {hotel.nonEditCreditNote}
                                </span>
                              ) : null}
                            </div>
                            <div className="hmeta">
                              {hotel.neighborhood} · {hotel.cancellation} ·{' '}
                              {hotel.perks.join(' · ')}
                            </div>
                            <div className="hmeta">
                              Source: {hotel.provenance.source} · Checked{' '}
                              {hotel.provenance.checkedAt}
                              {isNonWikipediaBookingUrl(hotel.provenance.url) ? (
                                <>
                                  {' '}
                                  ·{' '}
                                  <a
                                    href={safeUrl(hotel.provenance.url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    View rate ↗
                                  </a>
                                </>
                              ) : null}
                            </div>
                          </div>
                          <div className="hprice">
                            {verified ? (
                              cappedCredit > 0 ? (
                                <>
                                  <div className="hprice-breakdown">
                                    <div className="gross">
                                      Gross {formatUsd(gross)}
                                    </div>
                                    <div className="credit-line">
                                      Credit −{formatUsd(cappedCredit)}
                                    </div>
                                  </div>
                                  <div className="net">
                                    Net {formatUsd(net as number)}
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="gross no-credit">
                                    {formatUsd(gross)}
                                  </div>
                                  <div className="no-credit-sub">
                                    No credit applied
                                  </div>
                                </>
                              )
                            ) : (
                              <>
                                <div className="gross">
                                  {`${hotel.provenance.truthLabel.toUpperCase()} (excluded)`}
                                </div>
                                <div className="net excluded">Not in total</div>
                              </>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  {hasSplitEligible ? (
                    <div
                      className="nights-split-grid"
                      role="group"
                      aria-label={`Stay split options for ${stop.city}`}
                    >
                      <button
                        type="button"
                        aria-pressed={!splitActive}
                        onClick={() => {
                          if (splitActive) handleSplitToggle(stop.id);
                        }}
                      >
                        {stop.nights}n single
                      </button>
                      <button
                        type="button"
                        aria-pressed={splitActive}
                        onClick={() => {
                          if (!splitActive) handleSplitToggle(stop.id);
                        }}
                      >
                        2+2 split
                      </button>
                      <button
                        type="button"
                        aria-pressed={false}
                        disabled
                        title="Current stop length"
                      >
                        {stop.nights} nights
                      </button>
                      <button
                        type="button"
                        aria-pressed={false}
                        onClick={() => handleSplitToggle(stop.id)}
                      >
                        {splitActive ? 'Split ON' : 'Split OFF'}
                      </button>
                    </div>
                  ) : null}
                  <p className="small">
                    {stop.paymentNote}
                    {isYoutubeOnlyUrl(stop.youtubeFeelUrl) ? (
                      <>
                        {' '}
                        ·{' '}
                        <a
                          href={safeUrl(stop.youtubeFeelUrl)}
                          rel="noopener noreferrer"
                        >
                          Watch neighborhood feel on YouTube
                        </a>
                      </>
                    ) : null}
                    {isNonWikipediaBookingUrl(stop.bookingUrl) ? (
                      <>
                        {' '}
                        ·{' '}
                        <a
                          href={safeUrl(stop.bookingUrl)}
                          rel="noopener noreferrer"
                        >
                          Direct stay page
                        </a>
                      </>
                    ) : null}
                  </p>
                </div>
              </section>
            );
          })}
        </section>

        {/* 3. Ways to shape it with give-ups & partial-total relabeling */}
        <section className="section-block" id="shape">
            <div className="section-head">
              <div className="eyebrow">Step 2 · Worth Deciding</div>
              <h2>Ways to shape it</h2>
            <p className="sub">
              Each mode names its explicit give-up. Unpriced alternatives
              immediately relabel the sticky bar as a Partial Total and exclude
              unpriced nights.
            </p>
          </div>
          <div className="shape-grid">
            {trip.shapes.map((shape) => {
              const isSelected = selection.selectedShapeId === shape.id;
              const isUnpriced =
                shape.unpricedNights > 0 ||
                !isVerifiedTruthLabel(shape.truthLabel) ||
                shape.deltaUsd === null;
              return (
                <button
                  key={shape.id}
                  type="button"
                  className="shape-btn"
                  aria-pressed={isSelected}
                  onClick={() => handleShapeSelect(shape.id)}
                >
                  <span className="shape-title">
                    {shape.title}
                    <span className={`tag ${isUnpriced ? 'warn' : 'good'}`}>
                      {shape.truthLabel}
                    </span>
                  </span>
                  <span className="small">{shape.summary}</span>
                  <span className="shape-giveup">
                    <strong>Give-up:</strong> {shape.giveUp}
                  </span>
                  <span className="small">
                    <strong>Price impact:</strong>{' '}
                    {isUnpriced || shape.deltaUsd === null
                      ? `Excluded (${shape.unpricedNights > 0 ? `${shape.unpricedNights} unpriced nights` : shape.truthLabel})`
                      : shape.deltaUsd === 0
                        ? 'Baseline ($0 delta)'
                        : formatSignedUsd(shape.deltaUsd)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4. Payment routing per stop + contingent flags + eraser toggle */}
        <section className="section-block" id="payment">
          <div className="section-head">
            <div className="eyebrow">Step 3 · Payment Routing</div>
            <h2>Credits, contingent stacking &amp; eraser offsets</h2>
            <p className="sub">
              Generic rules entered by the traveler — zero personal account
              balances or credentials. Offer-specific terms must be verified
              before checkout.
            </p>
          </div>
          <div className="card">
            {trip.paymentRouting.map((rule) => (
              <div className="pay-row" key={rule.stopId}>
                <div>
                  <strong>{rule.stopLabel}</strong>
                  {rule.contingent ? (
                    <span className="tag warn">contingent</span>
                  ) : null}
                  <div className="small">
                    {rule.strategy}
                    {rule.contingentReason
                      ? ` — ${rule.contingentReason}`
                      : ''}
                  </div>
                </div>
                <div className="r">
                  <strong>
                    {rule.creditUsd > 0 ? `−${formatUsd(rule.creditUsd)}` : '$0'}
                  </strong>
                </div>
              </div>
            ))}
            {trip.eraserOption ? (
              <label className="toggle-line">
                <input
                  type="checkbox"
                  checked={selection.eraserEnabled}
                  onChange={(e) =>
                    setSelection((prev) => ({
                      ...prev,
                      eraserEnabled: e.target.checked,
                    }))
                  }
                />
                <div>
                  <strong>{trip.eraserOption.label}</strong>
                  {trip.eraserOption.contingent ? (
                    <span className="tag warn">contingent</span>
                  ) : null}
                  <div className="small">
                    {trip.eraserOption.description} (up to{' '}
                    {formatUsd(trip.eraserOption.maxOffsetUsd)} offset ·{' '}
                    {trip.eraserOption.note})
                  </div>
                </div>
              </label>
            ) : null}
          </div>
        </section>

        {/* 5. Excursions & sights grouped by stop with 16:10 cards & toggles */}
        <section className="section-block" id="excursions">
          <div className="section-head">
            <div className="eyebrow">Step 4 · Experiences</div>
            <h2>Excursions &amp; sights</h2>
            <p className="sub">
              Anchors default on; optional and luxury add-ons default off. Clean
              text cards appear whenever no verified local photo exists.
            </p>
          </div>
          {trip.stops.map((stop) => {
            const items = trip.excursions.filter((e) => e.stopId === stop.id);
            if (items.length === 0) return null;
            return (
              <div className="exc-group" key={stop.id}>
                <h3>{stop.city}</h3>
                <div className="exc-grid">
                  {items.map((exc) => {
                    const enabled = selection.enabledExcursionIds.includes(
                      exc.id
                    );
                    const verified =
                      isVerifiedTruthLabel(exc.truthLabel) &&
                      exc.priceUsd !== null;
                    return (
                      <div key={exc.id}>
                        <button
                          type="button"
                          className="exc"
                          aria-pressed={enabled}
                          onClick={() => handleExcursionToggle(exc.id)}
                        >
                          {isLocalOfflinePhoto(exc.localPhotoPath) ? (
                            <img
                              className="ephoto"
                              src={exc.localPhotoPath}
                              alt={exc.localPhotoAlt ?? exc.title}
                              width={exc.localPhotoWidth ?? 800}
                              height={exc.localPhotoHeight ?? 500}
                              loading="lazy"
                              decoding="async"
                            />
                          ) : exc.spritePhoto &&
                            isLocalOfflinePhoto(exc.spritePhoto.spriteUrl) ? (
                            renderRobbieSpritePhoto(
                              exc.spritePhoto,
                              'ephoto ephoto-sprite'
                            )
                          ) : (
                            <div className="exc-no-photo">
                              <span className="city-kicker">
                                {exc.city} · {exc.category.replace(/_/g, ' ')}
                              </span>
                              <span className="card-lead">
                                {exc.durationLabel} · {exc.perGroupNote}
                              </span>
                              <span className="no-photo-note">
                                Verified details below · photo pending
                              </span>
                            </div>
                          )}
                          <div className="exc-body">
                            <span className="state">
                              {enabled ? '✓ On' : 'Off'}
                            </span>
                            <div className="grow">
                              <div className="ename">
                                {exc.title}
                                {exc.isTrap ? (
                                  <span className="tag warn">Skip / Trap</span>
                                ) : null}
                              </div>
                              <div className="small">
                                {exc.localPhotoCaption ?? exc.summary} ·{' '}
                                {exc.durationLabel}
                              </div>
                            </div>
                            <div className="eprice">
                              {verified
                                ? formatUsd(exc.priceUsd as number)
                                : 'Excluded'}
                            </div>
                          </div>
                        </button>
                        <div className="exc-src">
                          Source:{' '}
                          <a
                            href={safeUrl(exc.sourceUrl)}
                            rel="noopener noreferrer"
                          >
                            {exc.source}
                          </a>{' '}
                          · Checked {exc.checkedAt} · {exc.truthLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>

        {/* 6. Getting between stops hops/gaps */}
        <section className="section-block" id="hops">
          <div className="section-head">
            <div className="eyebrow">Step 5 · Transfers</div>
            <h2>Getting between stops</h2>
            <p className="sub">
              Verified inter-city fares enter the ledger; unpriced segments stay
              named gaps with documented leads.
            </p>
          </div>
          {trip.hops.map((hop) => {
            const verified =
              isVerifiedTruthLabel(hop.truthLabel) && hop.fareUsd !== null;
            return (
              <div className={verified ? 'hop' : 'gap'} key={hop.id}>
                <div className="route-line">
                  {hop.fromCity} → {hop.toCity}
                  <span className={`tag ${verified ? 'good' : 'warn'}`}>
                    {hop.truthLabel}
                  </span>
                </div>
                <div className="small">
                  {hop.datesLabel} · {hop.mode} · {hop.durationLabel}
                </div>
                <p>
                  {verified ? (
                    <>
                      <strong>{formatUsd(hop.fareUsd as number)}</strong> (
                      {hop.source}, checked {hop.checkedAt})
                    </>
                  ) : (
                    <>
                      <strong>Named gap (not in total):</strong>{' '}
                      {hop.gapReason ?? 'Unpriced hop'}
                    </>
                  )}
                </p>
                {hop.leads.length > 0 ? (
                  <div className="small">
                    Documented leads: {hop.leads.join(' · ')}
                  </div>
                ) : null}
                {isNonWikipediaBookingUrl(hop.sourceUrl) ? (
                  <div className="small">
                    <a
                      href={safeUrl(hop.sourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {verified ? 'Check fare ↗' : 'Search live flights ↗'}
                    </a>
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>

        {/* 7. Breakdown + CSV / summary / print / HTML export */}
        <section className="section-block" id="breakdown">
          <div className="section-head">
            <div className="eyebrow">Step 6 · Truth Ledger</div>
            <h2>Breakdown &amp; exports</h2>
            <p className="sub">{totals.totalLabel}</p>
          </div>
          <div className="card">
            <div className="table-wrap">
              <table className="ledger-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Truth</th>
                    <th className="r">Gross USD</th>
                    <th className="r">Credits</th>
                    <th className="r">Net USD</th>
                  </tr>
                </thead>
                <tbody>
                  {trip.stops.map((stop) => {
                    const hotel = resolveSelectedHotel(trip, stop.id, selection);
                    if (!hotel) return null;
                    const useSplit = Boolean(
                      selection.splitByStop[stop.id] && hotel.splitEligible
                    );
                    const gross =
                      useSplit && typeof hotel.splitGrossUsd === 'number'
                        ? hotel.splitGrossUsd
                        : hotel.grossUsd;
                    const credit =
                      useSplit && typeof hotel.splitCreditUsd === 'number'
                        ? hotel.splitCreditUsd
                        : hotel.creditUsd;
                    const verified =
                      isVerifiedTruthLabel(hotel.provenance.truthLabel) &&
                      gross !== null;
                    const capped = verified
                      ? Math.max(0, Math.min(credit, gross))
                      : 0;
                    return (
                      <tr key={stop.id}>
                        <td data-label="Item">
                          {stop.city} · {hotel.name}
                          {useSplit ? ' (2+2 split)' : ''}
                        </td>
                        <td data-label="Truth">
                          {verified
                            ? hotel.provenance.truthLabel
                            : `EXCLUDED (${hotel.provenance.truthLabel})`}
                        </td>
                        <td className="r" data-label="Gross">
                          {verified ? formatUsd(gross) : '—'}
                        </td>
                        <td className="r" data-label="Credits">
                          {verified
                            ? capped > 0
                              ? `−${formatUsd(capped)}`
                              : '$0'
                            : '—'}
                        </td>
                        <td className="r" data-label="Net USD">
                          {verified ? formatUsd(gross - capped) : 'Not in total'}
                        </td>
                      </tr>
                    );
                  })}
                  {totals.hopsUsd > 0 ? (
                    <tr>
                      <td data-label="Item">Verified transport hops</td>
                      <td data-label="Truth">verified</td>
                      <td className="r" data-label="Gross">
                        {formatUsd(totals.hopsUsd)}
                      </td>
                      <td className="r" data-label="Credits">
                        $0
                      </td>
                      <td className="r" data-label="Net USD">
                        {formatUsd(totals.hopsUsd)}
                      </td>
                    </tr>
                  ) : null}
                  <tr>
                    <td data-label="Item">
                      Enabled excursions ({selection.enabledExcursionIds.length})
                    </td>
                    <td data-label="Truth">verified only</td>
                    <td className="r" data-label="Gross">
                      {formatUsd(totals.excursionsUsd)}
                    </td>
                    <td className="r" data-label="Credits">
                      $0
                    </td>
                    <td className="r" data-label="Net USD">
                      {formatUsd(totals.excursionsUsd)}
                    </td>
                  </tr>
                  {totals.shapeDeltaUsd !== 0 ? (
                    <tr>
                      <td data-label="Item">Selected itinerary shape delta</td>
                      <td data-label="Truth">verified</td>
                      <td className="r" data-label="Gross">
                        {formatSignedUsd(totals.shapeDeltaUsd)}
                      </td>
                      <td className="r" data-label="Credits">
                        $0
                      </td>
                      <td className="r" data-label="Net USD">
                        {formatSignedUsd(totals.shapeDeltaUsd)}
                      </td>
                    </tr>
                  ) : null}
                  {totals.eraserOffsetUsd > 0 ? (
                    <tr>
                      <td data-label="Item">
                        {trip.eraserOption?.label ?? 'Points eraser'}
                      </td>
                      <td data-label="Truth">offset</td>
                      <td className="r" data-label="Gross">
                        $0
                      </td>
                      <td className="r" data-label="Credits">
                        −{formatUsd(totals.eraserOffsetUsd)}
                      </td>
                      <td className="r" data-label="Net USD">
                        −{formatUsd(totals.eraserOffsetUsd)}
                      </td>
                    </tr>
                  ) : null}
                  <tr className="total">
                    <td colSpan={2} data-label="Total">
                      {totals.totalLabel}
                    </td>
                    <td className="r" data-label="Gross">
                      {formatUsd(totals.verifiedGrossUsd)}
                    </td>
                    <td className="r" data-label="Credits">
                      −{formatUsd(totals.verifiedCreditsUsd)}
                    </td>
                    <td className="r" data-label="Net USD">
                      {formatUsd(totals.verifiedNetUsd)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="actions">
              <button type="button" onClick={handleDownloadCsv}>
                Download CSV
              </button>
              <button
                type="button"
                className="secondary"
                onClick={handleCopySummary}
              >
                Copy Summary
              </button>
              <button
                type="button"
                className="secondary"
                onClick={handlePrint}
              >
                Print / PDF
              </button>
              <button
                type="button"
                className="secondary"
                onClick={handleDownloadOfflineHtml}
              >
                Export Offline HTML
              </button>
              <button
                type="button"
                className="secondary"
                onClick={handleCopyPlanCode}
              >
                Copy Plan Code
              </button>
            </div>
            <div className="plan-code-box">
              <input
                type="text"
                aria-label="Lossless Plan Code"
                placeholder="Paste TBP1 Plan Code to restore exact selections..."
                value={planCodeInput}
                onChange={(e) => setPlanCodeInput(e.target.value)}
              />
              <button
                type="button"
                className="secondary"
                onClick={handleLoadPlanCode}
              >
                Load Plan Code
              </button>
            </div>
            {exportFeedback ? (
              exportFeedbackKind === 'error' ? (
                <p className="feedback-alert" role="alert">
                  <span aria-hidden="true">⚠ </span>
                  {exportFeedback}
                </p>
              ) : (
                <p className="feedback-ok" role="status" aria-live="polite">
                  {exportFeedback}
                </p>
              )
            ) : null}
          </div>
        </section>

        {/* 8. Extension scout at bottom with unpriced gaps & give-ups */}
        <section className="section-block" id="extensions">
          <div className="section-head">
            <div className="eyebrow">Step 7 · Optional Ideas</div>
            <h2>Extension scout</h2>
            <p className="sub">
              Within-trip swaps, day trips, or contingent flight changes. All
              unpriced extensions stay quarantined out of verified totals.
            </p>
          </div>
          {trip.extensions.map((ext) => {
            const checked = selection.selectedExtensionIds.includes(ext.id);
            return (
              <div className="gap" key={ext.id}>
                <label className="toggle-line" style={{ marginTop: 0 }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleExtensionToggle(ext.id)}
                  />
                  <div>
                    <strong>{ext.title}</strong>
                    <span className="tag warn">
                      {ext.kind.replace(/_/g, ' ')}
                    </span>
                    <span className="tag warn">not in total</span>
                    <div className="small">
                      {ext.transitLabel} · <strong>Give-up:</strong>{' '}
                      {ext.giveUp}
                    </div>
                    <div className="small">
                      <strong>Gap:</strong> {ext.gapReason} (
                      {ext.estimatedDeltaNote})
                    </div>
                  </div>
                </label>
              </div>
            );
          })}
        </section>

        {/* 9. Named gaps & source provenance */}
        <section className="section-block" id="gaps">
          <div className="section-head">
            <div className="eyebrow">Step 8 · Honesty Ledger</div>
            <h2>Named gaps &amp; source provenance</h2>
            <p className="sub">
              {showDev
                ? 'Every missing quote or quarantined estimate is named below and excluded from totals and CSV sums.'
                : 'Items below are not yet priced and are excluded from your total.'}
            </p>
          </div>
          {trip.gaps.map((gap) => (
            <div className="gap" key={gap.id}>
              <div className="gap-head">
                <strong>{gap.title}</strong>
                <span className="tag warn">{gap.code}</span>
              </div>
              <p className="small">
                {gap.detail} — <em>Affected:</em> {gap.affectedItem}.{' '}
                <em>Next step:</em> {gap.actionHint}
              </p>
            </div>
          ))}
          {totals.quarantinedItems.map((item, idx) => (
            <div className="gap" key={`${item.label}-${idx}`}>
              <div className="gap-head">
                <strong>{item.label}</strong>
                <span className="tag warn">
                  {showDev ? `${item.truthLabel} quarantined` : item.truthLabel}
                </span>
              </div>
              <p className="small">{item.reason}</p>
            </div>
          ))}
        </section>

        <footer className="robbie-footer">
          <p>
            TripBuilderPort snapshot · Prices checked {trip.checkedAt} · No
            checkout or automated booking is performed.
          </p>
        </footer>
    </>
  );

  const stickyBar = (
    <aside className="totalbar" aria-label="Selected total bar">
      <div className="inner">
        <div className="total-live" aria-live="polite" aria-atomic="true">
          <div className="label">{totals.totalLabel}</div>
          <div className="amount">{formatUsd(totals.verifiedNetUsd)}</div>
        </div>
        <a href="#breakdown">Ledger ↓</a>
      </div>
    </aside>
  );

  if (embedded) {
    return (
      <div className="robbie-embedded">
        {reportBody}
        {stickyBar}
      </div>
    );
  }

  return (
    <div className="robbie-shell">
      <main id="main-content" tabIndex={-1} className="robbie-main">
        {reportBody}
      </main>
      {stickyBar}
    </div>
  );
}
