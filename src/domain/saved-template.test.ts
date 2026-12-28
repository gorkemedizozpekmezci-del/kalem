import { describe, expect, it } from 'vitest';
import { templateSchema, type SavedTemplate } from './library';
import { createQuote } from './lifecycle';
import { computePricing } from './pricing';
import { DEFAULT_PROFILE, EMPTY_PARTY } from './profile';
import { quoteSchema, type Quote } from './quote';
import {
  applySavedTemplate,
  findTemplateByName,
  templateAmount,
  toTemplate,
} from './saved-template';
import {
  buildItem,
  buildMilestone,
  buildQuote,
  buildSection,
  buildTemplate,
} from './testing/builders';

const LOGO = 'data:image/png;base64,AAAA';
const SIGNATURE = 'data:image/png;base64,SIGN';
const source: Quote = buildQuote({
  number: 'TKL-2026-077',
  title: 'Shop',
  language: 'en',
  currency: 'EUR',
  issueDate: '2026-01-10',
  validUntil: '2026-02-09',
  client: { ...EMPTY_PARTY, company: 'Client Ltd' },
  sender: { ...EMPTY_PARTY, company: 'Sender Ltd' },
  brand: { accentColor: '#aa0000', logoDataUrl: LOGO, design: 'corporate' },
  sections: [
    buildSection([
      buildItem({ unitPrice: 50_00, unitCost: 20_00, discount: { kind: 'amount', amount: 5_00 } }),
      buildItem({ unitPrice: 70_00, discount: { kind: 'percent', rateBps: 1_000 } }),
      buildItem({ inclusion: 'optional-selected' }),
    ]),
  ],
  discount: { kind: 'amount', amount: 10_00 },
  withholding: { enabled: true, rateBps: 1_500 },
  schedule: {
    startDate: '2026-02-01',
    skipWeekends: false,
    milestones: [buildMilestone({ id: 'm1' })],
  },
  paymentStages: [
    { id: 'a', label: 'A', shareBps: 5_000, due: { kind: 'date', date: '2026-02-24' } },
    { id: 'b', label: 'B', shareBps: 3_000, due: { kind: 'milestone', milestoneId: 'm1' } },
    { id: 'c', label: 'C', shareBps: 2_000, due: { kind: 'date', date: '2025-12-01' } },
  ],
  notes: 'Notes',
  terms: 'Terms',
  showSignatureBlock: false,
  signatureDataUrl: SIGNATURE,
});
const save = (quote: Quote, keepPrices: boolean): SavedTemplate =>
  templateSchema.parse({
    ...toTemplate(quote, { name: ' My shop ', keepPrices }),
    id: 'template',
    updatedAt: '2026-01-10T09:00:00.000Z',
  });
const profile = { ...DEFAULT_PROFILE, terms: 'Terms of the profile' };
const blank = createQuote('TKL-2026-100', 'tr', profile, {
  id: 'new',
  now: '2026-03-01T09:00:00.000Z',
  today: '2026-03-01',
});

describe('own templates', () => {
  it('contain nothing about the client, the sender or this one quote', () => {
    const template = save(source, true);
    expect(template.name).toBe('My shop');
    expect(JSON.stringify(template)).not.toMatch(
      /Client Ltd|Sender Ltd|TKL-|base64|aa0000|signatureDataUrl|20\d\d-(?!01-10T09)/,
    );
    expect(applySavedTemplate(blank, template).signatureDataUrl).toBeNull();
  });

  it('bring back the same content and amounts in a new quote', () => {
    const quote = applySavedTemplate(blank, save(source, true));
    expect(quoteSchema.safeParse(quote).error).toBeUndefined();
    expect(quote).toMatchObject({
      number: 'TKL-2026-100',
      status: 'draft',
      issueDate: '2026-03-01',
      sender: blank.sender,
      client: EMPTY_PARTY,
      title: 'Shop',
      language: 'en',
      currency: 'EUR',
      brand: { ...blank.brand, design: 'corporate' },
      notes: 'Notes',
      terms: 'Terms',
      showSignatureBlock: false,
      schedule: { startDate: null, skipWeekends: false },
    });
    expect(quote.sections).toEqual(source.sections);
    expect(computePricing(quote)).toEqual(computePricing(source));
  });

  it('turn fixed payment dates into days after the issue date, never before it', () => {
    const quote = applySavedTemplate(blank, save(source, true));
    expect(quote.paymentStages.map(({ due }) => due)).toEqual([
      { kind: 'date', date: '2026-04-15' },
      { kind: 'milestone', milestoneId: 'm1' },
      { kind: 'date', date: '2026-03-01' },
    ]);
  });

  it('can be saved even if a payment date is centuries away', () => {
    const [stage] = source.paymentStages;
    if (!stage) throw new Error('No stage');
    const far = {
      ...source,
      paymentStages: [{ ...stage, due: { kind: 'date', date: '9026-02-24' } }],
    };
    expect(save(far as Quote, true).paymentStages[0]?.due).toEqual({
      kind: 'after-issue',
      days: 36_500,
    });
  });

  it('leave the terms of the profile alone when they have none', () => {
    const quote = applySavedTemplate(blank, save({ ...source, terms: ' ' }, true));
    expect(quote.terms).toBe('Terms of the profile');
  });

  it('without prices keep no amount at all, but keep percentages', () => {
    const template = save(source, false);
    const items = template.sections.flatMap((section) => section.items);
    expect(items.map(({ unitPrice, unitCost }) => [unitPrice, unitCost])).toEqual([
      [0, null],
      [0, null],
      [0, null],
    ]);
    expect(items.map(({ discount }) => discount)).toEqual([
      null,
      { kind: 'percent', rateBps: 1_000 },
      null,
    ]);
    expect(template.discount).toBeNull();
    expect(items.map(({ title, quantityMilli }) => [title, quantityMilli])).toEqual(
      source.sections[0]?.items.map(({ title, quantityMilli }) => [title, quantityMilli]),
    );
    const percent = save({ ...source, discount: { kind: 'percent', rateBps: 500 } }, false);
    expect(percent.discount).toEqual({ kind: 'percent', rateBps: 500 });
  });

  it('only count as unpriced when no line has a price', () => {
    const amount = (...items: Parameters<typeof buildItem>[0][]) =>
      templateAmount(buildTemplate({ sections: [buildSection(items.map(buildItem))] }));
    expect(amount({ unitPrice: 0 })).toBeNull();
    expect(amount({ unitPrice: 50_00 }, { unitPrice: 0 })).toBe(50_00);
    expect(amount({ unitPrice: 50_00, inclusion: 'optional' })).toBe(0);
  });

  it('are found by name whatever the case', () => {
    const templates = [buildTemplate({ name: 'İnternet Sitesi' })];
    expect(findTemplateByName(templates, ' internet sitesi')).toBe(templates[0]);
    expect(findTemplateByName(templates, 'site')).toBeUndefined();
    expect(findTemplateByName([buildTemplate({ name: ' ' })], '')).toBeUndefined();
  });
});
