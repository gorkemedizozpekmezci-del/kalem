import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  accountFor,
  changeCurrency,
  formatIban,
  isSameAccount,
  isValidIban,
  looksLikeIban,
  withoutEmptyAccounts,
} from './bank';
import { checkBeforeSending } from './send-check';
import { buildAccount, buildItem, buildQuote, buildSection } from './testing/builders';

/** The examples that the banks themselves publish. */
const VALID = [
  'TR33 0006 1005 1978 6457 8413 26',
  'DE89 3704 0044 0532 0130 00',
  'GB29 NWBK 6016 1331 9268 19',
  'FR14 2004 1010 0505 0001 3M02 606',
  'NO93 8601 1117 947',
];

describe('isValidIban', () => {
  it.each(VALID)('accepts %s, however it is written', (iban) => {
    expect(isValidIban(iban)).toBe(true);
    expect(isValidIban(iban.replaceAll(' ', '').toLowerCase())).toBe(true);
    expect(isValidIban(` ${iban.replaceAll(' ', '-')} `)).toBe(true);
  });

  it('notices any mistyped digit and any two neighbours that swapped places', async () => {
    const digits = 'TR330006100519786457841326';
    await fc.assert(
      fc.property(fc.integer({ min: 2, max: 25 }), fc.integer({ min: 1, max: 9 }), (at, by) => {
        const wrong = String((Number(digits[at]) + by) % 10);
        expect(isValidIban(digits.slice(0, at) + wrong + digits.slice(at + 1))).toBe(false);
      }),
    );
    for (let at = 4; at < 25; at++) {
      const [a = '', b = ''] = digits.slice(at, at + 2);
      const swapped = digits.slice(0, at) + b + a + digits.slice(at + 2);
      expect(isValidIban(swapped), swapped).toBe(a === b);
    }
  });

  it.each(['', 'TR33', '330006100519786457841326', 'TR33 0006 1005 1978 6457 8413 2', 'TR33…'])(
    'rejects %j',
    (text) => {
      expect(isValidIban(text)).toBe(false);
    },
  );

  it('knows how long a Turkish one is', () => {
    // Valid by its check digits, but not by its length.
    expect(isValidIban('TR50 0006 1005 1978 6457 8413 1')).toBe(false);
  });
});

it('prints a valid IBAN in groups, and leaves anything else alone', () => {
  expect(formatIban('tr330006100519786457841326')).toBe(VALID[0]);
  expect(formatIban(' 123456789 ')).toBe('123456789');
  expect(looksLikeIban('tr33 0006')).toBe(true);
  expect(looksLikeIban('123456789')).toBe(false);
});

describe('accounts', () => {
  const account = buildAccount();

  it('are found by currency, and only if somebody can pay to them', () => {
    const bankAccounts = { TRY: account, EUR: { ...account, iban: ' ' } };
    expect(accountFor({ bankAccounts }, 'TRY')).toBe(account);
    expect(accountFor({ bankAccounts }, 'EUR')).toBeNull();
    expect(accountFor({ bankAccounts }, 'USD')).toBeNull();
  });

  it('are dropped when there is nothing in them', () => {
    const blank = { holder: ' ', bankName: '', iban: '', swift: '' };
    const unfinished = { ...blank, holder: 'Ayşe' };
    expect(withoutEmptyAccounts({ TRY: account, EUR: blank, USD: unfinished })).toEqual({
      TRY: account,
      USD: unfinished,
    });
  });

  it('are the same however the number is written', () => {
    expect(isSameAccount(account, { ...account, iban: account.iban.replaceAll(' ', '') })).toBe(
      true,
    );
    expect(isSameAccount(account, { ...account, iban: VALID[1] ?? '' })).toBe(false);
    expect(isSameAccount(account, { ...account, holder: 'Other' })).toBe(false);
  });

  it('do not stay in a quote of another currency', () => {
    const euro = { ...account, iban: VALID[1] ?? '' };
    const profile = { bankAccounts: { TRY: account, EUR: euro } };
    const quote = buildQuote({ currency: 'TRY', bank: account });
    expect(changeCurrency(quote, 'EUR', profile)).toEqual({
      ...quote,
      currency: 'EUR',
      bank: euro,
    });
    expect(changeCurrency(quote, 'USD', profile).bank).toBeNull();
    // Off stays off.
    expect(changeCurrency({ ...quote, bank: null }, 'EUR', profile).bank).toBeNull();
  });

  it('with a doubtful number are pointed out before sending, and stop nobody', () => {
    const sections = [buildSection([buildItem()])];
    const check = (iban: string) =>
      checkBeforeSending(buildQuote({ sections, bank: { ...account, iban } }), '2026-01-06');
    expect(check(account.iban).warnings).not.toContainEqual({ kind: 'iban' });
    expect(check('TR00 1234').warnings).toContainEqual({ kind: 'iban' });
    expect(check('TR00 1234').blockers).toEqual([]);
  });
});
