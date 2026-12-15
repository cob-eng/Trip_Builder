/**
 * Pure ES2022 URL-safe Base64/JSON plan-code encoder & decoder with schema
 * versioning and strict validation (CONTEXT.md §13, §14 #6).
 *
 * Zero Node (`Buffer`) or DOM (`btoa`/`atob`/`TextEncoder`) dependencies.
 */

import type { ElicitationAnswers } from './elicitation.js';
import type { PacePreset } from './types.js';

export const PLAN_CODE_SCHEMA_VERSION = 1 as const;
export const PLAN_CODE_PREFIX = 'TB1.';

export interface PlanCodeStop {
  readonly cityId: string;
  readonly nights: number;
  readonly isAnchor: boolean;
  /** Optional 0-night day-trip destination IDs attached to this stop */
  readonly dayTripIds?: readonly string[];
}

export interface PlanCodePayload {
  readonly v: typeof PLAN_CODE_SCHEMA_VERSION;
  readonly startDate: string;
  readonly totalNights: number;
  readonly stops: readonly PlanCodeStop[];
  readonly pace?: PacePreset;
  readonly elicitation?: ElicitationAnswers;
  readonly selectedCredits?: readonly string[];
  readonly notes?: string;
}

export type PlanCodeErrorCode =
  | 'invalid_prefix'
  | 'invalid_base64url'
  | 'invalid_utf8'
  | 'invalid_json'
  | 'unsupported_version'
  | 'invalid_schema';

export type PlanCodeDecodeResult =
  | { readonly ok: true; readonly payload: PlanCodePayload }
  | { readonly ok: false; readonly code: PlanCodeErrorCode; readonly error: string };

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const BASE64URL_LOOKUP: Readonly<Record<string, number>> = (() => {
  const map: Record<string, number> = {};
  for (let i = 0; i < BASE64URL_ALPHABET.length; i += 1) {
    const ch = BASE64URL_ALPHABET[i];
    if (ch !== undefined) {
      map[ch] = i;
    }
  }
  return map;
})();

const VALID_PACES: ReadonlySet<string> = new Set(['slow', 'balanced', 'fast']);
const VALID_MONEY_VS_CITY: ReadonlySet<string> = new Set(['save_money', 'balanced', 'add_city']);
const VALID_TOWN_VS_BIG: ReadonlySet<string> = new Set([
  'big_city_depth',
  'balanced',
  'more_small_towns',
]);
const VALID_TRANSIT_DRAIN: ReadonlySet<string> = new Set(['low', 'moderate', 'high']);
const VALID_CLASSIC: ReadonlySet<string> = new Set(['classic', 'balanced', 'off_beaten_path']);

/**
 * Pure ES2022 UTF-8 string -> byte array encoder (handles full Unicode including surrogate pairs).
 */
function encodeUtf8(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let codePoint = str.charCodeAt(i);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (low - 0xdc00);
        i += 1;
      }
    }

    if (codePoint <= 0x7f) {
      bytes.push(codePoint);
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint <= 0xffff) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

/**
 * Pure ES2022 UTF-8 byte array -> string decoder with strict sequence validation.
 */
function decodeUtf8(bytes: Uint8Array): string | null {
  const chars: string[] = [];
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i];
    if (b0 === undefined) {
      return null;
    }
    if (b0 <= 0x7f) {
      chars.push(String.fromCharCode(b0));
      i += 1;
    } else if ((b0 & 0xe0) === 0xc0) {
      const b1 = bytes[i + 1];
      if (b1 === undefined || (b1 & 0xc0) !== 0x80) {
        return null;
      }
      const cp = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
      if (cp < 0x80) {
        return null; // overlong
      }
      chars.push(String.fromCharCode(cp));
      i += 2;
    } else if ((b0 & 0xf0) === 0xe0) {
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      if (
        b1 === undefined ||
        b2 === undefined ||
        (b1 & 0xc0) !== 0x80 ||
        (b2 & 0xc0) !== 0x80
      ) {
        return null;
      }
      const cp = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
      if (cp < 0x800 || (cp >= 0xd800 && cp <= 0xdfff)) {
        return null;
      }
      chars.push(String.fromCharCode(cp));
      i += 3;
    } else if ((b0 & 0xf8) === 0xf0) {
      const b1 = bytes[i + 1];
      const b2 = bytes[i + 2];
      const b3 = bytes[i + 3];
      if (
        b1 === undefined ||
        b2 === undefined ||
        b3 === undefined ||
        (b1 & 0xc0) !== 0x80 ||
        (b2 & 0xc0) !== 0x80 ||
        (b3 & 0xc0) !== 0x80
      ) {
        return null;
      }
      const cp =
        ((b0 & 0x07) << 18) |
        ((b1 & 0x3f) << 12) |
        ((b2 & 0x3f) << 6) |
        (b3 & 0x3f);
      if (cp < 0x10000 || cp > 0x10ffff) {
        return null;
      }
      const adj = cp - 0x10000;
      chars.push(
        String.fromCharCode(0xd800 + (adj >> 10), 0xdc00 + (adj & 0x3ff))
      );
      i += 4;
    } else {
      return null;
    }
  }
  return chars.join('');
}

function encodeBase64Url(bytes: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? (bytes[i + 1] ?? 0) : 0;
    const b2 = hasB2 ? (bytes[i + 2] ?? 0) : 0;

    const triple = (b0 << 16) | (b1 << 8) | b2;
    out.push(BASE64URL_ALPHABET[(triple >> 18) & 0x3f] ?? '');
    out.push(BASE64URL_ALPHABET[(triple >> 12) & 0x3f] ?? '');
    if (hasB1) {
      out.push(BASE64URL_ALPHABET[(triple >> 6) & 0x3f] ?? '');
    }
    if (hasB2) {
      out.push(BASE64URL_ALPHABET[triple & 0x3f] ?? '');
    }
  }
  return out.join('');
}

function decodeBase64Url(encoded: string): Uint8Array | null {
  if (encoded.length === 0 || encoded.length % 4 === 1) {
    return null;
  }
  const out: number[] = [];
  for (let i = 0; i < encoded.length; i += 4) {
    const c0 = BASE64URL_LOOKUP[encoded[i] ?? ''];
    const c1 = BASE64URL_LOOKUP[encoded[i + 1] ?? ''];
    if (c0 === undefined || c1 === undefined) {
      return null;
    }
    const ch2 = encoded[i + 2];
    const ch3 = encoded[i + 3];
    const c2 = ch2 !== undefined ? BASE64URL_LOOKUP[ch2] : undefined;
    const c3 = ch3 !== undefined ? BASE64URL_LOOKUP[ch3] : undefined;
    if (ch2 !== undefined && c2 === undefined) {
      return null;
    }
    if (ch3 !== undefined && c3 === undefined) {
      return null;
    }

    const triple =
      (c0 << 18) | (c1 << 12) | ((c2 ?? 0) << 6) | (c3 ?? 0);
    out.push((triple >> 16) & 0xff);
    if (ch2 !== undefined) {
      out.push((triple >> 8) & 0xff);
    }
    if (ch3 !== undefined) {
      out.push(triple & 0xff);
    }
  }
  return new Uint8Array(out);
}

function isValidIsoDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) {
    return false;
  }
  const parts = dateStr.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function validatePlanCodePayload(raw: unknown): PlanCodeDecodeResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ok: false,
      code: 'invalid_schema',
      error: 'Plan code payload must be a JSON object',
    };
  }

  const obj = raw as Record<string, unknown>;
  if (obj['v'] !== PLAN_CODE_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'unsupported_version',
      error: `Unsupported plan code schema version: ${String(obj['v'])}`,
    };
  }

  const startDate = obj['startDate'];
  if (typeof startDate !== 'string' || !isValidIsoDate(startDate)) {
    return {
      ok: false,
      code: 'invalid_schema',
      error: `Invalid startDate: ${String(startDate)}`,
    };
  }

  const totalNights = obj['totalNights'];
  if (
    typeof totalNights !== 'number' ||
    !Number.isSafeInteger(totalNights) ||
    totalNights <= 0
  ) {
    return {
      ok: false,
      code: 'invalid_schema',
      error: `Invalid totalNights: ${String(totalNights)}`,
    };
  }

  const rawStops = obj['stops'];
  if (!Array.isArray(rawStops) || rawStops.length === 0) {
    return {
      ok: false,
      code: 'invalid_schema',
      error: 'Plan code must include at least one stop',
    };
  }

  const stops: PlanCodeStop[] = [];
  const seenCities = new Set<string>();
  let sumNights = 0;

  for (let i = 0; i < rawStops.length; i += 1) {
    const s = rawStops[i];
    if (typeof s !== 'object' || s === null || Array.isArray(s)) {
      return {
        ok: false,
        code: 'invalid_schema',
        error: `Stop at index ${String(i)} must be an object`,
      };
    }
    const sRec = s as Record<string, unknown>;
    const cityId = sRec['cityId'];
    const nights = sRec['nights'];
    const isAnchor = sRec['isAnchor'];

    if (typeof cityId !== 'string' || cityId.trim().length === 0) {
      return {
        ok: false,
        code: 'invalid_schema',
        error: `Stop at index ${String(i)} has invalid cityId`,
      };
    }
    if (seenCities.has(cityId)) {
      return {
        ok: false,
        code: 'invalid_schema',
        error: `Duplicate stop cityId in plan code: "${cityId}"`,
      };
    }
    seenCities.add(cityId);

    if (typeof nights !== 'number' || !Number.isSafeInteger(nights) || nights <= 0) {
      return {
        ok: false,
        code: 'invalid_schema',
        error: `Stop "${cityId}" has invalid nights: ${String(nights)}`,
      };
    }
    if (typeof isAnchor !== 'boolean') {
      return {
        ok: false,
        code: 'invalid_schema',
        error: `Stop "${cityId}" isAnchor must be boolean`,
      };
    }

    let dayTripIds: string[] | undefined;
    if (sRec['dayTripIds'] !== undefined) {
      if (!Array.isArray(sRec['dayTripIds'])) {
        return {
          ok: false,
          code: 'invalid_schema',
          error: `Stop "${cityId}" dayTripIds must be an array of strings`,
        };
      }
      dayTripIds = [];
      for (const dt of sRec['dayTripIds']) {
        if (typeof dt !== 'string' || dt.trim().length === 0) {
          return {
            ok: false,
            code: 'invalid_schema',
            error: `Stop "${cityId}" contains invalid dayTripId`,
          };
        }
        dayTripIds.push(dt);
      }
    }

    sumNights += nights;
    stops.push(
      dayTripIds !== undefined
        ? { cityId, nights, isAnchor, dayTripIds }
        : { cityId, nights, isAnchor }
    );
  }

  if (sumNights !== totalNights) {
    return {
      ok: false,
      code: 'invalid_schema',
      error: `Stop nights sum (${String(sumNights)}) !== totalNights (${String(totalNights)})`,
    };
  }

  let pace: PacePreset | undefined;
  if (obj['pace'] !== undefined) {
    if (typeof obj['pace'] !== 'string' || !VALID_PACES.has(obj['pace'])) {
      return {
        ok: false,
        code: 'invalid_schema',
        error: `Invalid pace preset: ${String(obj['pace'])}`,
      };
    }
    pace = obj['pace'] as PacePreset;
  }

  let elicitation: ElicitationAnswers | undefined;
  if (obj['elicitation'] !== undefined) {
    const e = obj['elicitation'];
    if (typeof e !== 'object' || e === null || Array.isArray(e)) {
      return {
        ok: false,
        code: 'invalid_schema',
        error: 'elicitation must be an object',
      };
    }
    const eRec = e as Record<string, unknown>;
    if (
      typeof eRec['moneyVsCity'] !== 'string' ||
      !VALID_MONEY_VS_CITY.has(eRec['moneyVsCity']) ||
      typeof eRec['pace'] !== 'string' ||
      !VALID_PACES.has(eRec['pace']) ||
      typeof eRec['smallTownVsBigCity'] !== 'string' ||
      !VALID_TOWN_VS_BIG.has(eRec['smallTownVsBigCity']) ||
      typeof eRec['transitDrain'] !== 'string' ||
      !VALID_TRANSIT_DRAIN.has(eRec['transitDrain']) ||
      typeof eRec['classicVsSurprise'] !== 'string' ||
      !VALID_CLASSIC.has(eRec['classicVsSurprise'])
    ) {
      return {
        ok: false,
        code: 'invalid_schema',
        error: 'Invalid elicitation answers in plan code',
      };
    }
    elicitation = {
      moneyVsCity: eRec['moneyVsCity'] as ElicitationAnswers['moneyVsCity'],
      pace: eRec['pace'] as ElicitationAnswers['pace'],
      smallTownVsBigCity:
        eRec['smallTownVsBigCity'] as ElicitationAnswers['smallTownVsBigCity'],
      transitDrain: eRec['transitDrain'] as ElicitationAnswers['transitDrain'],
      classicVsSurprise:
        eRec['classicVsSurprise'] as ElicitationAnswers['classicVsSurprise'],
    };
  }

  let selectedCredits: string[] | undefined;
  if (obj['selectedCredits'] !== undefined) {
    if (!Array.isArray(obj['selectedCredits'])) {
      return {
        ok: false,
        code: 'invalid_schema',
        error: 'selectedCredits must be an array of strings',
      };
    }
    selectedCredits = [];
    for (const cid of obj['selectedCredits']) {
      if (typeof cid !== 'string' || cid.trim().length === 0) {
        return {
          ok: false,
          code: 'invalid_schema',
          error: 'selectedCredits contains invalid credit ID',
        };
      }
      selectedCredits.push(cid);
    }
  }

  let notes: string | undefined;
  if (obj['notes'] !== undefined) {
    if (typeof obj['notes'] !== 'string') {
      return {
        ok: false,
        code: 'invalid_schema',
        error: 'notes must be a string',
      };
    }
    notes = obj['notes'];
  }

  // Construct payload omitting any undefined optional properties (exactOptionalPropertyTypes)
  const payload: PlanCodePayload = {
    v: PLAN_CODE_SCHEMA_VERSION,
    startDate,
    totalNights,
    stops,
    ...(pace !== undefined ? { pace } : {}),
    ...(elicitation !== undefined ? { elicitation } : {}),
    ...(selectedCredits !== undefined ? { selectedCredits } : {}),
    ...(notes !== undefined ? { notes } : {}),
  };

  return { ok: true, payload };
}

/**
 * Encodes a validated PlanCodePayload into a deterministic, URL-safe,
 * version-prefixed plan code (`TB1.<base64url>`).
 */
export function encodePlanCode(payload: PlanCodePayload): string {
  const validation = validatePlanCodePayload(payload);
  if (!validation.ok) {
    throw new RangeError(`encodePlanCode: ${validation.error}`);
  }
  const json = JSON.stringify(validation.payload);
  const bytes = encodeUtf8(json);
  return `${PLAN_CODE_PREFIX}${encodeBase64Url(bytes)}`;
}

/**
 * Decodes and validates a versioned URL-safe plan code back into a PlanCodePayload.
 * Never throws on malformed user input; returns discriminated PlanCodeDecodeResult.
 */
export function decodePlanCode(code: string): PlanCodeDecodeResult {
  const trimmed = code.trim();
  if (!trimmed.startsWith(PLAN_CODE_PREFIX)) {
    return {
      ok: false,
      code: 'invalid_prefix',
      error: `Plan code must start with "${PLAN_CODE_PREFIX}"`,
    };
  }

  const body = trimmed.slice(PLAN_CODE_PREFIX.length);
  const bytes = decodeBase64Url(body);
  if (bytes === null) {
    return {
      ok: false,
      code: 'invalid_base64url',
      error: 'Plan code contains invalid URL-safe Base64 data',
    };
  }

  const utf8 = decodeUtf8(bytes);
  if (utf8 === null) {
    return {
      ok: false,
      code: 'invalid_utf8',
      error: 'Plan code payload is not valid UTF-8',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(utf8);
  } catch {
    return {
      ok: false,
      code: 'invalid_json',
      error: 'Plan code payload is not valid JSON',
    };
  }

  return validatePlanCodePayload(parsed);
}
