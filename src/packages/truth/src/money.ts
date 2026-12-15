/**
 * Integer minor-unit money with compile-time and runtime separation
 * between BookableMoney (live/cached/stale quotes) and ModeledMoney (estimates).
 *
 * Modeled dollars can NEVER be added into bookable totals.
 */

export type CurrencyCode =
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'JPY'
  | 'CNY'
  | 'CAD'
  | 'AUD'
  | 'MAD'
  | 'PEN'
  | 'NZD'
  | 'ISK'
  | (string & {});

export interface MoneyMinorUnits {
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
}

declare const BOOKABLE_MONEY_BRAND: unique symbol;
declare const MODELED_MONEY_BRAND: unique symbol;

export interface BookableMoney extends MoneyMinorUnits {
  readonly kind: 'bookable';
  readonly [BOOKABLE_MONEY_BRAND]: true;
}

export interface ModeledMoney extends MoneyMinorUnits {
  readonly kind: 'modeled';
  readonly [MODELED_MONEY_BRAND]: true;
}

export type AnyBrandedMoney = BookableMoney | ModeledMoney;

const ZERO_DECIMAL_CURRENCIES: ReadonlySet<string> = new Set([
  'JPY',
  'KRW',
  'ISK',
  'CLP',
  'VND',
]);

const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CNY: '¥',
  CAD: 'CA$',
  AUD: 'A$',
  NZD: 'NZ$',
};

export function currencyMinorExponent(currency: CurrencyCode): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
}

function assertSafeIntegerMinor(amountMinor: number, context: string): void {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new RangeError(
      `${context}: amountMinor must be a safe integer, received ${String(amountMinor)}`
    );
  }
}

function normalizeCurrency(currency: CurrencyCode): CurrencyCode {
  const trimmed = currency.trim().toUpperCase();
  if (trimmed.length !== 3) {
    throw new RangeError(`Currency must be a 3-letter ISO 4217 code, received "${currency}"`);
  }
  return trimmed;
}

function assertSameCurrency(a: MoneyMinorUnits, b: MoneyMinorUnits, op: string): void {
  if (a.currency !== b.currency) {
    throw new RangeError(
      `${op}: currency mismatch (${a.currency} vs ${b.currency})`
    );
  }
}

export function createBookableMoney(
  amountMinor: number,
  currency: CurrencyCode = 'USD'
): BookableMoney {
  assertSafeIntegerMinor(amountMinor, 'createBookableMoney');
  return Object.freeze({
    amountMinor,
    currency: normalizeCurrency(currency),
    kind: 'bookable' as const,
  }) as unknown as BookableMoney;
}

export function createModeledMoney(
  amountMinor: number,
  currency: CurrencyCode = 'USD'
): ModeledMoney {
  assertSafeIntegerMinor(amountMinor, 'createModeledMoney');
  return Object.freeze({
    amountMinor,
    currency: normalizeCurrency(currency),
    kind: 'modeled' as const,
  }) as unknown as ModeledMoney;
}

export function bookableFromMajorUnits(
  majorAmount: number,
  currency: CurrencyCode = 'USD'
): BookableMoney {
  if (!Number.isFinite(majorAmount)) {
    throw new RangeError(`bookableFromMajorUnits: non-finite amount ${String(majorAmount)}`);
  }
  const norm = normalizeCurrency(currency);
  const scale = 10 ** currencyMinorExponent(norm);
  return createBookableMoney(Math.round(majorAmount * scale), norm);
}

export function modeledFromMajorUnits(
  majorAmount: number,
  currency: CurrencyCode = 'USD'
): ModeledMoney {
  if (!Number.isFinite(majorAmount)) {
    throw new RangeError(`modeledFromMajorUnits: non-finite amount ${String(majorAmount)}`);
  }
  const norm = normalizeCurrency(currency);
  const scale = 10 ** currencyMinorExponent(norm);
  return createModeledMoney(Math.round(majorAmount * scale), norm);
}

export function isBookableMoney(value: AnyBrandedMoney): value is BookableMoney {
  return value.kind === 'bookable';
}

export function isModeledMoney(value: AnyBrandedMoney): value is ModeledMoney {
  return value.kind === 'modeled';
}

export function addBookableMoney(a: BookableMoney, b: BookableMoney): BookableMoney {
  if (a.kind !== 'bookable' || b.kind !== 'bookable') {
    throw new TypeError('addBookableMoney: cannot mix ModeledMoney into BookableMoney');
  }
  assertSameCurrency(a, b, 'addBookableMoney');
  return createBookableMoney(a.amountMinor + b.amountMinor, a.currency);
}

export function subtractBookableMoney(a: BookableMoney, b: BookableMoney): BookableMoney {
  if (a.kind !== 'bookable' || b.kind !== 'bookable') {
    throw new TypeError('subtractBookableMoney: cannot mix ModeledMoney into BookableMoney');
  }
  assertSameCurrency(a, b, 'subtractBookableMoney');
  return createBookableMoney(a.amountMinor - b.amountMinor, a.currency);
}

export function multiplyBookableMoney(money: BookableMoney, integerFactor: number): BookableMoney {
  if (money.kind !== 'bookable') {
    throw new TypeError('multiplyBookableMoney: expected BookableMoney');
  }
  if (!Number.isSafeInteger(integerFactor)) {
    throw new RangeError(
      `multiplyBookableMoney: integerFactor must be a safe integer, received ${String(integerFactor)}`
    );
  }
  return createBookableMoney(money.amountMinor * integerFactor, money.currency);
}

export function sumBookableMoney(
  items: readonly BookableMoney[],
  currency: CurrencyCode = 'USD'
): BookableMoney {
  let acc = createBookableMoney(0, currency);
  for (const item of items) {
    acc = addBookableMoney(acc, item);
  }
  return acc;
}

export function addModeledMoney(a: ModeledMoney, b: ModeledMoney): ModeledMoney {
  if (a.kind !== 'modeled' || b.kind !== 'modeled') {
    throw new TypeError('addModeledMoney: expected ModeledMoney operands');
  }
  assertSameCurrency(a, b, 'addModeledMoney');
  return createModeledMoney(a.amountMinor + b.amountMinor, a.currency);
}

export function subtractModeledMoney(a: ModeledMoney, b: ModeledMoney): ModeledMoney {
  if (a.kind !== 'modeled' || b.kind !== 'modeled') {
    throw new TypeError('subtractModeledMoney: expected ModeledMoney operands');
  }
  assertSameCurrency(a, b, 'subtractModeledMoney');
  return createModeledMoney(a.amountMinor - b.amountMinor, a.currency);
}

export function sumModeledMoney(
  items: readonly ModeledMoney[],
  currency: CurrencyCode = 'USD'
): ModeledMoney {
  let acc = createModeledMoney(0, currency);
  for (const item of items) {
    acc = addModeledMoney(acc, item);
  }
  return acc;
}

export function toMajorUnits(money: MoneyMinorUnits): number {
  const scale = 10 ** currencyMinorExponent(money.currency);
  return money.amountMinor / scale;
}

export interface FormatMoneyOptions {
  readonly showDecimals?: boolean;
  readonly tagModeled?: boolean;
}

function formatIntegerWithCommas(absInt: number): string {
  return String(absInt).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatMoney(
  money: AnyBrandedMoney | MoneyMinorUnits,
  options: FormatMoneyOptions = {}
): string {
  assertSafeIntegerMinor(money.amountMinor, 'formatMoney');
  const normCurrency = normalizeCurrency(money.currency);
  const exp = currencyMinorExponent(normCurrency);
  const scale = 10 ** exp;
  const negative = money.amountMinor < 0;
  const absMinor = Math.abs(money.amountMinor);
  const showDecimals = options.showDecimals ?? exp > 0;

  let numericPart: string;
  if (exp === 0 || !showDecimals) {
    const roundedMajor = exp === 0 ? absMinor : Math.round(absMinor / scale);
    numericPart = formatIntegerWithCommas(roundedMajor);
  } else {
    const whole = Math.floor(absMinor / scale);
    const frac = String(absMinor % scale).padStart(exp, '0');
    numericPart = `${formatIntegerWithCommas(whole)}.${frac}`;
  }

  const symbol = CURRENCY_SYMBOLS[normCurrency];
  const core = symbol !== undefined ? `${symbol}${numericPart}` : `${normCurrency} ${numericPart}`;
  const signed = negative ? `-${core}` : core;

  const isModeled = 'kind' in money && money.kind === 'modeled';
  if (isModeled && (options.tagModeled ?? true)) {
    return `~${signed} (est.)`;
  }
  return signed;
}
