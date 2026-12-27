import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toClientQuote } from './client-quote';
import type { Quote } from './quote';
import { decodeReply, encodeReply, fingerprintOf, REPLY_PREFIX, type Reply } from './reply-code';
import {
  buildAccount,
  buildItem,
  buildMilestone,
  buildQuote,
  buildSection,
} from './testing/builders';

const replyArbitrary: fc.Arbitrary<Reply> = fc.record({
  decision: fc.constantFrom('accept', 'change'),
  packageIndex: fc.option(fc.integer({ min: 0, max: 7 })),
  fingerprint: fc
    .array(fc.integer({ min: 0, max: 255 }), { minLength: 5, maxLength: 5 })
    .map((bytes) => bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')),
  // Up to the number of lines a quote can have.
  chosen: fc.oneof(
    fc.array(fc.boolean(), { maxLength: 30 }),
    fc.array(fc.boolean(), { minLength: 1_990, maxLength: 2_000 }),
  ),
});
const symbolsOf = (reply: Reply) => encodeReply(reply).slice(REPLY_PREFIX.length);
const sample: Reply = {
  decision: 'accept',
  packageIndex: null,
  fingerprint: '0123456789',
  chosen: [true, false, true],
};

describe('the reply code', () => {
  it('gives back what was put in, with the choice filled up to whole bytes', async () => {
    await fc.assert(
      fc.property(replyArbitrary, (reply) => {
        const { chosen, ...rest } = reply;
        const filled = Array.from(
          { length: Math.ceil(chosen.length / 8) * 8 },
          (_, index) => chosen[index] ?? false,
        );
        expect(decodeReply(symbolsOf(reply))).toEqual({ ...rest, chosen: filled });
      }),
    );
  });

  it('is short, and stays the same for files that are already with clients', () => {
    // Changing this breaks every reply to a quote that has been sent.
    expect(encodeReply(sample)).toBe('KLM-240J-6HB7-H6G6-3QXX');
    expect(encodeReply({ ...sample, chosen: [] })).toMatch(/^KLM(-[0-9A-Z]{4}){3}-[0-9A-Z]{3}$/);
  });

  it('names the package in version 2, which is only used where there are packages', () => {
    // Version 3.0.1 of the app calls these "from a newer version", which was tried with its code.
    expect([0, 1, 2].map((packageIndex) => encodeReply({ ...sample, packageIndex }))).toEqual([
      'KLM-440J-6HB7-H6G1-W8PG',
      'KLM-4C0J-6HB7-H6GF-V761',
      'KLM-4M0J-6HB7-H6GC-N7NN',
    ]);
    expect(() => encodeReply({ ...sample, packageIndex: 8 })).toThrow('Too many packages');
  });

  it('can be typed: case, separators and letters that look like digits do not matter', () => {
    const symbols = symbolsOf(sample);
    const typed = symbols.replace(/-/g, ' ').toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l');
    expect(typed).toMatch(/[ol]/);
    expect(decodeReply(typed)).toEqual(decodeReply(symbols));
  });

  it('notices a wrong, a missing and an additional symbol', () => {
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const symbols = symbolsOf(sample).replaceAll('-', '');
    for (let index = 0; index < symbols.length; index++) {
      const [before, after] = [symbols.slice(0, index), symbols.slice(index + 1)];
      expect(decodeReply(before + after)).toBe('damaged');
      for (const symbol of alphabet.replace(symbols.charAt(index), '')) {
        expect(decodeReply(before + symbol + after)).toBe('damaged');
      }
    }
    for (const symbol of alphabet) expect(decodeReply(symbols + symbol)).toBe('damaged');
    expect(decodeReply(`${symbols}U`)).toBe('damaged');
    expect(decodeReply('')).toBe('damaged');
  });

  it('never fails on arbitrary text', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (text) => {
        expect(decodeReply(text)).toBe('damaged');
      }),
    );
  });

  it('tells a newer format from a damaged code', () => {
    // Version 3 with a correct checksum, as a later version of the app might write it.
    expect(decodeReply('-640J-6HB7-H6GC-NKWS')).toBe('unsupported');
    // No version ever wrote these, although their checksums are right as well.
    for (const symbols of [
      '-040J-6HB7-H6G1-5RYR',
      '-2C0J-6HB7-H6G2-BE8V',
      '-3W0J-6HB7-H6G5-MVRK',
    ]) {
      expect(decodeReply(symbols)).toBe('damaged');
    }
  });
});

describe('the fingerprint', () => {
  const quote = buildQuote({
    sections: [
      buildSection([
        buildItem({ id: 'a', title: 'Design', unitCost: 40_00 }),
        buildItem({ id: 'b', title: 'SEO', inclusion: 'optional' }),
      ]),
    ],
    paymentStages: [
      { id: 'p', label: 'First', shareBps: 4_000, due: { kind: 'acceptance' } },
      { id: 'q', label: 'Second', shareBps: 3_000, due: { kind: 'milestone', milestoneId: 'm' } },
      { id: 'r', label: 'Third', shareBps: 3_000, due: { kind: 'date', date: '2026-03-01' } },
    ],
    schedule: {
      startDate: '2026-02-02',
      skipWeekends: true,
      milestones: [buildMilestone({ id: 'm', title: 'Launch' })],
    },
  });
  const fingerprint = (changed: Partial<Quote> = {}) =>
    fingerprintOf(toClientQuote({ ...quote, ...changed }));
  const items = (change: Partial<Quote['sections'][number]['items'][number]>) => ({
    sections: quote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => (item.id === 'b' ? { ...item, ...change } : item)),
    })),
  });

  it('stays the same for files that are already with clients', async () => {
    // Changing this breaks every reply to a quote that has been sent.
    expect(await fingerprint()).toBe('f0e457a04f');
  });

  it('does not depend on status, costs, looks or the time of a change', async () => {
    const same: Partial<Quote>[] = [
      { status: 'approved', decidedAt: '2026-01-09T09:00:00.000Z' },
      { updatedAt: '2026-01-09T09:00:00.000Z' },
      { brand: { ...quote.brand, accentColor: '#ff0000', design: 'minimal' } },
      items({ unitCost: 99_00 }),
      { bank: buildAccount() },
    ];
    for (const change of same) expect(await fingerprint(change)).toBe(await fingerprint());
  });

  it('differs as soon as the client would agree to something else', async () => {
    const different: Partial<Quote>[] = [
      { number: 'TKL-2026-002' },
      { revision: 2 },
      { title: 'Other' },
      { currency: 'EUR' },
      { validUntil: '2026-02-05' },
      { discount: { kind: 'percent', rateBps: 500 } },
      { discount: { kind: 'amount', amount: 500 } },
      { withholding: { enabled: true, rateBps: 2_000 } },
      { paymentStages: [] },
      { schedule: { ...quote.schedule, startDate: '2026-02-03' } },
      { notes: 'Note' },
      { terms: 'Terms' },
      items({ title: 'Other' }),
      items({ description: 'Other' }),
      items({ unitPrice: 100_01 }),
      items({ taxRateBps: 2_000 }),
      items({ inclusion: 'optional-selected' }),
      items({ inclusion: 'included' }),
    ];
    const all = await Promise.all([{}, ...different].map((change) => fingerprint(change)));
    expect(new Set(all).size).toBe(different.length + 1);
  });
});

describe('the fingerprint of a quote with packages', () => {
  const quote = buildQuote({
    status: 'sent',
    packages: {
      tiers: [
        { id: 's', name: 'Small', description: '' },
        { id: 'l', name: 'Large', description: 'Everything' },
      ],
      recommendedId: 'l',
      defaultId: 's',
    },
    sections: [
      buildSection([
        buildItem({ id: 'a', title: 'Design', unitCost: 40_00 }),
        buildItem({ id: 'b', title: 'SEO', packageIds: ['l'] }),
      ]),
    ],
  });
  const fingerprint = (changed: Partial<Quote> = {}) =>
    fingerprintOf(toClientQuote({ ...quote, ...changed }));
  const { packages } = quote;
  if (!packages) throw new Error('No packages');
  const [small, large] = packages.tiers;
  const [section] = quote.sections;
  const [first, second] = section?.items ?? [];
  if (!small || !large || !first || !second) throw new Error('No lines');

  it('does not depend on which package was accepted or counts for now', async () => {
    const same: Partial<Quote>[] = [
      { status: 'approved', acceptedPackageId: 's' },
      { status: 'approved', acceptedPackageId: 'l' },
      { packages: { ...packages, defaultId: 'l' } },
      { bank: buildAccount() },
      { sections: [buildSection([{ ...first, unitCost: 1 }, second])] },
    ];
    for (const change of same) expect(await fingerprint(change)).toBe(await fingerprint());
    expect(await fingerprint()).toBe('d6c56ac029');
  });

  it('differs as soon as any package offers something else', async () => {
    const different: Partial<Quote>[] = [
      { packages: null },
      { packages: { ...packages, recommendedId: 's' } },
      { packages: { ...packages, tiers: [large, small] } },
      { packages: { ...packages, tiers: [{ ...small, name: 'Mini' }, large] } },
      { packages: { ...packages, tiers: [{ ...small, description: 'New' }, large] } },
      { sections: [buildSection([first, { ...second, unitPrice: 1 }])] },
      { sections: [buildSection([first, { ...second, packageIds: null }])] },
      { sections: [buildSection([first, { ...second, inclusion: 'optional' }])] },
      { sections: [buildSection([first, { ...second, inclusion: 'optional-selected' }])] },
    ];
    const all = await Promise.all([{}, ...different].map((change) => fingerprint(change)));
    expect(new Set(all).size).toBe(different.length + 1);
  });
});
