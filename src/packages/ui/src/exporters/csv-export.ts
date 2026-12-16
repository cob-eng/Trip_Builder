import type {
  HotelOption,
  PresetTier,
  QuarantinedItem,
  RobbieTripModel,
  TripSelectionState,
  TripTotalBreakdown,
  TruthLabel,
} from '../types.js';

export const VERIFIED_TRUTH_LABELS: ReadonlySet<TruthLabel> = new Set([
  'live',
  'cached',
  'manual',
]);

export function isVerifiedTruthLabel(label: TruthLabel): boolean {
  return VERIFIED_TRUTH_LABELS.has(label);
}

export function createDefaultSelection(trip: RobbieTripModel): TripSelectionState {
  const selectedHotelByStop: Record<string, string> = {};
  const splitByStop: Record<string, boolean> = {};
  for (const stop of trip.stops) {
    const presetHotelId =
      stop.defaultHotelByPreset[trip.defaultPreset] ??
      stop.hotels[0]?.id ??
      '';
    selectedHotelByStop[stop.id] = presetHotelId;
    splitByStop[stop.id] = false;
  }

  const baselineShape =
    trip.shapes.find((s) => s.mode === 'baseline') ?? trip.shapes[0];

  return {
    preset: trip.defaultPreset,
    selectedHotelByStop,
    splitByStop,
    selectedShapeId: baselineShape ? baselineShape.id : '',
    eraserEnabled: false,
    enabledExcursionIds: trip.excursions
      .filter((exc) => exc.defaultEnabled)
      .map((exc) => exc.id),
    selectedExtensionIds: trip.extensions
      .filter((ext) => ext.defaultSelected === true)
      .map((ext) => ext.id),
  };
}

export function applyPresetSelection(
  trip: RobbieTripModel,
  preset: PresetTier,
  current?: TripSelectionState
): TripSelectionState {
  const base = current ?? createDefaultSelection(trip);
  const nextHotels: Record<string, string> = { ...base.selectedHotelByStop };
  for (const stop of trip.stops) {
    const pick =
      stop.defaultHotelByPreset[preset] ??
      stop.hotels.find((h) => h.tier === preset)?.id ??
      stop.hotels[0]?.id ??
      '';
    nextHotels[stop.id] = pick;
  }
  return {
    ...base,
    preset,
    selectedHotelByStop: nextHotels,
  };
}

export function resolveSelectedHotel(
  trip: RobbieTripModel,
  stopId: string,
  selection: TripSelectionState
): HotelOption | undefined {
  const stop = trip.stops.find((s) => s.id === stopId);
  if (!stop) return undefined;
  const pickedId = selection.selectedHotelByStop[stop.id];
  return stop.hotels.find((h) => h.id === pickedId) ?? stop.hotels[0];
}

export function roundUsd(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure truth-enforcing total calculation.
 * - Strictly excludes 'estimate' and 'gap' dollars from verified totals.
 * - Caps hotel credits so a stop never produces negative net hotel spend.
 * - Relabels total as Partial Total whenever any selected stop, shape, or hop
 *   contains unpriced nights or quarantined gaps/estimates.
 */
export function computeTripTotals(
  trip: RobbieTripModel,
  selection: TripSelectionState
): TripTotalBreakdown {
  let hotelsGrossUsd = 0;
  let hotelsCreditsUsd = 0;
  let hopsUsd = 0;
  let excursionsUsd = 0;
  let shapeDeltaUsd = 0;

  const unpricedReasons: string[] = [];
  const shortExclusions: string[] = [];
  const quarantinedItems: QuarantinedItem[] = [];

  // 1. Hotels per stop
  for (const stop of trip.stops) {
    const hotel = resolveSelectedHotel(trip, stop.id, selection);
    if (!hotel) {
      unpricedReasons.push(`${stop.city}: no hotel selected`);
      shortExclusions.push(`${stop.city} hotel`);
      continue;
    }

    const useSplit = Boolean(
      selection.splitByStop[stop.id] && hotel.splitEligible
    );
    const effectiveGross =
      useSplit && typeof hotel.splitGrossUsd === 'number'
        ? hotel.splitGrossUsd
        : hotel.grossUsd;
    const rawCredit =
      useSplit && typeof hotel.splitCreditUsd === 'number'
        ? hotel.splitCreditUsd
        : hotel.creditUsd;

    if (
      !isVerifiedTruthLabel(hotel.provenance.truthLabel) ||
      effectiveGross === null ||
      !Number.isFinite(effectiveGross)
    ) {
      const label =
        hotel.provenance.truthLabel === 'estimate' ? 'estimate' : 'gap';
      unpricedReasons.push(
        `${stop.city} hotel (${hotel.name}) is ${label} — excluded from total`
      );
      shortExclusions.push(`${stop.city} hotel`);
      quarantinedItems.push({
        label: `${stop.city} — ${hotel.name}`,
        reason:
          hotel.provenance.note ??
          `Hotel price labeled '${label}' and quarantined out of verified total.`,
        truthLabel: label,
        unsummedAmountUsd: effectiveGross,
      });
      continue;
    }

    const cappedCredit = Math.max(0, Math.min(rawCredit, effectiveGross));
    hotelsGrossUsd += effectiveGross;
    hotelsCreditsUsd += cappedCredit;
  }

  const hotelsNetUsd = Math.max(0, roundUsd(hotelsGrossUsd - hotelsCreditsUsd));

  // 2. Selected itinerary shape
  const activeShape = trip.shapes.find(
    (s) => s.id === selection.selectedShapeId
  );
  if (activeShape) {
    if (
      activeShape.unpricedNights > 0 ||
      !isVerifiedTruthLabel(activeShape.truthLabel) ||
      activeShape.deltaUsd === null
    ) {
      const label = activeShape.truthLabel === 'estimate' ? 'estimate' : 'gap';
      const detail =
        activeShape.unpricedNights > 0
          ? `${activeShape.title} adds ${activeShape.unpricedNights} unpriced night(s)`
          : `${activeShape.title} delta is ${label} (excluded)`;
      unpricedReasons.push(detail);
      const afterNights = activeShape.title.match(/nights?\s+(.+)$/i)?.[1]?.trim();
      const shapeTag =
        activeShape.unpricedNights > 0
          ? afterNights
            ? `+${activeShape.unpricedNights}n ${afterNights}`
            : `+${activeShape.unpricedNights}n shape`
          : activeShape.title.split(':')[0]!.trim();
      shortExclusions.push(shapeTag);
      quarantinedItems.push({
        label: `Shape: ${activeShape.title}`,
        reason: detail,
        truthLabel: label,
        unsummedAmountUsd: activeShape.deltaUsd,
      });
    } else {
      shapeDeltaUsd = activeShape.deltaUsd;
    }
  }

  // 3. Transport hops
  for (const hop of trip.hops) {
    if (
      !isVerifiedTruthLabel(hop.truthLabel) ||
      hop.fareUsd === null ||
      !Number.isFinite(hop.fareUsd)
    ) {
      const label = hop.truthLabel === 'estimate' ? 'estimate' : 'gap';
      unpricedReasons.push(
        `Hop ${hop.fromCity} → ${hop.toCity} is ${label} (${hop.gapReason ?? 'unpriced'})`
      );
      shortExclusions.push(
        hop.fromCity.toLowerCase().includes('home')
          ? 'open-jaw flight'
          : `${hop.fromCity}→${hop.toCity}`
      );
      quarantinedItems.push({
        label: `Hop: ${hop.fromCity} → ${hop.toCity}`,
        reason: hop.gapReason ?? `Fare labeled '${label}', excluded from total.`,
        truthLabel: label,
        unsummedAmountUsd: hop.fareUsd,
      });
    } else {
      hopsUsd += hop.fareUsd;
    }
  }

  // 4. Enabled excursions
  const enabledSet = new Set(selection.enabledExcursionIds);
  for (const exc of trip.excursions) {
    if (!enabledSet.has(exc.id)) continue;
    if (
      !isVerifiedTruthLabel(exc.truthLabel) ||
      exc.priceUsd === null ||
      !Number.isFinite(exc.priceUsd)
    ) {
      const label = exc.truthLabel === 'estimate' ? 'estimate' : 'gap';
      unpricedReasons.push(
        `Excursion "${exc.title}" is ${label} — excluded from total`
      );
      shortExclusions.push(`${exc.city} excursion`);
      quarantinedItems.push({
        label: `Excursion: ${exc.title}`,
        reason: `Excursion labeled '${label}', quarantined out of total.`,
        truthLabel: label,
        unsummedAmountUsd: exc.priceUsd,
      });
    } else {
      excursionsUsd += exc.priceUsd;
    }
  }

  // 5. Selected extension scout ideas (strictly quarantined out of totals)
  const selectedExtSet = new Set(selection.selectedExtensionIds);
  for (const ext of trip.extensions) {
    if (!selectedExtSet.has(ext.id)) continue;
    unpricedReasons.push(`Extension "${ext.title}" is unpriced (${ext.gapReason})`);
    shortExclusions.push(
      ext.title.split('(')[0]!.trim().slice(0, 26)
    );
    quarantinedItems.push({
      label: `Extension: ${ext.title}`,
      reason: `${ext.gapReason}. ${ext.estimatedDeltaNote}`,
      truthLabel: ext.truthLabel,
      unsummedAmountUsd: null,
    });
  }

  const verifiedGrossUsd = roundUsd(
    hotelsGrossUsd + hopsUsd + excursionsUsd + shapeDeltaUsd
  );
  const preEraserNet = Math.max(0, roundUsd(verifiedGrossUsd - hotelsCreditsUsd));

  // 6. Eraser / points offset (capped at remaining verified net cash)
  const rawEraser =
    selection.eraserEnabled && trip.eraserOption
      ? Math.max(0, trip.eraserOption.maxOffsetUsd)
      : 0;
  const eraserOffsetUsd = roundUsd(Math.min(rawEraser, preEraserNet));

  const verifiedCreditsUsd = roundUsd(hotelsCreditsUsd + eraserOffsetUsd);
  const verifiedNetUsd = Math.max(0, roundUsd(verifiedGrossUsd - verifiedCreditsUsd));

  const isPartialTotal = unpricedReasons.length > 0;
  const excludedCount = unpricedReasons.length;
  const exclusionSummary =
    shortExclusions.length > 0
      ? ` (${shortExclusions.slice(0, 2).join(', ')}${shortExclusions.length > 2 ? `, +${shortExclusions.length - 2} more` : ''})`
      : '';
  const totalLabel = isPartialTotal
    ? `Partial total · ${excludedCount} unpriced ${excludedCount === 1 ? 'item' : 'items'} excluded${exclusionSummary}`
    : 'Verified selected total (net after capped credits)';

  return {
    hotelsGrossUsd: roundUsd(hotelsGrossUsd),
    hotelsCreditsUsd: roundUsd(hotelsCreditsUsd),
    hotelsNetUsd,
    hopsUsd: roundUsd(hopsUsd),
    excursionsUsd: roundUsd(excursionsUsd),
    shapeDeltaUsd: roundUsd(shapeDeltaUsd),
    eraserOffsetUsd,
    verifiedGrossUsd,
    verifiedCreditsUsd,
    verifiedNetUsd,
    isPartialTotal,
    totalLabel,
    unpricedReasons,
    quarantinedItems,
  };
}

/**
 * RFC-4180 CSV cell escaping with spreadsheet formula-injection protection.
 * Any non-numeric string starting with '=', '+', '-', '@', '\t', or '\r'
 * (even after leading spaces) is neutralized with a leading single quote (').
 */
export function escapeCsvCell(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) {
    return '';
  }

  let text = typeof value === 'number' ? formatUsdPlain(value) : String(value);

  if (typeof value === 'string') {
    const trimmedLeading = text.replace(/^[\s]+/, '');
    const firstChar = trimmedLeading.charAt(0);
    if (
      firstChar === '=' ||
      firstChar === '+' ||
      firstChar === '-' ||
      firstChar === '@' ||
      text.startsWith('\t') ||
      text.startsWith('\r') ||
      text.startsWith('\n')
    ) {
      text = `'${text}`;
    }
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatUsdPlain(amount: number): string {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

export function formatUsd(amount: number): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `−$${formatted}` : `$${formatted}`;
}

export function formatSignedUsd(amount: number): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  if (safe === 0) return '$0';
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return safe > 0 ? `+$${formatted}` : `−$${formatted}`;
}

function csvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map((cell) => escapeCsvCell(cell)).join(',');
}

/**
 * Exports the current trip selection as an RFC-4180 CSV ledger.
 * Exact columns: ["Stop","Dates","Hotel","Gross USD","Credits","Note"]
 * - Strictly excludes 'estimate' and 'gap' dollars from numeric price cells & totals.
 * - Relabels total row as Partial Total when any selected item/shape has unpriced nights or gaps.
 * - Lists every enabled excursion with source + URL + checked date.
 * - Emits explicit Gap rows with empty Gross USD and Credits cells.
 */
export function exportPlanCsv(
  trip: RobbieTripModel,
  selection: TripSelectionState
): string {
  const totals = computeTripTotals(trip, selection);
  const rows: string[] = [];

  rows.push(
    csvRow(['Stop', 'Dates', 'Hotel', 'Gross USD', 'Credits', 'Note'])
  );

  // 1. Stops & Hotels
  for (const stop of trip.stops) {
    const hotel = resolveSelectedHotel(trip, stop.id, selection);
    if (!hotel) {
      rows.push(
        csvRow([
          stop.city,
          stop.datesLabel,
          'Gap: No hotel selected',
          '',
          '',
          'GAP — unpriced stop excluded from total',
        ])
      );
      continue;
    }

    const useSplit = Boolean(
      selection.splitByStop[stop.id] && hotel.splitEligible
    );
    const effectiveGross =
      useSplit && typeof hotel.splitGrossUsd === 'number'
        ? hotel.splitGrossUsd
        : hotel.grossUsd;
    const rawCredit =
      useSplit && typeof hotel.splitCreditUsd === 'number'
        ? hotel.splitCreditUsd
        : hotel.creditUsd;

    if (
      !isVerifiedTruthLabel(hotel.provenance.truthLabel) ||
      effectiveGross === null
    ) {
      rows.push(
        csvRow([
          stop.city,
          stop.datesLabel,
          `Gap: ${hotel.name}`,
          '',
          '',
          `EXCLUDED (${hotel.provenance.truthLabel.toUpperCase()} — not in total) | Source: ${hotel.provenance.source} | Checked: ${hotel.provenance.checkedAt}`,
        ])
      );
      continue;
    }

    const cappedCredit = Math.max(0, Math.min(rawCredit, effectiveGross));
    const notes: string[] = [
      `Truth: ${hotel.provenance.truthLabel}`,
      `Source: ${hotel.provenance.source}`,
      `Checked: ${hotel.provenance.checkedAt}`,
    ];
    if (useSplit) {
      notes.push(`2+2 Split active (${hotel.splitLabel ?? 'split stay'})`);
    }
    if (hotel.contingentCredit) {
      notes.push(
        `Contingent credit: ${hotel.contingentNote ?? 'verify offer terms'}`
      );
    }
    if (hotel.provenance.url) {
      notes.push(`URL: ${hotel.provenance.url}`);
    }

    rows.push(
      csvRow([
        stop.city,
        stop.datesLabel,
        hotel.name,
        roundUsd(effectiveGross),
        roundUsd(cappedCredit),
        notes.join(' | '),
      ])
    );
  }

  // 2. Shape alternative row (if non-baseline)
  const activeShape = trip.shapes.find(
    (s) => s.id === selection.selectedShapeId
  );
  if (activeShape && activeShape.mode !== 'baseline') {
    if (
      activeShape.unpricedNights > 0 ||
      !isVerifiedTruthLabel(activeShape.truthLabel) ||
      activeShape.deltaUsd === null
    ) {
      rows.push(
        csvRow([
          'Gap',
          'Shape adjustment',
          activeShape.title,
          '',
          '',
          `GAP — ${activeShape.unpricedNights} unpriced night(s); excluded from total. Give-up: ${activeShape.giveUp}. ${activeShape.sourceNote}`,
        ])
      );
    } else {
      rows.push(
        csvRow([
          'Itinerary Shape',
          'Trip-wide',
          activeShape.title,
          roundUsd(activeShape.deltaUsd),
          0,
          `Truth: ${activeShape.truthLabel} | Give-up: ${activeShape.giveUp} | ${activeShape.sourceNote}`,
        ])
      );
    }
  }

  // 3. Transport hops
  for (const hop of trip.hops) {
    if (!isVerifiedTruthLabel(hop.truthLabel) || hop.fareUsd === null) {
      rows.push(
        csvRow([
          'Gap',
          hop.datesLabel,
          `Hop: ${hop.fromCity} to ${hop.toCity} (${hop.mode})`,
          '',
          '',
          `GAP (${hop.truthLabel.toUpperCase()} — not in total): ${hop.gapReason ?? 'Unpriced hop'} | Source: ${hop.source} | Checked: ${hop.checkedAt}`,
        ])
      );
    } else {
      const hopNotes = [
        `Hop (${hop.mode}, ${hop.durationLabel})`,
        `Truth: ${hop.truthLabel}`,
        `Source: ${hop.source}`,
        `Checked: ${hop.checkedAt}`,
      ];
      if (hop.sourceUrl) hopNotes.push(`URL: ${hop.sourceUrl}`);
      rows.push(
        csvRow([
          `${hop.fromCity} -> ${hop.toCity}`,
          hop.datesLabel,
          `${hop.mode.toUpperCase()} transfer`,
          roundUsd(hop.fareUsd),
          0,
          hopNotes.join(' | '),
        ])
      );
    }
  }

  // 4. Enabled excursions (every enabled excursion lists source + URL + checked date)
  const enabledSet = new Set(selection.enabledExcursionIds);
  for (const exc of trip.excursions) {
    if (!enabledSet.has(exc.id)) continue;
    const excMeta = `Excursion (${exc.durationLabel}, ${exc.perGroupNote}) | Source: ${exc.source} | URL: ${exc.sourceUrl} | Checked: ${exc.checkedAt}`;
    if (!isVerifiedTruthLabel(exc.truthLabel) || exc.priceUsd === null) {
      rows.push(
        csvRow([
          'Gap',
          exc.city,
          `Excursion: ${exc.title}`,
          '',
          '',
          `EXCLUDED (${exc.truthLabel.toUpperCase()} — not in total) | ${excMeta}`,
        ])
      );
    } else {
      rows.push(
        csvRow([
          exc.city,
          'Excursion',
          exc.title,
          roundUsd(exc.priceUsd),
          0,
          `Truth: ${exc.truthLabel} | ${excMeta}`,
        ])
      );
    }
  }

  // 5. Eraser offset row (if enabled)
  if (selection.eraserEnabled && trip.eraserOption && totals.eraserOffsetUsd > 0) {
    rows.push(
      csvRow([
        'Payment Routing',
        'Trip-wide',
        trip.eraserOption.label,
        0,
        totals.eraserOffsetUsd,
        `${trip.eraserOption.contingent ? 'Contingent points/eraser offset' : 'Points/eraser offset'} | ${trip.eraserOption.note}`,
      ])
    );
  }

  // 6. Selected unpriced extensions -> explicit Gap rows with empty price cells
  const extSet = new Set(selection.selectedExtensionIds);
  for (const ext of trip.extensions) {
    if (!extSet.has(ext.id)) continue;
    rows.push(
      csvRow([
        'Gap',
        'Extension Scout',
        ext.title,
        '',
        '',
        `GAP (${ext.truthLabel.toUpperCase()} — not in total): ${ext.gapReason} | Give-up: ${ext.giveUp}`,
      ])
    );
  }

  // 7. Explicit Named Gaps with empty price cells
  for (const gap of trip.gaps) {
    rows.push(
      csvRow([
        'Gap',
        gap.code,
        gap.title,
        '',
        '',
        `GAP (excluded from total): ${gap.detail} | Affected: ${gap.affectedItem} | Action: ${gap.actionHint}`,
      ])
    );
  }

  // 8. Final Total / Partial Total row
  const totalRowLabel = totals.isPartialTotal
    ? 'PARTIAL TOTAL (verified items only; gaps & estimates excluded)'
    : 'VERIFIED TOTAL (net after capped credits)';
  const totalNote = totals.isPartialTotal
    ? `Net verified: ${formatUsd(totals.verifiedNetUsd)} | Partial total because: ${totals.unpricedReasons.join('; ')} | Checked: ${trip.checkedAt}`
    : `Net verified: ${formatUsd(totals.verifiedNetUsd)} | Freshness: ${trip.freshnessLabel} | ${trip.claimDisclaimer}`;

  rows.push(
    csvRow([
      totalRowLabel,
      trip.checkedAt,
      `Net USD: ${formatUsdPlain(totals.verifiedNetUsd)}`,
      totals.verifiedGrossUsd,
      totals.verifiedCreditsUsd,
      totalNote,
    ])
  );

  return rows.join('\r\n') + '\r\n';
}
