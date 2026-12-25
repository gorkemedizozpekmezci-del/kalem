import type { Currency, Language } from '../domain/quote';
import { en } from './en';
import { tr } from './tr';

export type MessageKey = keyof typeof tr;
/** Every language must define every key, so a missing translation fails the type check. */
export type Messages = Record<MessageKey, string>;
export type MessageParams = Record<string, string | number>;

export const catalogs: Record<Language, Messages> = { tr, en };

/** Each language under its own name, so that everyone can find theirs. */
export const LANGUAGE_NAMES: Record<Language, string> = { tr: 'Türkçe', en: 'English' };

const LOCALES: Record<Language, string> = { tr: 'tr-TR', en: 'en-GB' };

export interface I18n {
  language: Language;
  /** Looks up a message and fills in its `{placeholders}`. */
  t: (key: MessageKey, params?: MessageParams) => string;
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

export function createI18n(language: Language): I18n {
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
    language,
    t: (key, params = {}) =>
      catalogs[language][key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
        String(params[name] ?? placeholder),
      ),
    formatMoney: (minorUnits, currency) => moneyFormat(currency).format(minorUnits / 100),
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

export function detectLanguage(preferred: readonly string[]): Language {
  return preferred[0]?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}
