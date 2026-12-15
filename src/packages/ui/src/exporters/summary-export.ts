import type { RobbieTripModel, TripSelectionState } from '../types.js';
import {
  computeTripTotals,
  formatUsd,
  isVerifiedTruthLabel,
  resolveSelectedHotel,
} from './csv-export.js';

/**
 * Generates a clean, plain-text summary suitable for copy-to-clipboard or email.
 * Includes truth freshness, verified/partial total label, hotel picks, enabled excursions
 * with source + URL + checked date, and explicit named gaps.
 */
export function exportPlainSummary(
  trip: RobbieTripModel,
  selection: TripSelectionState
): string {
  const totals = computeTripTotals(trip, selection);
  const lines: string[] = [];

  lines.push(`${trip.title}`);
  lines.push(
    `Route: ${trip.routePills.map((p) => `${p.stop} (${p.nightsLabel})`).join(' -> ')}`
  );
  lines.push(`Freshness: ${trip.freshnessLabel} (checked ${trip.checkedAt})`);
  lines.push(`Claim scope: ${trip.claimDisclaimer}`);
  lines.push('');

  lines.push(`=== ${totals.totalLabel.toUpperCase()} ===`);
  lines.push(`Verified Gross: ${formatUsd(totals.verifiedGrossUsd)}`);
  lines.push(`Verified Credits & Offsets: -${formatUsd(totals.verifiedCreditsUsd)}`);
  lines.push(`Verified Net Total: ${formatUsd(totals.verifiedNetUsd)}`);
  if (totals.isPartialTotal) {
    lines.push(
      `PARTIAL TOTAL NOTICE: Unpriced/quarantined items excluded (${totals.unpricedReasons.join('; ')}).`
    );
  }
  lines.push('');

  lines.push('--- Stops & Hotel Picks ---');
  for (const stop of trip.stops) {
    const hotel = resolveSelectedHotel(trip, stop.id, selection);
    if (!hotel) {
      lines.push(`- ${stop.city} (${stop.datesLabel}): GAP (no hotel selected)`);
      continue;
    }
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

    if (!isVerifiedTruthLabel(hotel.provenance.truthLabel) || gross === null) {
      lines.push(
        `- ${stop.city} (${stop.datesLabel}): ${hotel.name} — EXCLUDED (${hotel.provenance.truthLabel}; not in total) [${hotel.provenance.source}, checked ${hotel.provenance.checkedAt}]`
      );
    } else {
      const cappedCredit = Math.max(0, Math.min(credit, gross));
      const net = Math.max(0, gross - cappedCredit);
      const splitTag = useSplit ? ' [2+2 split ON]' : '';
      const contingentTag = hotel.contingentCredit ? ' [contingent credit]' : '';
      lines.push(
        `- ${stop.city} (${stop.datesLabel}): ${hotel.name}${splitTag}${contingentTag} — Gross ${formatUsd(gross)}, Credit -${formatUsd(cappedCredit)}, Net ${formatUsd(net)} [${hotel.provenance.truthLabel}: ${hotel.provenance.source}, checked ${hotel.provenance.checkedAt}]`
      );
    }
  }
  lines.push('');

  const activeShape = trip.shapes.find(
    (s) => s.id === selection.selectedShapeId
  );
  if (activeShape) {
    lines.push('--- Selected Itinerary Shape ---');
    lines.push(
      `- ${activeShape.title} (${activeShape.truthLabel}): ${activeShape.summary} | Give-up: ${activeShape.giveUp}`
    );
    lines.push('');
  }

  lines.push('--- Getting Between Stops ---');
  for (const hop of trip.hops) {
    if (!isVerifiedTruthLabel(hop.truthLabel) || hop.fareUsd === null) {
      lines.push(
        `- ${hop.fromCity} -> ${hop.toCity} (${hop.datesLabel}): GAP (${hop.gapReason ?? 'unpriced'} — not in total)`
      );
    } else {
      lines.push(
        `- ${hop.fromCity} -> ${hop.toCity} (${hop.datesLabel}, ${hop.mode} ${hop.durationLabel}): ${formatUsd(hop.fareUsd)} [${hop.truthLabel}: ${hop.source}, checked ${hop.checkedAt}]`
      );
    }
  }
  lines.push('');

  const enabledExcs = trip.excursions.filter((exc) =>
    selection.enabledExcursionIds.includes(exc.id)
  );
  lines.push(`--- Enabled Excursions (${enabledExcs.length}) ---`);
  if (enabledExcs.length === 0) {
    lines.push('- None enabled');
  } else {
    for (const exc of enabledExcs) {
      const priceText =
        isVerifiedTruthLabel(exc.truthLabel) && exc.priceUsd !== null
          ? formatUsd(exc.priceUsd)
          : `EXCLUDED (${exc.truthLabel}, not in total)`;
      lines.push(
        `- [${exc.city}] ${exc.title}: ${priceText} (${exc.perGroupNote}) | Source: ${exc.source} (${exc.sourceUrl}), checked ${exc.checkedAt}`
      );
    }
  }
  lines.push('');

  lines.push('--- Named Gaps & Quarantined Items (Excluded from Total) ---');
  if (trip.gaps.length === 0 && totals.quarantinedItems.length === 0) {
    lines.push('- No named gaps in current selection.');
  } else {
    for (const gap of trip.gaps) {
      lines.push(
        `- [${gap.code}] ${gap.title}: ${gap.detail} (Action: ${gap.actionHint})`
      );
    }
    for (const item of totals.quarantinedItems) {
      lines.push(
        `- [${item.truthLabel.toUpperCase()} QUARANTINED] ${item.label}: ${item.reason}`
      );
    }
  }

  return lines.join('\n') + '\n';
}
