'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DestinationGridCard, NightsOption } from '../types.js';
import { formatUsd } from '../exporters/csv-export.js';
import { isLocalOfflinePhoto } from '../exporters/static-html.js';

export const SAMPLED_SUMMER_2027_DATES = [
  'Jun 1, 2027',
  'Jun 15, 2027',
  'Jun 29, 2027',
  'Jul 13, 2027',
  'Jul 27, 2027',
  'Aug 10, 2027',
] as const;

const REGIONS = [
  'ALL',
  'Europe',
  'Asia',
  'Americas',
  'Middle East & Africa',
  'Oceania',
] as const;

export interface DestinationsGridViewProps {
  destinations: DestinationGridCard[];
  title?: string | undefined;
}

/**
 * Exact 110 Destinations night-toggle formula:
 *   2 * sampled_flight_pp + nights * cached_hotel_nightly
 * Strictly returns null when a destination does not have a same-date aligned baseline.
 */
export function computeDisplayedDestinationTotal(
  card: DestinationGridCard,
  nights: NightsOption
): number | null {
  if (card.alignedHeadlineUsd === null) return null;
  if (nights === 5) return card.alignedHeadlineUsd;
  const flightPp =
    typeof card.sampledFlightPp === 'number'
      ? card.sampledFlightPp
      : card.flightUsd !== null
        ? card.flightUsd / 2
        : null;
  const hotelNightly =
    typeof card.cachedHotelNightly === 'number'
      ? card.cachedHotelNightly
      : card.hotel5nUsd !== null
        ? card.hotel5nUsd / 5
        : null;
  if (flightPp === null || hotelNightly === null) return null;
  return Math.round(2 * flightPp + nights * hotelNightly);
}

export function DestinationsGridView({
  destinations,
  title = '110 Destinations · Summer 2027',
}: DestinationsGridViewProps): React.JSX.Element {
  const [query, setQuery] = useState<string>('');
  const [region, setRegion] = useState<(typeof REGIONS)[number]>('ALL');
  const [alignedOnly, setAlignedOnly] = useState<boolean>(false);
  const [nights, setNights] = useState<NightsOption>(5);
  const [activeCity, setActiveCity] = useState<DestinationGridCard | null>(
    null
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sheetTriggerRef = useRef<HTMLButtonElement | null>(null);
  const sheetCloseRef = useRef<HTMLButtonElement | null>(null);

  const closeSheet = useCallback((): void => {
    setActiveCity(null);
    const trigger = sheetTriggerRef.current;
    if (trigger && trigger.isConnected) {
      requestAnimationFrame(() => trigger.focus());
    }
  }, []);

  useEffect(() => {
    if (!activeCity) return;
    sheetCloseRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSheet();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeCity, closeSheet]);

  const totalAligned = useMemo(
    () => destinations.filter((d) => d.alignedHeadlineUsd !== null).length,
    [destinations]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return destinations.filter((d) => {
      if (region !== 'ALL' && d.region !== region) return false;
      if (alignedOnly && d.alignedHeadlineUsd === null) return false;
      if (q) {
        const hay =
          `${d.city} ${d.country} ${d.region} ${d.sensoryLine}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [destinations, query, region, alignedOnly]);

  const visibleAligned = useMemo(
    () => filtered.filter((d) => d.alignedHeadlineUsd !== null).length,
    [filtered]
  );

  const activePrice = activeCity
    ? computeDisplayedDestinationTotal(activeCity, nights)
    : null;

  function handleResetFilters(): void {
    setQuery('');
    setRegion('ALL');
    setAlignedOnly(false);
    searchInputRef.current?.focus();
  }

  return (
    <div className="fc-shell">
      <main id="main-content" tabIndex={-1} className="fc-wrap">
        <header className="fc-hero">
          <div className="fc-kicker">Summer 2027 · Truth-Labeled Grid</div>
          <h1>{title}</h1>
          <p className="fc-lede">
            Headline totals appear strictly where a checked flight and checked
            hotel align on the exact same sampled departure ({totalAligned}/
            {destinations.length}). All other cities name their gap instead of
            summing mismatched dates.
          </p>
          <hr className="motif" aria-hidden="true" />
        </header>

        <section className="fc-truth-note" aria-label="Truth discipline">
          <strong className="fc-warn-lead">Truth discipline:</strong> Sampled
          across 6 summer 2027 dates (Jun 1 – Aug 10, 2027). Unaligned or
          partial destinations are excluded from headline totals and display an
          explicit named gap. Indicative observations only; fares move and
          checkout is not verified.
        </section>

        <section className="fc-controls" aria-label="Filters and stay length">
          <div className="fc-search-row">
            <input
              ref={searchInputRef}
              type="search"
              className="fc-search"
              placeholder="Search city, country, or region..."
              aria-label="Search destinations"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="fc-chips" role="group" aria-label="Region filters">
            {REGIONS.map((reg) => (
              <button
                key={reg}
                type="button"
                className="fc-chip"
                aria-pressed={region === reg}
                onClick={() => setRegion(reg)}
              >
                {reg === 'ALL' ? 'All regions' : reg}
              </button>
            ))}
            <button
              type="button"
              className="fc-chip"
              aria-pressed={alignedOnly}
              onClick={() => setAlignedOnly((v) => !v)}
            >
              Aligned only ({totalAligned})
            </button>
          </div>

          <div className="fc-nights-bar">
            <div
              className="fc-nights-group"
              role="group"
              aria-label="Stay length"
            >
              <span>
                <strong>Stay length:</strong>
              </span>
              {([5, 7, 10, 14] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={nights === n}
                  onClick={() => setNights(n)}
                >
                  {n} nights{n === 5 ? ' (sampled)' : ''}
                </button>
              ))}
            </div>
            <div
              className="fc-meta-count"
              aria-live="polite"
              aria-atomic="true"
            >
              {filtered.length} shown · {visibleAligned} aligned
            </div>
          </div>

          <div className="fc-dates-strip" aria-label="Sampled departure dates">
            <span>Sampled dates:</span>
            {SAMPLED_SUMMER_2027_DATES.map((dt) => (
              <span className="fc-date-pill" key={dt}>
                {dt}
              </span>
            ))}
          </div>

          {nights !== 5 ? (
            <div className="fc-extrap-banner" role="status">
              <strong>Hotel-nightly extrapolation ({nights} nights):</strong>{' '}
              Computed via exact formula{' '}
              <code>
                2 * sampled_flight_pp + {nights} * cached_hotel_nightly
              </code>{' '}
              from the 5-night sampled baseline. Labeled as hotel-nightly
              extrapolation — never presented as a direct {nights}-night live
              quote.
            </div>
          ) : null}
        </section>

        {filtered.length === 0 ? (
          <section className="fc-empty-state" role="status" aria-live="polite">
            <h3>No destinations match these filters</h3>
            <p>
              {query.trim()
                ? `No cities matched "${query.trim()}"`
                : 'No cities matched'}
              {region !== 'ALL' ? ` in ${region}` : ''}
              {alignedOnly ? ' with same-date aligned totals' : ''}. Clear or
              reset filters to browse all {destinations.length} destinations.
            </p>
            <button
              type="button"
              className="fc-btn-primary"
              onClick={handleResetFilters}
            >
              Reset all filters
            </button>
          </section>
        ) : (
          <section className="fc-grid" aria-label="Destinations">
            {filtered.map((card) => {
              const displayUsd = computeDisplayedDestinationTotal(card, nights);
              return (
                <button
                  key={card.id}
                  type="button"
                  className="fc-card"
                  onClick={(e) => {
                    sheetTriggerRef.current = e.currentTarget;
                    setActiveCity(card);
                  }}
                >
                  <div className="fc-card-media">
                    {isLocalOfflinePhoto(card.localPhotoPath) ? (
                      <img
                        className="fc-card-photo"
                        src={card.localPhotoPath}
                        alt={
                          card.localPhotoAlt ??
                          `${card.city}, ${card.country} — ${card.sensoryLine}`
                        }
                        width={card.localPhotoWidth ?? 800}
                        height={card.localPhotoHeight ?? 500}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div className="fc-card-photo-gap">
                        <span className="fc-gap-kicker">
                          {card.city}, {card.country}
                        </span>
                        <span className="fc-gap-note">
                          Photo gap ·{' '}
                          {card.photoGapReason ?? 'Verified licensed photo pending'}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="fc-card-top">
                    <div className="fc-card-title">
                      <div className="fc-city-name">{card.city}</div>
                      <div className="fc-city-sub">
                        {card.country} · {card.region}
                      </div>
                    </div>
                    <div className="fc-price-col">
                      {displayUsd !== null ? (
                        <>
                          <div className="fc-price-big">
                            {formatUsd(displayUsd)}
                          </div>
                          <div className="fc-price-sub">
                            {card.alignedDate}
                            {nights > 5 ? ' · extrap.' : ' · 5n'}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="fc-price-gap">Named gap</div>
                          <div className="fc-price-sub">
                            {card.gapCode ?? 'DATE_MISMATCH'}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                  <p className="fc-sensory">{card.sensoryLine}</p>
                  <div className="fc-badges">
                    {displayUsd !== null ? (
                      <span className="fc-badge aligned">
                        {nights === 5
                          ? `Aligned · ${card.truthLabel}`
                          : `Hotel-nightly extrapolation (${nights}n)`}
                      </span>
                    ) : (
                      <span className="fc-badge gap">
                        Excluded · {card.gapCode ?? 'GAP'}
                      </span>
                    )}
                    <span className="fc-badge">{card.bestSeason}</span>
                  </div>
                </button>
              );
            })}
          </section>
        )}
      </main>

      {/* City Detail Sheet */}
      {activeCity ? (
        <div
          className="fc-sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSheet();
          }}
        >
          <div
            className="fc-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="fc-sheet-heading"
          >
            <div className="fc-sheet-bar">
              <button
                ref={sheetCloseRef}
                type="button"
                className="fc-sheet-close"
                onClick={closeSheet}
                aria-label="Close city detail"
              >
                Close
              </button>
            </div>
            <div className="fc-sheet-head">
              <div className="fc-kicker">
                {activeCity.region} · {activeCity.country}
              </div>
              <h2 id="fc-sheet-heading">{activeCity.city}</h2>
              <p className="fc-lede">{activeCity.sensoryLine}</p>
              {isLocalOfflinePhoto(activeCity.localPhotoPath) ? (
                <figure className="fc-sheet-photo-fig">
                  <img
                    className="fc-sheet-photo"
                    src={activeCity.localPhotoPath}
                    alt={
                      activeCity.localPhotoAlt ??
                      `${activeCity.city}, ${activeCity.country}`
                    }
                    width={activeCity.localPhotoWidth ?? 800}
                    height={activeCity.localPhotoHeight ?? 500}
                    decoding="async"
                  />
                  <figcaption className="fc-sheet-caption">
                    <span>
                      {activeCity.localPhotoCaption ?? activeCity.sensoryLine}
                    </span>
                    {activeCity.localPhotoAttribution ? (
                      <span className="fc-sheet-credit">
                        {activeCity.localPhotoAttribution}
                      </span>
                    ) : null}
                  </figcaption>
                </figure>
              ) : (
                <div className="fc-sheet-photo-gap">
                  <strong>Photo gap:</strong>{' '}
                  {activeCity.photoGapReason ??
                    'No verified open-license photo cached for this city yet.'}
                </div>
              )}
              <hr className="motif" aria-hidden="true" />
            </div>

            {activePrice !== null ? (
              <p>
                <strong>
                  {nights === 5
                    ? `Same-date aligned 5n headline total: ${formatUsd(activePrice)}`
                    : `Hotel-nightly extrapolation (${nights}n): ${formatUsd(activePrice)}`}
                </strong>{' '}
                · Departure {activeCity.alignedDate} ({activeCity.truthLabel})
              </p>
            ) : (
              <p style={{ color: 'var(--warn)' }}>
                <strong>Named Gap (excluded — no aligned total):</strong>{' '}
                {activeCity.gapReason ??
                  'Flight and hotel quotes do not share the same sampled departure date.'}
              </p>
            )}

            <table className="fc-ledger">
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Date &amp; Source</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Flight (roundtrip)</td>
                  <td>
                    {activeCity.flightDate ?? 'Unchecked'} ·{' '}
                    {activeCity.flightSource}
                  </td>
                  <td className="num">
                    {activeCity.flightUsd !== null
                      ? formatUsd(activeCity.flightUsd)
                      : 'Gap'}
                  </td>
                </tr>
                <tr>
                  <td>
                    Hotel ({nights}n
                    {nights > 5 ? ' extrapolated' : ' sampled'})
                  </td>
                  <td>
                    {activeCity.hotelDate ?? 'Unchecked'} ·{' '}
                    {activeCity.hotelSource}
                  </td>
                  <td className="num">
                    {activeCity.hotel5nUsd !== null
                      ? formatUsd(
                          Math.round((activeCity.hotel5nUsd / 5) * nights)
                        )
                      : 'Gap'}
                  </td>
                </tr>
              </tbody>
            </table>

            <p
              style={{
                marginTop: 12,
                fontSize: 13,
                color: 'var(--mut)',
              }}
            >
              <strong>Best season:</strong> {activeCity.bestSeason}
              <br />
              <strong>Checked:</strong> {activeCity.checkedAt}
              <br />
              <strong>Nearby corridors:</strong>{' '}
              {activeCity.nearbyCorridors.length > 0
                ? activeCity.nearbyCorridors.join(', ')
                : 'Standalone gateway'}
            </p>
          </div>
        </div>
      ) : null}

      <aside className="fc-sticky" aria-label="Grid truth summary">
        <div className="fc-sticky-inner">
          <span aria-live="polite" aria-atomic="true">
            {visibleAligned}/{filtered.length} shown have same-date aligned
            headline totals · {filtered.length - visibleAligned} named gaps
            excluded
          </span>
          <span>Sampled baseline: 5n summer 2027</span>
        </div>
      </aside>
    </div>
  );
}
