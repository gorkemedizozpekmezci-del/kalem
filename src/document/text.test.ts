import { describe, expect, it } from 'vitest';
import { buildQuote } from '../domain/testing/builders';
import { createI18n } from '../i18n';
import { formatDue, formatPeriod, partyLines } from './text';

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
