/** Formatting without the message catalogs, for the file that clients open. */
import type { Currency, Language } from '../domain/quote';

export type MessageParams = Record<string, string | number>;

const LOCALES: Record<Language, string> = { tr: 'tr-TR', en: 'en-GB' };

/** Fills in the `{placeholders}` of a message. */
export const fillMessage = (message: string, params: MessageParams = {}) =>
  message.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(params[name] ?? placeholder));

export interface Format {
  /** Formats an amount given in minor units. */
  formatMoney: (minorUnits: number, currency: Currency) => string;
  /** Formats a rate in basis points, e.g. 1850 as 18.5%. */
  formatRate: (basisPoints: number) => string;
  /** Formats an integer scaled by `10^digits`. */
  formatDecimal: (scaled: number, digits: number, minDigits?: number) => string;
  /** Formats thousandths of a unit, e.g. "12.5 hours"; pieces are a plain number. */
  formatQuantity: (quantityMilli: number, unit: 'hour' | 'day' | 'fixed') => string;
  decimalSeparator: ',' | '.';
  /** Formats an ISO date (`2026-01-05`) without shifting it between time zones. */
  formatDate: (isoDate: string) => string;
  /** Formats an ISO timestamp on the user's clock. */
  formatDateTime: (timestamp: string) => string;
}

export function createFormat(language: Language): Format {
  const locale = LOCALES[language];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  // Creating a formatter is slow, and long documents format thousands of amounts.
  const moneyFormats = new Map<Currency, Intl.NumberFormat>();
  const moneyFormat = (currency: Currency) => {
    const known = moneyFormats.get(currency);
    if (known) return known;
    const created = new Intl.NumberFormat(locale, { style: 'currency', currency });
    moneyFormats.set(currency, created);
    return created;
  };
  return {
    // Adding 0 turns -0, which a deduction of nothing results in, into 0 without a minus sign.
    formatMoney: (minorUnits, currency) => moneyFormat(currency).format(minorUnits / 100 + 0),
    formatRate: (basisPoints) =>
      new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(
        basisPoints / 10_000,
      ),
    formatDecimal: (scaled, digits, minDigits = 0) =>
      new Intl.NumberFormat(locale, {
        minimumFractionDigits: minDigits,
        maximumFractionDigits: digits,
      }).format(scaled / 10 ** digits),
    formatQuantity: (quantityMilli, unit) =>
      new Intl.NumberFormat(locale, {
        maximumFractionDigits: 3,
        ...(unit !== 'fixed' && { style: 'unit', unit, unitDisplay: 'long' }),
      }).format(quantityMilli / 1000),
    decimalSeparator: language === 'tr' ? ',' : '.',
    formatDate: (isoDate) => date.format(new Date(`${isoDate}T00:00:00Z`)),
    formatDateTime: (timestamp) => dateTime.format(new Date(timestamp)),
  };
}
