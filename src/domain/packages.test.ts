import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toClientQuote } from './client-quote';
import {
  changeStatus,
  createRevision,
  duplicateQuote,
  groupFamilies,
  type Stamp,
} from './lifecycle';
import { compareQuotes } from './comparison';
import {
  addPackage,
  addPackages,
  movePackage,
  putInPackage,
  removePackage,
  removePackages,
  updateItem,
  updatePackage,
  updatePackages,
} from './editing';
import { computeMargin } from './margin';
import { activePackageId, activeSections, withPackage } from './packages';
import { computePricing, isDiscountCapped, isQuoteDiscountCapped } from './pricing';
import { quoteSchema, type Packages, type Quote } from './quote';
import { applySavedTemplate, templateAmount, toTemplate } from './saved-template';
import { checkBeforeSending } from './send-check';
import { packagedQuoteArbitrary } from './testing/arbitraries';
import { buildItem, buildQuote, buildSection, buildTemplate } from './testing/builders';

const stamp: Stamp = { id: 'new', now: '2026-06-01T10:00:00.000Z', today: '2026-01-06' };
const packages: Packages = {
  tiers: [
    { id: 'basic', name: 'Temel', description: '' },
    { id: 'full', name: 'Kapsamlı', description: '' },
  ],
  recommendedId: 'full',
  defaultId: 'basic',
};
const items = [
  buildItem({ id: 'all', unitPrice: 100_00, unitCost: 10_00 }),
  buildItem({ id: 'full-only', unitPrice: 50_00, packageIds: ['full'] }),
  buildItem({ id: 'extra', unitPrice: 7_00, packageIds: ['full'], inclusion: 'optional' }),
  buildItem({ id: 'nowhere', unitPrice: 1_00, packageIds: [] }),
];
const quote = buildQuote({ packages, sections: [buildSection(items)] });
/** Without the line that nobody gets. */
const offered = { ...quote, sections: [buildSection(items.slice(0, 3))] };
const familyOf = (current: Quote) => {
  const [family] = groupFamilies([current]);
  if (!family) throw new Error('No family');
  return family;
};
const idsOf = (source: Quote) =>
  activeSections(source).flatMap((section) => section.items.map(({ id }) => id));
const isValid = (overrides: Partial<Quote>) =>
  quoteSchema.safeParse({ ...quote, ...overrides }).success;

describe('the active package', () => {
  it('is the default one until the client has taken another', () => {
    expect(activePackageId(quote)).toBe('basic');
    expect(idsOf(quote)).toEqual(['all']);
    const accepted: Quote = { ...quote, status: 'approved', acceptedPackageId: 'full' };
    expect(activePackageId(accepted)).toBe('full');
    expect(idsOf(accepted)).toEqual(['all', 'full-only', 'extra']);
  });

  it('decides every total', () => {
    const full: Quote = { ...quote, packages: { ...packages, defaultId: 'full' } };
    expect(computePricing(quote).payable).toBe(100_00);
    expect(computePricing(full).payable).toBe(150_00);
    expect(computePricing(quote).optionalLines).toEqual([]);
    expect(computePricing(full).optionalLines).toHaveLength(1);
    expect(computeMargin(quote, computePricing(quote)).itemIdsMissingCost).toEqual([]);
    expect(computeMargin(full, computePricing(full)).itemIdsMissingCost).toEqual(['full-only']);
    // The document and the totals cannot disagree, and it holds no line of another package.
    expect(toClientQuote(quote).basis.lines.map(({ id }) => id)).toEqual(['all']);
    expect(toClientQuote(full).totals.payable).toBe(150_00);
  });

  it('gives the same as an ordinary quote with only its lines', async () => {
    await fc.assert(
      fc.property(packagedQuoteArbitrary, (packaged) => {
        expect(quoteSchema.parse(JSON.parse(JSON.stringify(packaged)))).toEqual(packaged);
        const plain: Quote = {
          ...packaged,
          packages: null,
          sections: activeSections(packaged).map((section) => ({
            ...section,
            items: section.items.map((item) => ({ ...item, packageIds: null })),
          })),
        };
        expect(quoteSchema.safeParse(plain).success).toBe(true);
        const pricing = computePricing(packaged);
        expect(pricing).toEqual(computePricing(plain));
        expect(computeMargin(packaged, pricing)).toEqual(computeMargin(plain, pricing));
        expect({ ...toClientQuote(packaged), packages: null }).toEqual(toClientQuote(plain));
      }),
    );
  });

  it('does not exist in an ordinary quote, which stays as it is', () => {
    const plain = buildQuote({ sections: [buildSection([buildItem()])] });
    expect(activePackageId(plain)).toBeNull();
    expect(activeSections(plain)).toBe(plain.sections);
  });

  it('needs a line before the quote can be sent', () => {
    const empty: Quote = {
      ...quote,
      sections: [buildSection([buildItem({ packageIds: ['full'] })])],
    };
    expect(checkBeforeSending(empty, stamp.today).blockers).toEqual(['empty-package']);
    const optional = buildItem({ inclusion: 'optional' });
    const none: Quote = { ...quote, sections: [buildSection([optional])] };
    expect(checkBeforeSending(none, stamp.today).blockers).toEqual(['no-lines']);
    expect(checkBeforeSending(offered, stamp.today).blockers).toEqual([]);
  });
});

describe('the accepted package', () => {
  const sent: Quote = { ...quote, status: 'sent' };
  const approve = (id: string | null) => changeStatus(familyOf(sent), 'approved', stamp, id);

  it('is noted with the approval, and taken back with it', () => {
    const approved = approve('full');
    expect(quoteSchema.parse(approved).acceptedPackageId).toBe('full');
    for (const status of ['sent', 'rejected'] as const) {
      const corrected = changeStatus(familyOf(approved), status, stamp);
      expect(quoteSchema.parse(corrected).acceptedPackageId).toBeNull();
    }
    // Which one has to be said: taking the suggested one silently could be wrong.
    for (const id of ['missing', null]) {
      expect(() => approve(id)).toThrow('This package does not exist');
    }
  });

  it('is what the next revision starts from, but not a copy for somebody else', () => {
    const approved = approve('full');
    const revision = createRevision(familyOf(approved), stamp);
    expect(revision).toMatchObject({ acceptedPackageId: null, packages: { defaultId: 'full' } });
    const copy = duplicateQuote(approved, 'TKL-2026-009', stamp);
    expect(copy).toMatchObject({ acceptedPackageId: null, packages: { defaultId: 'basic' } });
    expect([revision, copy].map((draft) => quoteSchema.safeParse(draft).success)).toEqual([
      true,
      true,
    ]);
  });

  it('does not exist without packages', () => {
    const plain = buildQuote({ status: 'sent', sections: [buildSection([buildItem()])] });
    expect(changeStatus(familyOf(plain), 'approved', stamp).acceptedPackageId).toBeNull();
    expect(() => changeStatus(familyOf(plain), 'approved', stamp, 'full')).toThrow();
  });
});

describe('the schema of packages', () => {
  const [first] = packages.tiers;
  if (!first) throw new Error('No package');

  it.each<[string, Partial<Quote>]>([
    ['a single package', { packages: { ...packages, tiers: [first] } }],
    ['four packages', { packages: { ...packages, tiers: [...packages.tiers, first, first] } }],
    ['the same package twice', { packages: { ...packages, tiers: [first, first] } }],
    ['an unknown default', { packages: { ...packages, defaultId: 'x' } }],
    ['an unknown recommendation', { packages: { ...packages, recommendedId: 'x' } }],
    [
      'a line in an unknown package',
      { sections: [buildSection([buildItem({ packageIds: ['x'] })])] },
    ],
    [
      'a line twice in a package',
      { sections: [buildSection([buildItem({ packageIds: ['full', 'full'] })])] },
    ],
    ['lines that name packages when there are none', { packages: null }],
    ['an accepted package before the approval', { status: 'sent', acceptedPackageId: 'full' }],
    ['an approval without a package', { status: 'approved' }],
    ['an approval of an unknown package', { status: 'approved', acceptedPackageId: 'x' }],
  ])('rejects %s', (_, overrides) => {
    expect(isValid({})).toBe(true);
    expect(isValid(overrides)).toBe(false);
  });
});

it('templates keep the packages', () => {
  const template = buildTemplate(toTemplate(quote, { name: 'Site', keepPrices: true }));
  expect(templateAmount(template)).toBe(100_00);
  const draft = applySavedTemplate(buildQuote(), template);
  expect(quoteSchema.parse(draft)).toMatchObject({ packages, acceptedPackageId: null });
  expect(computePricing(draft).payable).toBe(100_00);
});

describe('before sending', () => {
  const check = (changed: Partial<Quote>) =>
    checkBeforeSending({ ...offered, ...changed }, stamp.today);

  it('a line in no package is in the way', () => {
    expect(checkBeforeSending(quote, stamp.today).blockers).toEqual(['line-without-package']);
  });

  it('packages with the same content are pointed out', () => {
    const three: Packages = {
      ...packages,
      tiers: [...packages.tiers, { id: 'more', name: '', description: '' }],
    };
    const line = (packageIds: string[] | null) => [buildSection([buildItem({ packageIds })])];
    const { blockers, warnings } = check({ packages: three, sections: line(null) });
    expect(blockers).toEqual([]);
    expect(warnings).toContainEqual({
      kind: 'same-packages',
      names: [
        { position: 1, name: 'Temel' },
        { position: 2, name: 'Kapsamlı' },
        { position: 3, name: '' },
      ],
    });
    expect(check({}).warnings.map(({ kind }) => kind)).not.toContain('same-packages');
  });

  it('the discount field of the form warns exactly when the send check does', async () => {
    await fc.assert(
      fc.property(packagedQuoteArbitrary, (packaged) => {
        const capped = packaged.packages?.tiers.some(({ id }) =>
          isDiscountCapped(computePricing(withPackage(packaged, id)).subtotal, packaged.discount),
        );
        expect(isQuoteDiscountCapped(packaged)).toBe(capped);
        const kinds = checkBeforeSending(packaged, stamp.today).warnings.map(({ kind }) => kind);
        expect(kinds.includes('quote-discount-capped')).toBe(capped);
      }),
    );
  });

  it('discounts are checked in every package, for the price the line has there', () => {
    const discounted = (id: string, amount: number) =>
      buildItem({
        id,
        unitPrice: 50_00,
        packageIds: ['full'],
        discount: { kind: 'amount', amount },
      });
    const kinds = (changed: Partial<Quote>) => check(changed).warnings.map(({ kind }) => kind);
    const [first] = items;
    if (!first) throw new Error('No line');
    // Only in the package that does not count for now.
    expect(kinds({ sections: [buildSection([first, discounted('x', 10_00)])] })).not.toContain(
      'line-discount-capped',
    );
    expect(kinds({ sections: [buildSection([first, discounted('x', 60_00)])] })).toContain(
      'line-discount-capped',
    );
    // Fits into the large package, but not into the small one.
    const discount = { kind: 'amount', amount: 120_00 } as const;
    const full: Packages = { ...packages, defaultId: 'full' };
    expect(kinds({ packages: full, discount })).toContain('quote-discount-capped');
  });
});

describe('what the client sees', () => {
  it('is every package with its own totals, and every line that is offered', () => {
    const { packages: shown } = toClientQuote(quote);
    expect(shown?.tiers).toMatchObject([
      { position: 1, name: 'Temel', isRecommended: false, totals: { payable: 100_00 } },
      { position: 2, name: 'Kapsamlı', isRecommended: true, totals: { payable: 150_00 } },
    ]);
    expect(shown).toMatchObject({ active: { id: 'basic' }, isAccepted: false });
    expect(shown?.lines.map(({ id, packageIds }) => [id, packageIds])).toEqual([
      ['all', ['basic', 'full']],
      ['full-only', ['full']],
      ['extra', ['full']],
    ]);
    const accepted: Quote = { ...quote, status: 'approved', acceptedPackageId: 'full' };
    expect(toClientQuote(accepted).packages).toMatchObject({
      active: { id: 'full' },
      isAccepted: true,
    });
  });

  it('adds up in every package as if it were the only one', async () => {
    await fc.assert(
      fc.property(packagedQuoteArbitrary, (packaged) => {
        for (const { id, totals } of toClientQuote(packaged).packages?.tiers ?? []) {
          expect(totals).toEqual(toClientQuote(withPackage(packaged, id)).totals);
        }
      }),
    );
  });

  it('contains no cost, not even in a comparison', async () => {
    const secret = 98_765_43;
    const costs = (source: Quote, unitCost: number | null): Quote => ({
      ...source,
      sections: source.sections.map((section) => ({
        ...section,
        items: section.items.map((item) => ({ ...item, unitCost })),
      })),
    });
    await fc.assert(
      fc.property(packagedQuoteArbitrary, (packaged) => {
        const [before, after] = [costs(packaged, null), costs(packaged, secret)].map(toClientQuote);
        expect(after).toEqual(before);
      }),
    );
    const client = toClientQuote(costs(quote, secret));
    const comparison = compareQuotes(client, toClientQuote(costs(buildQuote(), secret)));
    for (const text of [JSON.stringify(client), JSON.stringify(comparison)]) {
      expect(text).not.toMatch(/9876543|unitCost|98[.,]765/);
    }
  });
});

describe('editing packages', () => {
  const plain = buildQuote({
    sections: [buildSection([buildItem({ id: 'x' }), buildItem({ id: 'y' })])],
  });
  const names = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ];
  const three = addPackages(plain, names);
  const where = (source: Quote) =>
    source.sections.flatMap((section) => section.items.map(({ packageIds }) => packageIds));

  it('starts with every line everywhere, and the middle one suggested', () => {
    expect(quoteSchema.parse(three).packages).toMatchObject({
      tiers: names,
      recommendedId: 'b',
      defaultId: 'b',
    });
    expect(where(three)).toEqual([null, null]);
    expect(addPackages(three, names)).toBe(three);
  });

  it('puts lines in and takes them out', () => {
    const out = putInPackage(three, 'x', 'a', false);
    expect(where(out)).toEqual([['b', 'c'], null]);
    expect(where(putInPackage(out, 'x', 'a', true))).toEqual([null, null]);
    const nowhere = ['a', 'b', 'c'].reduce((q, id) => putInPackage(q, 'x', id, false), three);
    expect(where(nowhere)).toEqual([[], null]);
    expect(putInPackage(plain, 'x', 'a', false)).toBe(plain);
  });

  it('keeps every line and only valid references when a package goes', () => {
    const only = putInPackage(putInPackage(three, 'x', 'a', false), 'x', 'c', false);
    const without = removePackage(only, 'b');
    expect(quoteSchema.safeParse(without).success).toBe(true);
    expect(where(without)).toEqual([[], null]);
    expect(without.packages).toMatchObject({ recommendedId: null, defaultId: 'a' });
    // A choice needs two.
    expect(removePackage(without, 'a')).toBe(without);
    expect(removePackage(three, 'missing')).toBe(three);
    // Being in all that are left is the same as being in all.
    expect(where(removePackage(putInPackage(three, 'x', 'a', false), 'a'))).toEqual([null, null]);
  });

  it('starts another one with the lines of the last', () => {
    const two = removePackage(three, 'c');
    const small = putInPackage(putInPackage(two, 'x', 'b', false), 'y', 'a', false);
    const added = addPackage(small, { id: 'd', name: 'D' });
    expect(where(added)).toEqual([['a'], ['b', 'd']]);
    expect(addPackage(three, { id: 'd', name: 'D' })).toBe(three);
  });

  it('changes names and order without changing the content', () => {
    const named = updatePackage(putInPackage(three, 'x', 'a', false), 'a', { name: 'Mini' });
    const moved = movePackage(named, 'a', 1);
    expect(moved.packages?.tiers.map(({ name }) => name)).toEqual(['B', 'Mini', 'C']);
    expect(where(moved)).toEqual([['b', 'c'], null]);
    expect(movePackage(three, 'a', -1)).toBe(three);
    expect(updatePackages(plain, { recommendedId: null })).toBe(plain);
  });

  it('can be undone altogether without losing a line', () => {
    const back = removePackages(putInPackage(three, 'x', 'a', false));
    expect(back).toEqual(plain);
  });
});

describe('comparing revisions', () => {
  const compare = (before: Quote, after: Quote) =>
    compareQuotes(toClientQuote(before), toClientQuote(after));

  it('finds a change in a package that does not count for now', () => {
    const cheaper = updateItem(offered, 'full-only', { unitPrice: 40_00 });
    const { items: changed, packages: tiers, totals } = compare(offered, cheaper);
    expect(changed).toMatchObject([
      { id: 'full-only', fields: [{ field: 'unitPrice' }, { field: 'net' }] },
    ]);
    expect(tiers).toMatchObject([
      { id: 'full', fields: [{ field: 'netTotal' }, { field: 'payable' }] },
    ]);
    expect(totals.every(({ before, after }) => before === after)).toBe(true);
  });

  it('says when a line changes packages, and does not repeat a new name for every line', () => {
    const moved = putInPackage(offered, 'full-only', 'basic', true);
    expect(compare(offered, moved).items).toMatchObject([
      { id: 'full-only', fields: [{ field: 'packages', after: { isAll: true } }] },
    ]);
    const renamed = compare(offered, updatePackage(offered, 'full', { name: 'Her şey' }));
    expect(renamed.items).toEqual([]);
    expect(renamed.packages).toMatchObject([{ kind: 'changed', fields: [{ field: 'title' }] }]);
  });

  it('says when another package is used for the totals', () => {
    const other = updatePackages(offered, { defaultId: 'full' });
    expect(compare(offered, other).details).toMatchObject([
      { field: 'package', before: { name: 'Temel' }, after: { name: 'Kapsamlı' } },
    ]);
    expect(compare(offered, offered).hasChanges).toBe(false);
  });

  it('shows new packages, and only the lines that are not in all of them', () => {
    const plain = removePackages(offered);
    const { packages: tiers, items: changed } = compare(plain, offered);
    expect(tiers.map(({ kind }) => kind)).toEqual(['added', 'added']);
    expect(changed.map(({ id }) => id)).toEqual(['full-only', 'extra']);
  });
});
