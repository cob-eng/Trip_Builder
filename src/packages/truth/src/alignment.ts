export interface FlightDateWindow {
  readonly arrivalLocalDate: string;
  readonly returnLocalDate: string;
  readonly flightId?: string;
}

export interface HotelDateWindow {
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly propertyName?: string;
}

export interface AlignedDatesResult {
  readonly aligned: true;
  readonly arrivalLocalDate: string;
  readonly returnLocalDate: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
  readonly nights: number;
}

export interface UnalignedDatesResult {
  readonly aligned: false;
  readonly gapReason: 'unaligned_dates';
  readonly mismatchDetails: readonly string[];
  readonly arrivalLocalDate: string;
  readonly returnLocalDate: string;
  readonly checkInDate: string;
  readonly checkOutDate: string;
}

export type DateAlignmentResult = AlignedDatesResult | UnalignedDatesResult;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

function parseIsoLocalDateUtcMs(dateStr: string): number | null {
  if (!ISO_DATE_RE.test(dateStr)) {
    return null;
  }
  const parts = dateStr.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

/**
 * Enforces the 17/110 strict arrival-coherence truth rule:
 *   flight.arrivalLocalDate === hotel.checkInDate &&
 *   flight.returnLocalDate === hotel.checkOutDate
 *
 * Returns aligned: false with gapReason: 'unaligned_dates' on any mismatch or invalid date window.
 */
export function checkSameDateAlignment(
  flight: FlightDateWindow,
  hotel: HotelDateWindow
): DateAlignmentResult {
  const mismatchDetails: string[] = [];

  const arrivalMs = parseIsoLocalDateUtcMs(flight.arrivalLocalDate);
  const returnMs = parseIsoLocalDateUtcMs(flight.returnLocalDate);
  const checkInMs = parseIsoLocalDateUtcMs(hotel.checkInDate);
  const checkOutMs = parseIsoLocalDateUtcMs(hotel.checkOutDate);

  if (arrivalMs === null) {
    mismatchDetails.push(`Invalid flight arrivalLocalDate: "${flight.arrivalLocalDate}"`);
  }
  if (returnMs === null) {
    mismatchDetails.push(`Invalid flight returnLocalDate: "${flight.returnLocalDate}"`);
  }
  if (checkInMs === null) {
    mismatchDetails.push(`Invalid hotel checkInDate: "${hotel.checkInDate}"`);
  }
  if (checkOutMs === null) {
    mismatchDetails.push(`Invalid hotel checkOutDate: "${hotel.checkOutDate}"`);
  }

  if (arrivalMs !== null && returnMs !== null && returnMs <= arrivalMs) {
    mismatchDetails.push(
      `Flight returnLocalDate (${flight.returnLocalDate}) must be after arrivalLocalDate (${flight.arrivalLocalDate})`
    );
  }
  if (checkInMs !== null && checkOutMs !== null && checkOutMs <= checkInMs) {
    mismatchDetails.push(
      `Hotel checkOutDate (${hotel.checkOutDate}) must be after checkInDate (${hotel.checkInDate})`
    );
  }

  if (flight.arrivalLocalDate !== hotel.checkInDate) {
    mismatchDetails.push(
      `Arrival/check-in mismatch: flight arrives ${flight.arrivalLocalDate} vs hotel check-in ${hotel.checkInDate}`
    );
  }
  if (flight.returnLocalDate !== hotel.checkOutDate) {
    mismatchDetails.push(
      `Return/check-out mismatch: flight returns ${flight.returnLocalDate} vs hotel check-out ${hotel.checkOutDate}`
    );
  }

  if (mismatchDetails.length > 0 || checkInMs === null || checkOutMs === null) {
    return {
      aligned: false,
      gapReason: 'unaligned_dates',
      mismatchDetails,
      arrivalLocalDate: flight.arrivalLocalDate,
      returnLocalDate: flight.returnLocalDate,
      checkInDate: hotel.checkInDate,
      checkOutDate: hotel.checkOutDate,
    };
  }

  const nights = Math.round((checkOutMs - checkInMs) / MS_PER_DAY);
  return {
    aligned: true,
    arrivalLocalDate: flight.arrivalLocalDate,
    returnLocalDate: flight.returnLocalDate,
    checkInDate: hotel.checkInDate,
    checkOutDate: hotel.checkOutDate,
    nights,
  };
}
