import { describe, expect, it } from 'vitest';
import {
  applyChoice,
  addCatalogItem,
  addItem,
  addMilestone,
  addSection,
  addStage,
  applyProfile,
  countLinkedStages,
  moveItem,
  moveMilestone,
  moveSection,
  moveStage,
  removeItem,
  removeMilestone,
  removeSection,
  removeStage,
  updateItem,
  updateMilestone,
  updateSection,
  updateStage,
} from './editing';
import { DEFAULT_PROFILE, filledParts } from './profile';
import { LIMITS, quoteSchema, type PaymentStage, type Quote } from './quote';
import {
  buildCatalogItem,
  buildItem,
  buildMilestone,
  buildQuote,
  buildSection,
} from './testing/builders';

const layout = (quote: Quote) =>
  quote.sections.map((section) => section.items.map((item) => item.id).join(''));
const twoSections = buildQuote({
  sections: [
    buildSection([buildItem({ id: 'a' }), buildItem({ id: 'b' })], { id: 's1' }),
    buildSection([buildItem({ id: 'c' })], { id: 's2' }),
  ],
});
const stage = (
  id: string,
  shareBps: number,
  due: PaymentStage['due'] = { kind: 'acceptance' },
) => ({
  id,
  label: '',
  shareBps,
  due,
});

describe('lines', () => {
  it('move within a section and on into the next one', () => {
    expect(layout(moveItem(twoSections, 'a', 1))).toEqual(['ba', 'c']);
    expect(layout(moveItem(twoSections, 'b', 1))).toEqual(['a', 'bc']);
    expect(layout(moveItem(twoSections, 'c', -1))).toEqual(['abc', '']);
  });

  it('stay put at the very edges, next to a full section, and when unknown', () => {
    expect(moveItem(twoSections, 'a', -1)).toBe(twoSections);
    expect(moveItem(twoSections, 'c', 1)).toBe(twoSections);
    expect(moveItem(twoSections, 'x', 1)).toBe(twoSections);
    const full = buildQuote({
      sections: [
        buildSection([buildItem({ id: 'a' })]),
        buildSection(Array.from({ length: LIMITS.itemsPerSection }, () => buildItem())),
      ],
    });
    expect(moveItem(full, 'a', 1)).toBe(full);
  });

  it('take over unit and tax rate from the line above, or the default tax rate', () => {
    const empty = addSection(buildQuote(), 's');
    const first = addItem(empty, 's', 'i1', 1_000);
    expect(first.sections[0]?.items[0]).toMatchObject({ taxRateBps: 1_000, unit: 'hour' });
    const changed = updateItem(first, 'i1', { taxRateBps: 100, unit: 'day' });
    const second = addItem(addSection(changed, 's2'), 's2', 'i2', 1_000);
    expect(second.sections[1]?.items[0]).toMatchObject({ taxRateBps: 100, unit: 'day' });
    expect(quoteSchema.safeParse(second).success).toBe(true);
  });

  it('can be changed and removed without touching other sections', () => {
    const updated = updateItem(twoSections, 'a', { title: 'New' });
    expect(updated.sections[0]?.items.map((item) => item.title)).toEqual(['New', 'Item']);
    expect(updated.sections[1]).toBe(twoSections.sections[1]);
    expect(layout(removeItem(twoSections, 'a'))).toEqual(['b', 'c']);
  });
});

describe('sections', () => {
  it('can be renamed, moved and removed', () => {
    expect(updateSection(twoSections, 's1', { title: 'X' }).sections[0]?.title).toBe('X');
    expect(layout(moveSection(twoSections, 's1', 1))).toEqual(['c', 'ab']);
    expect(moveSection(twoSections, 's1', -1)).toBe(twoSections);
    expect(layout(removeSection(twoSections, 's1'))).toEqual(['c']);
  });
});

describe('limits', () => {
  it('stop adding instead of producing a quote that cannot be saved', () => {
    let quote = buildQuote();
    for (let i = 0; i <= LIMITS.sections; i++) quote = addSection(quote, `s${i}`);
    for (let i = 0; i <= LIMITS.itemsPerSection; i++) quote = addItem(quote, 's0', `i${i}`, 0);
    for (let i = 0; i <= LIMITS.milestones; i++) quote = addMilestone(quote, `m${i}`);
    for (let i = 0; i <= LIMITS.paymentStages; i++) quote = addStage(quote, `p${i}`);
    expect(quoteSchema.safeParse(quote).success).toBe(true);
    expect(addItem(quote, 'unknown', 'x', 0)).toBe(quote);
  });
});

describe('milestones', () => {
  const quote = buildQuote({
    schedule: {
      startDate: null,
      skipWeekends: false,
      milestones: [
        buildMilestone({ id: 'm1', durationDays: 10 }),
        buildMilestone({ id: 'm2', startOffsetDays: 4, durationDays: 3 }),
      ],
    },
    paymentStages: [
      stage('p1', 5_000, { kind: 'milestone', milestoneId: 'm1' }),
      stage('p2', 5_000, { kind: 'milestone', milestoneId: 'm2' }),
    ],
  });

  it('release their payment stages when removed, keeping the quote valid', () => {
    expect(countLinkedStages(quote, 'm1')).toBe(1);
    const result = removeMilestone(quote, 'm1');
    expect(result.paymentStages.map(({ due }) => due.kind)).toEqual(['acceptance', 'milestone']);
    expect(result.paymentStages.map(({ shareBps }) => shareBps)).toEqual([5_000, 5_000]);
    expect(quoteSchema.safeParse(result).success).toBe(true);
  });

  it('are added after the latest end and can be changed and moved', () => {
    expect(addMilestone(quote, 'm3').schedule.milestones[2]?.startOffsetDays).toBe(10);
    expect(updateMilestone(quote, 'm2', { title: 'Beta' }).schedule.milestones[1]?.title).toBe(
      'Beta',
    );
    expect(moveMilestone(quote, 'm2', -1).schedule.milestones.map(({ id }) => id)).toEqual([
      'm2',
      'm1',
    ]);
    expect(moveMilestone(quote, 'm2', 1)).toBe(quote);
  });
});

describe('payment stages', () => {
  it('take the remaining share when added', () => {
    let quote = addStage(buildQuote(), 'p1');
    expect(quote.paymentStages[0]?.shareBps).toBe(10_000);
    quote = addStage(updateStage(quote, 'p1', { shareBps: 4_000 }), 'p2');
    expect(quote.paymentStages[1]?.shareBps).toBe(6_000);
    expect(addStage(quote, 'p3').paymentStages[2]?.shareBps).toBe(0);
  });

  it('can be moved and removed', () => {
    const quote = buildQuote({ paymentStages: [stage('p1', 1), stage('p2', 2)] });
    expect(moveStage(quote, 'p1', 1).paymentStages.map(({ id }) => id)).toEqual(['p2', 'p1']);
    expect(moveStage(quote, 'p1', -1)).toBe(quote);
    expect(removeStage(quote, 'p1').paymentStages.map(({ id }) => id)).toEqual(['p2']);
  });
});

describe('applyProfile', () => {
  it('updates sender, brand and terms but never what prices mean', () => {
    const quote = buildQuote({ currency: 'EUR', terms: 'Own terms' });
    const profile = {
      ...DEFAULT_PROFILE,
      sender: { ...DEFAULT_PROFILE.sender, name: 'Me' },
      currency: 'USD',
    } as const;
    expect(applyProfile(quote, profile)).toEqual({ ...quote, sender: profile.sender });
    expect(applyProfile(quote, { ...profile, terms: 'Net 30' }).terms).toBe('Net 30');
  });

  it('copies a catalog item, but no amounts in another currency', () => {
    const entry = buildCatalogItem({ currency: 'EUR', unitPrice: 5, unitCost: 3, title: 'Audit' });
    const quote = buildQuote({ currency: 'EUR', sections: [buildSection([], { id: 's' })] });
    const added = (from: Quote) => addCatalogItem(from, 's', 'new', entry).sections[0]?.items[0];
    expect(added(quote)).toMatchObject({ id: 'new', title: 'Audit', unitPrice: 5, unitCost: 3 });
    expect(added({ ...quote, currency: 'TRY' })).toMatchObject({ unitPrice: 0, unitCost: null });
    expect(quoteSchema.safeParse(addCatalogItem(quote, 's', 'new', entry)).success).toBe(true);

    const full = buildQuote({
      sections: [
        buildSection(
          Array.from({ length: 50 }, () => buildItem()),
          { id: 's' },
        ),
      ],
    });
    expect(addCatalogItem(full, 's', 'new', entry)).toBe(full);
    expect(addCatalogItem(quote, 'missing', 'new', entry)).toBe(quote);
  });

  it('copies only the parts of the profile that were filled in', () => {
    const quote = buildQuote({
      sender: { ...DEFAULT_PROFILE.sender, company: 'Studio' },
      brand: { accentColor: '#ff0000', logoDataUrl: null, design: 'classic' as const },
      terms: 'Own terms',
    });
    expect(applyProfile(quote, DEFAULT_PROFILE)).toEqual(quote);

    const brand = {
      accentColor: '#1F3A5F',
      logoDataUrl: 'data:image/png;base64,AAAA',
      design: 'classic' as const,
    };
    expect(applyProfile(quote, { ...DEFAULT_PROFILE, brand })).toEqual({ ...quote, brand });
  });

  it.each([
    [DEFAULT_PROFILE, []],
    [{ ...DEFAULT_PROFILE, sender: { ...DEFAULT_PROFILE.sender, taxNumber: '1' } }, ['sender']],
    [
      {
        ...DEFAULT_PROFILE,
        brand: { accentColor: '#000000', logoDataUrl: null, design: 'classic' as const },
      },
      ['brand'],
    ],
    [
      { ...DEFAULT_PROFILE, brand: { ...DEFAULT_PROFILE.brand, design: 'minimal' as const } },
      ['brand'],
    ],
    [{ ...DEFAULT_PROFILE, terms: 'Net 30' }, ['terms']],
    [{ ...DEFAULT_PROFILE, currency: 'EUR' as const, terms: ' ' }, []],
  ])('recognizes which parts are filled in (%#)', (profile, expected) => {
    const filled = Object.entries(filledParts(profile)).filter(([, isFilled]) => isFilled);
    expect(filled.map(([part]) => part)).toEqual(expected);
  });
});

describe('applyChoice', () => {
  it('counts exactly the chosen options and never touches included lines', () => {
    const quote = buildQuote({
      sections: [
        buildSection([
          buildItem({ id: 'a' }),
          buildItem({ id: 'b', inclusion: 'optional' }),
          buildItem({ id: 'c', inclusion: 'optional-selected' }),
        ]),
      ],
    });
    const inclusions = applyChoice(quote, {
      packageId: null,
      optionIds: ['a', 'b', 'gone'],
    }).sections[0]?.items.map(({ inclusion }) => inclusion);
    expect(inclusions).toEqual(['included', 'optional-selected', 'optional']);
  });
});
