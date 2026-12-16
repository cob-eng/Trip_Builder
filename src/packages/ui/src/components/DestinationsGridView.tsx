'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DestinationCityDetail,
  DestinationGridCard,
  NightsOption,
} from '../types.js';
import { formatUsd } from '../exporters/csv-export.js';
import { isLocalOfflinePhoto, safeUrl } from '../exporters/static-html.js';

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

type SheetFoldKey = 'stays' | 'dates' | 'excursions' | 'days' | 'traps';

const DEFAULT_OPEN_FOLDS: Record<SheetFoldKey, boolean> = {
  stays: true,
  dates: false,
  excursions: true,
  days: false,
  traps: false,
};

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
  const [cityDetail, setCityDetail] = useState<DestinationCityDetail | null>(
    null
  );
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [selectedSampleIdx, setSelectedSampleIdx] = useState<number>(0);
  const [selectedHotelIdx, setSelectedHotelIdx] = useState<number>(0);
  const [enabledExcIds, setEnabledExcIds] = useState<string[]>([]);
  const [splitWays, setSplitWays] = useState<1 | 2 | 3 | 4>(1);
  const [openFolds, setOpenFolds] =
    useState<Record<SheetFoldKey, boolean>>(DEFAULT_OPEN_FOLDS);
  const [showAllExcursions, setShowAllExcursions] = useState<boolean>(false);
  const [activeJumpFold, setActiveJumpFold] = useState<SheetFoldKey>('stays');

  const detailCacheRef = useRef<Map<string, DestinationCityDetail>>(new Map());
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const sheetTriggerRef = useRef<HTMLButtonElement | null>(null);
  const sheetCloseRef = useRef<HTMLButtonElement | null>(null);

  const closeSheet = useCallback((): void => {
    setActiveCity(null);
    setCityDetail(null);
    const trigger = sheetTriggerRef.current;
    if (trigger && trigger.isConnected) {
      requestAnimationFrame(() => trigger.focus());
    }
  }, []);

  useEffect(() => {
    if (!activeCity) return;
    sheetCloseRef.current?.focus();
    setOpenFolds(DEFAULT_OPEN_FOLDS);
    setShowAllExcursions(false);
    setActiveJumpFold('stays');

    let cancelled = false;
    const applyLoadedDetail = (d: DestinationCityDetail): void => {
      if (cancelled) return;
      setCityDetail(d);
      setDetailLoading(false);
      // Select cheapest aligned sample date by default, else first date with any quote
      let bestIdx = 0;
      let bestUsd = Number.POSITIVE_INFINITY;
      d.samples.forEach((s, idx) => {
        if (s.aligned5nUsd !== null && s.aligned5nUsd < bestUsd) {
          bestUsd = s.aligned5nUsd;
          bestIdx = idx;
        }
      });
      if (!Number.isFinite(bestUsd)) {
        const anyIdx = d.samples.findIndex(
          (s) => s.flight !== null || s.hotels.length > 0
        );
        bestIdx = anyIdx >= 0 ? anyIdx : 0;
      }
      setSelectedSampleIdx(bestIdx);
      setSelectedHotelIdx(0);
      setEnabledExcIds(
        d.excursions.filter((e) => e.defaultIncluded).map((e) => e.id)
      );
    };

    const cached = detailCacheRef.current.get(activeCity.id);
    if (cached) {
      applyLoadedDetail(cached);
    } else {
      setCityDetail(null);
      setDetailLoading(true);
      fetch(`/api/destinations/${encodeURIComponent(activeCity.id)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: DestinationCityDetail | null) => {
          if (data && data.id) {
            detailCacheRef.current.set(activeCity.id, data);
            applyLoadedDetail(data);
          } else if (!cancelled) {
            setDetailLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) setDetailLoading(false);
        });
    }

    function handleKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSheet();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelled = true;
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

  const activeSample =
    cityDetail?.samples[selectedSampleIdx] ?? cityDetail?.samples[0] ?? null;
  const activeHotel =
    activeSample?.hotels[selectedHotelIdx] ?? activeSample?.hotels[0] ?? null;
  const activeObservedTotal =
    activeSample?.flight && activeHotel
      ? Math.round(
          2 * activeSample.flight.farePpUsd + nights * activeHotel.nightlyUsd
        )
      : activeCity && !cityDetail
        ? computeDisplayedDestinationTotal(activeCity, nights)
        : null;
  const activeExcursionsUsdFor2 = useMemo(() => {
    if (!cityDetail) return 0;
    return cityDetail.excursions
      .filter((e) => enabledExcIds.includes(e.id))
      .reduce((sum, e) => sum + Math.round(e.priceUsd * 2), 0);
  }, [cityDetail, enabledExcIds]);

  const perPersonUsd =
    activeObservedTotal !== null
      ? Math.round(activeObservedTotal / splitWays)
      : null;

  const datesSummary = useMemo(() => {
    if (!cityDetail) return 'Loading sampled dates…';
    let alignedCount = 0;
    let bestLabel = '';
    let bestUsd = Number.POSITIVE_INFINITY;
    for (const s of cityDetail.samples) {
      if (s.flight && s.hotels[0]) {
        alignedCount += 1;
        const usd = Math.round(
          2 * s.flight.farePpUsd + nights * s.hotels[0].nightlyUsd
        );
        if (usd < bestUsd) {
          bestUsd = usd;
          bestLabel = s.dateLabel;
        }
      }
    }
    if (alignedCount === 0) {
      return `No aligned dates across ${cityDetail.samples.length} sampled departures`;
    }
    return `Cheapest ${bestLabel} (${formatUsd(bestUsd)}) · ${alignedCount} of ${cityDetail.samples.length} dates aligned`;
  }, [cityDetail, nights]);

  const staysSummary = useMemo(() => {
    const dateLbl = activeSample?.dateLabel ?? activeCity?.alignedDate ?? 'Sampled';
    if (activeSample?.flight && activeHotel) {
      return `${dateLbl} · ${activeSample.flight.airline} ${formatUsd(Math.round(activeSample.flight.farePpUsd))}/pp + ${activeHotel.name} ${formatUsd(Math.round(activeHotel.nightlyUsd))}/nt`;
    }
    if (activeSample?.flight) {
      return `${dateLbl} · ${activeSample.flight.airline} ${formatUsd(Math.round(activeSample.flight.farePpUsd))}/pp · hotel named gap`;
    }
    if (activeHotel) {
      return `${dateLbl} · flight named gap + ${activeHotel.name} ${formatUsd(Math.round(activeHotel.nightlyUsd))}/nt`;
    }
    return `Named gap on ${dateLbl}`;
  }, [activeSample, activeHotel, activeCity]);

  function toggleCityExcursion(excId: string): void {
    setEnabledExcIds((prev) =>
      prev.includes(excId) ? prev.filter((x) => x !== excId) : [...prev, excId]
    );
  }

  function handleFoldToggle(foldKey: SheetFoldKey, isOpen: boolean): void {
    setOpenFolds((prev) =>
      prev[foldKey] === isOpen ? prev : { ...prev, [foldKey]: isOpen }
    );
  }

  function jumpToFold(foldKey: SheetFoldKey, sectionId: string): void {
    setActiveJumpFold(foldKey);
    setOpenFolds((prev) =>
      prev[foldKey] ? prev : { ...prev, [foldKey]: true }
    );
    requestAnimationFrame(() => {
      const el = document.getElementById(sectionId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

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

      {/* Reconstructed Muse-Parity City Detail Report Sheet */}
      {activeCity ? (
        <div
          className="fc-sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSheet();
          }}
        >
          <div
            className="fc-sheet fc-sheet-report"
            role="dialog"
            aria-modal="true"
            aria-labelledby="fc-sheet-heading"
          >
            <div className="fc-sheet-bar">
              <span className="fc-sheet-bar-kicker">
                SUMMER 2027 · TWO TRAVELERS · {nights} NIGHTS
              </span>
              <button
                ref={sheetCloseRef}
                type="button"
                className="fc-sheet-close"
                onClick={closeSheet}
                aria-label="Close city detail"
              >
                <span aria-hidden="true">✕</span>
                <span>Close</span>
              </button>
            </div>

            <div className="fc-sheet-content">
              <header className="fc-report-hero">
                <div className="fc-kicker">
                  {activeCity.region} · {activeCity.country}
                </div>
                <h2 id="fc-sheet-heading">{activeCity.city}</h2>
                <p className="fc-lede">
                  {activeObservedTotal !== null ? (
                    <>
                      Observed flight + hotel for two is{' '}
                      <strong className="fc-lede-price">
                        {formatUsd(activeObservedTotal)}
                      </strong>{' '}
                      on {activeSample?.dateLabel ?? activeCity.alignedDate},{' '}
                      {nights} nights
                      {nights > 5
                        ? ' (hotel-nightly extrapolation)'
                        : ' (sampled)'}
                      .
                    </>
                  ) : (
                    <>
                      No bookable flight + hotel pair aligns on{' '}
                      {activeSample?.dateLabel ?? 'the sampled summer dates'} —
                      the gap is named honestly below.
                    </>
                  )}
                </p>

                {isLocalOfflinePhoto(activeCity.localPhotoPath) ? (
                  <figure className="fc-sheet-photo-fig">
                    <img
                      className="fc-sheet-photo"
                      src={activeCity.localPhotoPath}
                      alt={
                        activeCity.localPhotoAlt ??
                        `${activeCity.city}, ${activeCity.country}`
                      }
                      width={activeCity.localPhotoWidth ?? 900}
                      height={activeCity.localPhotoHeight ?? 600}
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

                <div className="fc-meta-pills" aria-label="Trip snapshot">
                  <span className="fc-meta-pill">
                    Home → {activeCity.city} ·{' '}
                    {activeSample?.dateLabel ?? 'Jun–Aug 2027'}
                  </span>
                  <span className="fc-meta-pill">
                    Stay · {(cityDetail?.hood ?? 'Central quarter').split(';')[0]}
                  </span>
                  <span className="fc-meta-pill">2 travelers · 1 room</span>
                </div>

                {cityDetail?.entry ? (
                  <div className="fc-entry-pill">
                    <strong>Entry:</strong> {cityDetail.entry}
                  </div>
                ) : null}

                <nav
                  className="fc-report-nav"
                  aria-label="City report sections"
                >
                  <button
                    type="button"
                    className={`fc-tab-btn${activeJumpFold === 'dates' ? ' is-active' : ''}`}
                    onClick={() => jumpToFold('dates', 'fc-sec-dates')}
                  >
                    6 Dates
                  </button>
                  <button
                    type="button"
                    className={`fc-tab-btn${activeJumpFold === 'stays' ? ' is-active' : ''}`}
                    onClick={() => jumpToFold('stays', 'fc-sec-stays')}
                  >
                    Stays &amp; flights
                  </button>
                  <button
                    type="button"
                    className={`fc-tab-btn${activeJumpFold === 'excursions' ? ' is-active' : ''}`}
                    onClick={() => jumpToFold('excursions', 'fc-sec-excursions')}
                  >
                    Excursions
                  </button>
                  <button
                    type="button"
                    className={`fc-tab-btn${activeJumpFold === 'days' ? ' is-active' : ''}`}
                    onClick={() => jumpToFold('days', 'fc-sec-days')}
                  >
                    Day-by-day
                  </button>
                  <button
                    type="button"
                    className={`fc-tab-btn${activeJumpFold === 'traps' ? ' is-active' : ''}`}
                    onClick={() => jumpToFold('traps', 'fc-sec-traps')}
                  >
                    Entry &amp; traps
                  </button>
                </nav>

                {/* Compact Interactive Controls Row: Stay length + Split cost */}
                <div className="fc-report-controls">
                  <div className="fc-ctrl-group">
                    <span className="fc-ctrl-label">Stay</span>
                    <div
                      className="fc-seg-track"
                      role="group"
                      aria-label="City report stay length"
                    >
                      {([5, 7, 10, 14] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          className="fc-seg-btn"
                          aria-pressed={nights === n}
                          onClick={() => setNights(n)}
                        >
                          {n}n
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="fc-ctrl-group">
                    <span className="fc-ctrl-label">Split</span>
                    <div
                      className="fc-seg-track"
                      role="group"
                      aria-label="Split cost across travelers"
                    >
                      {([1, 2, 3, 4] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          className="fc-seg-btn"
                          aria-pressed={splitWays === w}
                          onClick={() => setSplitWays(w)}
                        >
                          {w === 1 ? '1 person' : `${w} ways`}
                        </button>
                      ))}
                    </div>
                    {perPersonUsd !== null ? (
                      <span
                        className="fc-split-readout"
                        aria-live="polite"
                        aria-atomic="true"
                      >
                        ≈ {formatUsd(perPersonUsd)} / person
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="fc-report-banner">
                  <strong>Prices checked 14–15 Dec 2026</strong>{' '}
                  (cached-observed sampled dates, REFRESH_PAUSED=true). Ground,
                  food, and excursions stay separate from the observed flight +
                  hotel total.
                </div>
              </header>

              {detailLoading ? (
                <p className="fc-sheet-loading" role="status" aria-live="polite">
                  Loading 6-date observations and excursions…
                </p>
              ) : null}

              <div className="fc-folds">
                {/* 1. Stays & Flights for Selected Date (Open by default) */}
                <details
                  id="fc-sec-stays"
                  className="fc-fold"
                  open={openFolds.stays}
                  onToggle={(e) =>
                    handleFoldToggle('stays', e.currentTarget.open)
                  }
                >
                  <summary className="fc-fold-summary">
                    <div className="fc-fold-head">
                      <span className="fc-fold-title">Stays &amp; flights</span>
                      <span className="fc-fold-sub">{staysSummary}</span>
                    </div>
                    <span className="fc-fold-chev" aria-hidden="true">
                      ▾
                    </span>
                  </summary>
                  <div className="fc-fold-body">
                    {/* Flight Card */}
                    <div className="fc-subcard">
                      <div className="fc-subcard-head">
                        <strong>Flight (roundtrip for 2)</strong>
                        {activeSample?.flight ? (
                          <span className="fc-badge aligned">
                            {formatUsd(
                              Math.round(activeSample.flight.farePpUsd * 2)
                            )}
                          </span>
                        ) : (
                          <span className="fc-badge gap">Named gap</span>
                        )}
                      </div>
                      {activeSample?.flight ? (
                        <div className="fc-subcard-body">
                          <div>
                            <strong>{activeSample.flight.airline}</strong> ·{' '}
                            {activeSample.flight.stops === 0
                              ? 'Nonstop'
                              : `${activeSample.flight.stops} stop(s)`}{' '}
                            · {activeSample.flight.cabin} ·{' '}
                            {formatUsd(activeSample.flight.farePpUsd)}/person
                          </div>
                          <div className="fc-sub-meta">
                            Source: {activeSample.flight.source} · Checked{' '}
                            {activeSample.flight.checkedAt}
                            {activeSample.flight.url ? (
                              <>
                                {' · '}
                                <a
                                  href={safeUrl(activeSample.flight.url)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Verify airline fare ↗
                                </a>
                              </>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <p className="fc-sub-meta">
                          No identity-complete flight quote captured for this
                          sampled date.
                        </p>
                      )}
                    </div>

                    {/* Hotel Cards */}
                    <div className="fc-subcard">
                      <div className="fc-subcard-head">
                        <strong>
                          Checked hotels ({nights} nights
                          {nights > 5 ? ', extrapolated from 5n nightly' : ''})
                        </strong>
                        {activeHotel ? (
                          <span className="fc-badge aligned">
                            {formatUsd(
                              Math.round(activeHotel.nightlyUsd * nights)
                            )}
                          </span>
                        ) : (
                          <span className="fc-badge gap">Named gap</span>
                        )}
                      </div>
                      {activeSample && activeSample.hotels.length > 0 ? (
                        <div className="fc-hotel-picks">
                          {activeSample.hotels.map((h, hIdx) => {
                            const picked = hIdx === selectedHotelIdx;
                            return (
                              <div
                                key={`${h.name}-${hIdx}`}
                                className={`fc-hotel-pick${picked ? ' active' : ''}`}
                              >
                                <button
                                  type="button"
                                  className="fc-hotel-pick-btn"
                                  aria-pressed={picked}
                                  onClick={() => setSelectedHotelIdx(hIdx)}
                                >
                                  <span
                                    className={`fc-radio-dot${picked ? ' is-on' : ''}`}
                                    aria-hidden="true"
                                  />
                                  <div className="fc-hp-main">
                                    <strong>{h.name}</strong>
                                    <div className="fc-sub-meta">
                                      {h.area || activeCity.city}
                                      {h.stars ? ` · ${h.stars}★` : ''}
                                      {h.rating ? ` · ${h.rating}/10` : ''}
                                      {h.refundable ? ' · Refundable' : ''}
                                    </div>
                                  </div>
                                  <div className="fc-hp-price">
                                    <strong>
                                      {formatUsd(
                                        Math.round(h.nightlyUsd * nights)
                                      )}
                                    </strong>
                                    <span>
                                      {formatUsd(Math.round(h.nightlyUsd))}/nt
                                    </span>
                                  </div>
                                </button>
                                <div className="fc-sub-meta fc-hp-source">
                                  Source: {h.source}
                                  {h.url ? (
                                    <>
                                      {' · '}
                                      <a
                                        href={safeUrl(h.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                      >
                                        Inspect hotel listing ↗
                                      </a>
                                    </>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="fc-sub-meta">
                          No identity-complete hotel quote captured for this
                          date.
                          {cityDetail?.hotelBandUsd ? (
                            <>
                              {' '}
                              Planning reference band (quarantined estimate, not
                              a quote): {formatUsd(cityDetail.hotelBandUsd[0])}–
                              {formatUsd(cityDetail.hotelBandUsd[1])}/night.
                            </>
                          ) : null}
                        </p>
                      )}
                    </div>
                  </div>
                </details>

                {/* 2. Compare all 6 sampled dates (Collapsed by default) */}
                {cityDetail ? (
                  <details
                    id="fc-sec-dates"
                    className="fc-fold"
                    open={openFolds.dates}
                    onToggle={(e) =>
                      handleFoldToggle('dates', e.currentTarget.open)
                    }
                  >
                    <summary className="fc-fold-summary">
                      <div className="fc-fold-head">
                        <span className="fc-fold-title">
                          Compare all 6 sampled dates
                        </span>
                        <span className="fc-fold-sub">{datesSummary}</span>
                      </div>
                      <span className="fc-fold-chev" aria-hidden="true">
                        ▾
                      </span>
                    </summary>
                    <div className="fc-fold-body">
                      <p className="fc-sec-sub">
                        Tap a date to inspect its exact checked flight and hotel
                        quotes. Unaligned dates stay named gaps.
                      </p>
                      <div className="fc-date-grid">
                        {cityDetail.samples.map((slot, idx) => {
                          const slotUsd =
                            slot.flight && slot.hotels[0]
                              ? Math.round(
                                  2 * slot.flight.farePpUsd +
                                    nights * slot.hotels[0].nightlyUsd
                                )
                              : null;
                          const active = idx === selectedSampleIdx;
                          return (
                            <button
                              key={slot.isoDate}
                              type="button"
                              className={`fc-date-cell${slotUsd !== null ? ' aligned' : ' gap'}`}
                              aria-pressed={active}
                              onClick={() => {
                                setSelectedSampleIdx(idx);
                                setSelectedHotelIdx(0);
                              }}
                            >
                              <span className="fc-dc-head">
                                <span className="fc-dc-date">
                                  {slot.dateLabel}
                                </span>
                                <span
                                  className={`fc-align-dot${slotUsd !== null ? ' is-aligned' : ''}`}
                                  aria-hidden="true"
                                />
                              </span>
                              <span className="fc-dc-price">
                                {slotUsd !== null
                                  ? formatUsd(slotUsd)
                                  : 'Gap — no total'}
                              </span>
                              <span className="fc-dc-meta">
                                {slot.flight && slot.hotels[0]
                                  ? `${slot.flight.airline} + ${slot.hotels[0].name}`
                                  : slot.gapReason ?? 'Unaligned'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </details>
                ) : null}

                {/* 3. Excursions & sights (Open by default, first 4 shown) */}
                {cityDetail && cityDetail.excursions.length > 0 ? (
                  <details
                    id="fc-sec-excursions"
                    className="fc-fold"
                    open={openFolds.excursions}
                    onToggle={(e) =>
                      handleFoldToggle('excursions', e.currentTarget.open)
                    }
                  >
                    <summary className="fc-fold-summary">
                      <div className="fc-fold-head">
                        <span className="fc-fold-title">
                          Excursions &amp; sights
                        </span>
                        <span className="fc-fold-sub">
                          {enabledExcIds.length}/{cityDetail.excursions.length}{' '}
                          selected · {formatUsd(activeExcursionsUsdFor2)}{' '}
                          advisory (separate)
                        </span>
                      </div>
                      <span className="fc-fold-chev" aria-hidden="true">
                        ▾
                      </span>
                    </summary>
                    <div className="fc-fold-body">
                      <p className="fc-sec-sub">
                        Toggle sights to anchor your day-by-day outline.
                        Excursion costs stay separate from the observed flight +
                        hotel total.
                      </p>
                      <div className="fc-exc-list">
                        {(showAllExcursions
                          ? cityDetail.excursions
                          : cityDetail.excursions.slice(0, 4)
                        ).map((ex) => {
                          const on = enabledExcIds.includes(ex.id);
                          const p = ex.photo;
                          const spritePosPct =
                            p && p.count > 1 ? (p.pos / (p.count - 1)) * 100 : 0;
                          return (
                            <article
                              key={ex.id}
                              className={`fc-exc-row${on ? ' is-on' : ''}`}
                            >
                              <div className="fc-exc-thumb-wrap">
                                {p && isLocalOfflinePhoto(p.spriteUrl) ? (
                                  <span
                                    className="fc-exc-sprite"
                                    role="img"
                                    aria-label={p.alt}
                                    style={{
                                      backgroundImage: `url(${p.spriteUrl})`,
                                      backgroundSize: `${p.count * 100}% auto`,
                                      backgroundPosition: `${spritePosPct}% 50%`,
                                    }}
                                  />
                                ) : (
                                  <span className="fc-exc-thumb-gap">
                                    Photo withheld
                                  </span>
                                )}
                              </div>
                              <div className="fc-exc-body">
                                <div className="fc-exc-top">
                                  <strong className="fc-exc-name">
                                    {ex.name}
                                  </strong>
                                  <span className="fc-exc-price">
                                    {ex.priceUsd === 0
                                      ? 'Free'
                                      : `${formatUsd(ex.priceUsd)}/pp`}
                                  </span>
                                  <button
                                    type="button"
                                    className={`fc-exc-check${on ? ' is-on' : ''}`}
                                    aria-pressed={on}
                                    onClick={() => toggleCityExcursion(ex.id)}
                                  >
                                    {on ? '✓ Included' : '+ Add'}
                                  </button>
                                </div>
                                {ex.sensory ? (
                                  <div className="fc-exc-sensory">
                                    {ex.sensory}
                                  </div>
                                ) : null}
                                {ex.duration || ex.verdict || ex.bookingTip ? (
                                  <div className="fc-exc-tip">
                                    {ex.duration ? `${ex.duration} · ` : ''}
                                    {ex.verdict || ex.bookingTip}
                                  </div>
                                ) : null}
                                {p ? (
                                  <div className="fc-exc-credit">
                                    {p.actual
                                      ? 'Actual place'
                                      : 'Illustrative city view'}
                                    {p.attribution ? ` · ${p.attribution}` : ''}
                                  </div>
                                ) : null}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                      {cityDetail.excursions.length > 4 ? (
                        <button
                          type="button"
                          className="fc-exc-more-btn"
                          onClick={() => setShowAllExcursions((v) => !v)}
                        >
                          {showAllExcursions
                            ? 'Show fewer excursions'
                            : `Show all ${cityDetail.excursions.length} excursions`}
                        </button>
                      ) : null}
                    </div>
                  </details>
                ) : null}

                {/* 4. Day-by-day outline (Collapsed by default) */}
                {cityDetail ? (
                  <details
                    id="fc-sec-days"
                    className="fc-fold"
                    open={openFolds.days}
                    onToggle={(e) =>
                      handleFoldToggle('days', e.currentTarget.open)
                    }
                  >
                    <summary className="fc-fold-summary">
                      <div className="fc-fold-head">
                        <span className="fc-fold-title">
                          Day-by-day outline
                        </span>
                        <span className="fc-fold-sub">
                          {nights} nights · {enabledExcIds.length} anchored sight
                          {enabledExcIds.length === 1 ? '' : 's'}, rest
                          unscripted
                        </span>
                      </div>
                      <span className="fc-fold-chev" aria-hidden="true">
                        ▾
                      </span>
                    </summary>
                    <div className="fc-fold-body">
                      <ol className="fc-day-list">
                        <li>
                          <span className="fc-day-badge">Day 0</span>
                          <span>
                            <strong>Arrival:</strong> Settle into{' '}
                            {cityDetail.hood.split(';')[0]}, easy evening
                            neighborhood walk.
                          </span>
                        </li>
                        {Array.from(
                          { length: Math.min(nights - 1, 7) },
                          (_, d) => {
                            const pickedExcs = cityDetail.excursions.filter(
                              (e) => enabledExcIds.includes(e.id)
                            );
                            const anchor =
                              pickedExcs[d % Math.max(1, pickedExcs.length)];
                            return (
                              <li key={d}>
                                <span className="fc-day-badge">
                                  Day {d + 1}
                                </span>
                                <span>
                                  {anchor
                                    ? `${anchor.name} — one anchor, rest unscripted.`
                                    : `Unscripted neighborhood wandering in ${cityDetail.hood.split(';')[0]}.`}
                                </span>
                              </li>
                            );
                          }
                        )}
                        <li>
                          <span className="fc-day-badge">Day {nights}</span>
                          <span>
                            <strong>Departure:</strong> Slow morning, checkout
                            after {nights} nights.
                          </span>
                        </li>
                      </ol>
                    </div>
                  </details>
                ) : null}

                {/* 5. Entry, best months & local traps (Collapsed by default) */}
                <details
                  id="fc-sec-traps"
                  className="fc-fold"
                  open={openFolds.traps}
                  onToggle={(e) =>
                    handleFoldToggle('traps', e.currentTarget.open)
                  }
                >
                  <summary className="fc-fold-summary">
                    <div className="fc-fold-head">
                      <span className="fc-fold-title">
                        Entry, best months &amp; local traps
                      </span>
                      <span className="fc-fold-sub">
                        Best: {activeCity.bestSeason}
                        {cityDetail?.trap ? ' · Local trap noted' : ''}
                      </span>
                    </div>
                    <span className="fc-fold-chev" aria-hidden="true">
                      ▾
                    </span>
                  </summary>
                  <div className="fc-fold-body">
                    <div className="fc-subcard fc-traps-card">
                      {cityDetail?.entry ? (
                        <p className="fc-trap-row">
                          <strong>Entry:</strong> {cityDetail.entry}
                        </p>
                      ) : null}
                      <p className="fc-trap-row">
                        <strong>Best season:</strong> {activeCity.bestSeason}
                      </p>
                      {cityDetail?.hood ? (
                        <p className="fc-trap-row">
                          <strong>Where to stay:</strong> {cityDetail.hood}
                        </p>
                      ) : null}
                      {cityDetail?.trap ? (
                        <p className="fc-trap-row fc-trap-warn">
                          <strong>Watch out for:</strong> {cityDetail.trap}
                        </p>
                      ) : null}
                      <div className="fc-outbound-links">
                        <a
                          className="fc-outbound-btn"
                          href={`https://www.google.com/travel/flights?q=Flights+to+${encodeURIComponent(activeCity.city)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Google Flights ↗
                        </a>
                        <a
                          className="fc-outbound-btn"
                          href={`https://www.booking.com/searchresults.html?ss=${encodeURIComponent(`${activeCity.city}, ${activeCity.country}`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Booking.com ↗
                        </a>
                      </div>
                    </div>
                  </div>
                </details>
              </div>
            </div>

            {/* Frosted Sticky Bottom Bar inside City Sheet */}
            <div className="fc-sheet-sticky">
              <div className="fc-ss-left">
                <div className="fc-ss-label">
                  {activeObservedTotal !== null
                    ? `Observed flight + hotel (${nights}n, 2 travelers)`
                    : 'Named gap — unaligned components excluded'}
                </div>
                {activeExcursionsUsdFor2 > 0 ? (
                  <div className="fc-ss-sub">
                    + {formatUsd(activeExcursionsUsdFor2)} advisory excursions
                    (separate)
                  </div>
                ) : null}
              </div>
              <div className="fc-ss-right" aria-live="polite" aria-atomic="true">
                <div className="fc-ss-total">
                  {activeObservedTotal !== null
                    ? formatUsd(activeObservedTotal)
                    : 'No total'}
                </div>
                {splitWays > 1 && perPersonUsd !== null ? (
                  <div className="fc-ss-split">
                    ≈ {formatUsd(perPersonUsd)} / person ({splitWays} ways)
                  </div>
                ) : null}
              </div>
            </div>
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
