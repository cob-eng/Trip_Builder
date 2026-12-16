import { TRAVELPAYOUTS_AIRLINE_NAMES } from './data/travelpayouts-airlines.js';

/**
 * Resolves a 2- or 3-letter airline IATA code (or slash-separated composite like "TP/DL")
 * into its human-readable English airline name using Travelpayouts' static carrier catalog.
 */
export function resolveAirlineName(code: string | null | undefined): string | null {
  if (!code) return null;
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) return null;

  if (trimmed.includes('/')) {
    const parts = trimmed
      .split('/')
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    if (parts.length === 0) return null;
    const names = parts.map((p) => TRAVELPAYOUTS_AIRLINE_NAMES[p] ?? p);
    return names.join(' / ');
  }

  return TRAVELPAYOUTS_AIRLINE_NAMES[trimmed] ?? null;
}

/**
 * Formats a carrier code into a clean UI label, e.g.:
 *   "EI" -> "Aer Lingus (EI)"
 *   "TP/DL" -> "TAP Air Portugal / Delta Air Lines"
 *   "ZZZ" -> "ZZZ"
 */
export function formatAirlineLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  const trimmed = code.trim().toUpperCase();
  if (!trimmed) return null;

  if (trimmed.includes('/')) {
    return resolveAirlineName(trimmed) ?? trimmed;
  }

  const name = TRAVELPAYOUTS_AIRLINE_NAMES[trimmed];
  return name ? `${name} (${trimmed})` : trimmed;
}
