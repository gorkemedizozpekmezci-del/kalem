import { describe, expect, it } from 'vitest';
import { catalogs, createI18n, detectLanguage, type MessageKey } from './index';

const placeholders = (message: string) => (message.match(/\{\w+\}/g) ?? []).toSorted();
/** Intl separates amounts and currency codes with non-breaking spaces. */
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('messages', () => {
  it('use the same placeholders in every language', () => {
    for (const key of Object.keys(catalogs.tr) as MessageKey[]) {
      expect(placeholders(catalogs.en[key]), key).toEqual(placeholders(catalogs.tr[key]));
    }
  });
});

describe('createI18n', () => {
  it('fills in placeholders', () => {
    const { t } = createI18n('en');
    expect(t('delete.title', { number: 'TKL-2026-001' })).toBe('Delete TKL-2026-001?');
  });

  it('formats money from minor units in the conventions of the language', () => {
    expect(plain(createI18n('tr').formatMoney(1_234_567_89, 'TRY'))).toBe('₺1.234.567,89');
    expect(plain(createI18n('en').formatMoney(1_234_567_89, 'GBP'))).toBe('£1,234,567.89');
    // What a deduction of nothing results in.
    expect(plain(createI18n('en').formatMoney(-0, 'GBP'))).toBe('£0.00');
  });

  it('names units in the language and its plural forms', () => {
    const tr = createI18n('tr');
    const en = createI18n('en');
    expect(plain(tr.formatQuantity(12_500, 'hour'))).toBe('12,5 saat');
    expect(plain(tr.formatQuantity(3_000, 'day'))).toBe('3 gün');
    expect(plain(en.formatQuantity(12_500, 'hour'))).toBe('12.5 hours');
    expect(plain(en.formatQuantity(1_000, 'day'))).toBe('1 day');
    expect(en.formatQuantity(2_000, 'fixed')).toBe('2');
  });

  it('formats calendar dates without a time zone shift', () => {
    expect(createI18n('tr').formatDate('2026-01-05')).toBe('5 Oca 2026');
    expect(createI18n('en').formatDate('2026-01-05')).toBe('5 Jan 2026');
  });
});

describe('detectLanguage', () => {
  it('uses Turkish for Turkish browsers and English for everyone else', () => {
    expect(detectLanguage(['tr-TR', 'en'])).toBe('tr');
    expect(detectLanguage(['de-DE', 'tr'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });
});
