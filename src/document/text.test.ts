import { describe, expect, it } from 'vitest';
import { buildAccount, buildQuote } from '../domain/testing/builders';
import { createI18n } from '../i18n';
import { bankRows, formatDue, formatPeriod, partyLines, paymentName } from './text';

const i18n = createI18n('en');

describe('the wording of the document', () => {
  it('gives a period in dates, or in days as long as there is no start date', () => {
    const milestone = { id: 'm', title: '', description: '', deliverables: [] };
    const period = (
      startDay: number,
      endDay: number,
      startDate: string | null,
      endDate = startDate,
    ) => formatPeriod({ ...milestone, startDay, endDay, startDate, endDate }, i18n);
    expect(period(1, 5, null)).toBe('Days 1–5');
    expect(period(3, 3, null)).toBe('Day 3');
    expect(period(1, 5, '2026-02-02', '2026-02-06')).toBe('2 Feb 2026 – 6 Feb 2026');
    expect(period(1, 1, '2026-02-02')).toBe('2 Feb 2026');
  });

  it('says when a payment is due', () => {
    expect(formatDue({ kind: 'acceptance' }, i18n)).toBe('On acceptance');
    expect(formatDue({ kind: 'date', date: '2026-04-30' }, i18n)).toBe('30 Apr 2026');
    expect(formatDue({ kind: 'milestone', milestoneTitle: 'Launch' }, i18n)).toBe(
      'On delivery: Launch',
    );
    expect(formatDue({ kind: 'milestone', milestoneTitle: ' ' }, i18n)).toBe(
      `On delivery: ${i18n.t('doc.untitledMilestone')}`,
    );
  });

  it('lists the filled-in details of a party and joins an address of many lines', () => {
    const { client } = buildQuote({});
    const party = { ...client, name: 'Nora', company: 'Harbour', taxOffice: '', taxNumber: '' };
    expect(partyLines({ ...party, address: 'Street 1\n\n City ' }, i18n).slice(0, 4)).toEqual(
      expect.arrayContaining(['Harbour', 'Nora', 'Street 1', 'City']),
    );
    expect(partyLines({ ...party, address: 'a\nb\nc\nd\ne\nf\ng' }, i18n)).toContain(
      'a, b, c, d, e, f, g',
    );
  });
});

it('names a bank account by what is filled in', () => {
  expect(bankRows(buildAccount({ swift: ' ' }), i18n)).toEqual([
    ['Account holder', 'Stüdyo Kalem'],
    ['Bank', 'Örnek Bank'],
    ['IBAN', 'TR33 0006 1005 1978 6457 8413 26'],
  ]);
  const other = buildAccount({ holder: '', bankName: '', iban: '12345678', swift: '' });
  expect(bankRows(other, i18n)).toEqual([['Account number', '12345678']]);
});

it('names a payment by its label, or by its place', () => {
  const name = (kind: 'stage' | 'whole' | 'other', label = '') =>
    paymentName({ kind, position: 2, label }, i18n);
  expect([name('stage', 'Deposit'), name('stage'), name('whole'), name('other')]).toEqual([
    'Deposit',
    'Payment 2',
    'Full amount',
    'Other payment',
  ]);
});
