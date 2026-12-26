import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toFileData } from './file';
import { initialChoice, summaryText } from './choice';
import { createI18n } from '../i18n';
import { toClientQuote } from '../domain/client-quote';
import type { QuoteFamily } from '../domain/lifecycle';
import { computePricing } from '../domain/pricing';
import type { Quote } from '../domain/quote';
import {
  applyReply,
  familyOf,
  matchReply,
  MAX_MESSAGE_LENGTH,
  nextStep,
  readReply,
} from '../domain/reply';
import { encodeReply, fingerprintOf, type Decision } from '../domain/reply-code';
import { quoteArbitrary } from '../domain/testing/arbitraries';
import { buildItem, buildQuote, buildSection } from '../domain/testing/builders';

const stamp = { id: 'new', now: '2026-03-10T09:00:00.000Z', today: '2026-03-10' };
const sent = buildQuote({
  id: 'sent',
  status: 'sent',
  sentAt: '2026-01-05T09:00:00.000Z',
  sections: [
    buildSection([
      buildItem({ id: 'design', unitPrice: 100_00, unitCost: 60_00 }),
      buildItem({ id: 'seo', unitPrice: 50_00, inclusion: 'optional' }),
      buildItem({ id: 'care', unitPrice: 20_00, inclusion: 'optional-selected' }),
    ]),
  ],
});
const family = (current: Quote, previous: Quote[] = []): QuoteFamily => ({
  number: current.number,
  current,
  previous,
});

/** What the client copies, made by the very code that runs in the file. */
async function messageOf(quote: Quote, chosen: ReadonlySet<number> | null, decision: Decision) {
  const client = toClientQuote(quote);
  const data = toFileData(client, createI18n(quote.language), await fingerprintOf(client));
  return summaryText(data, chosen ?? initialChoice(data), decision);
}
async function receive(message: string, quotes: Quote[]) {
  const reply = readReply(message);
  if (typeof reply === 'string') throw new Error(reply);
  return matchReply(reply, quotes);
}
async function matched(chosen: ReadonlySet<number> | null, decision: Decision) {
  const reply = await receive(await messageOf(sent, chosen, decision), [sent]);
  if (!reply) throw new Error('No match');
  return reply;
}

describe('reading a message', () => {
  const code = encodeReply({ decision: 'accept', fingerprint: 'aabbccddee', chosen: [true] });
  const other = encodeReply({ decision: 'change', fingerprint: 'aabbccddee', chosen: [true] });

  it('finds the code in the middle of other text', async () => {
    const message = await messageOf(sent, null, 'accept');
    expect(readReply(`Merhaba,\r\n> ${message}\r\n\r\nTeşekkürler - Mert`)).toMatchObject({
      decision: 'accept',
    });
    expect(readReply(`(${code.toLowerCase()}).`)).toEqual(readReply(code));
    // Word processors and mail programs may replace the hyphens.
    expect(readReply(code.replaceAll('-', '–'))).toEqual(readReply(code));
  });

  it('says what is wrong otherwise', () => {
    expect(readReply('')).toBe('none');
    expect(readReply('Teklifi kabul ediyoruz. KLM, XKLM-1234')).toBe('none');
    expect(readReply(code.slice(0, -1))).toBe('damaged');
    expect(readReply(`${code}\n${code}`)).toEqual(readReply(code));
    expect(readReply(`${code}\n${other}`)).toBe('several');
    expect(readReply(`${code}${' '.repeat(MAX_MESSAGE_LENGTH)}`)).toBe('too-long');
  });

  it('is quick and does not fail, whatever was pasted', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (text) => {
        expect(readReply(text)).toBe('none');
      }),
    );
    const start = performance.now();
    for (const text of ['KLM-', 'KLM-A', '-', 'K']) {
      readReply(text.repeat(Math.floor(MAX_MESSAGE_LENGTH / text.length)));
    }
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});

describe('finding the quote', () => {
  it('knows the choice of any quote after the way through the file', async () => {
    const picks = fc.array(fc.boolean(), { minLength: 24, maxLength: 24 });
    await fc.assert(
      fc.property(quoteArbitrary, picks, async (random, picked) => {
        const quote: Quote = { ...random, status: 'sent' };
        const lines = quote.sections.flatMap((section) => section.items);
        const chosen = new Set(
          lines.flatMap((line, index) =>
            line.inclusion !== 'included' && picked[index] ? [index] : [],
          ),
        );
        const reply = await receive(await messageOf(quote, chosen, 'change'), [sent, quote]);
        expect(reply).toMatchObject({
          quoteId: quote.id,
          decision: 'change',
          chosenIds: [...chosen].map((index) => lines[index]?.id),
        });
      }),
      { numRuns: 60 },
    );
  });

  it('does not match a draft, other content under the same number, or a wrong length', async () => {
    const message = await messageOf(sent, null, 'accept');
    expect(await receive(message, [{ ...sent, status: 'draft' }])).toBeNull();
    expect(await receive(message, [{ ...sent, title: 'Other' }])).toBeNull();
    expect(await receive(message, [])).toBeNull();
    const fingerprint = await fingerprintOf(toClientQuote(sent));
    for (const chosen of [[], [false, true, true], Array.from({ length: 9 }, () => false)]) {
      const forged = encodeReply({ decision: 'accept', fingerprint, chosen });
      expect(await receive(forged, [sent])).toBeNull();
    }
  });
});

describe('applying a reply', () => {
  it('approves what was accepted exactly as sent', async () => {
    const reply = await matched(null, 'accept');
    expect(reply).toMatchObject({ isSameChoice: true, chosenIds: ['care'] });
    expect(nextStep(reply, family(sent))).toBe('approve');
    expect(applyReply(reply, family(sent), stamp)).toEqual({
      ...sent,
      status: 'approved',
      decidedAt: stamp.now,
      updatedAt: stamp.now,
    });
    const rejected: Quote = { ...sent, status: 'rejected' };
    expect(applyReply(reply, family(rejected), stamp).status).toBe('approved');
  });

  it('opens a draft with the other choice, and never approves it by itself', async () => {
    const reply = await matched(new Set([1]), 'accept');
    expect(nextStep(reply, family(sent))).toBe('revise');
    const draft = applyReply(reply, family(sent), stamp);
    expect(draft).toMatchObject({
      ...{ id: 'new', status: 'draft', revision: 2, issueDate: stamp.today, sentAt: null },
    });
    expect(draft.sections[0]?.items.map(({ id, inclusion }) => [id, inclusion])).toEqual([
      ['design', 'included'],
      ['seo', 'optional-selected'],
      ['care', 'optional'],
    ]);
    // Costs stay with the author's quote, and amounts come from there as well.
    expect(draft.sections[0]?.items[0]?.unitCost).toBe(60_00);
    expect(computePricing(draft).netTotal).toBe(150_00);
  });

  it('opens a draft when a change is wanted, even with the same choice', async () => {
    const reply = await matched(null, 'change');
    expect(reply.isSameChoice).toBe(true);
    const draft = applyReply(reply, family({ ...sent, status: 'approved' }), stamp);
    expect(draft).toMatchObject({ status: 'draft', sections: sent.sections });
  });

  it('changes nothing for an earlier revision or a second time', async () => {
    const reply = await matched(null, 'accept');
    const newer = family({ ...sent, id: 'newer', revision: 2, status: 'draft' }, [sent]);
    expect(nextStep(reply, newer)).toBe('superseded');
    const approved = family({ ...sent, status: 'approved' });
    expect(nextStep(reply, approved)).toBe('done');
    for (const outdated of [newer, approved]) {
      expect(() => applyReply(reply, outdated, stamp)).toThrow('no longer be applied');
    }
  });

  it('finds the family by any of its revisions', () => {
    const newer: Quote = { ...sent, id: 'newer', revision: 2 };
    expect(familyOf([sent, newer], 'sent')?.current.id).toBe('newer');
    expect(familyOf([sent], 'missing')).toBeUndefined();
  });
});
