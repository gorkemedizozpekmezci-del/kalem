import { createQuoteBackup } from '../src/domain/backup';
import type { Party, Quote } from '../src/domain/quote';
import {
  buildItem,
  buildMilestone,
  buildQuote,
  buildSection,
} from '../src/domain/testing/builders';

/** Occurs in every test quote as an internal cost, and must never be printed. */
export const SECRET_COST = 777_31;
export const SECRET_PATTERN = /777[.,]31/;

const sender: Party = {
  name: 'Ayşe Işık',
  company: 'Stüdyo Kalem',
  email: 'merhaba@studyokalem.example',
  phone: '+90 212 000 00 00',
  website: 'studyokalem.example',
  address: 'Çınar Sokak No: 12/4\nKadıköy, İstanbul',
  taxOffice: 'Kadıköy',
  taxNumber: '1234567890',
};
const client: Party = {
  ...sender,
  name: 'Deniz Yılmaz',
  company: 'Mavi Liman Lojistik A.Ş.',
  email: 'deniz@maviliman.example',
  website: '',
  taxOffice: '',
  taxNumber: '',
};

const sentence =
  'Çalışma, üzerinde anlaşılan kapsamla sınırlıdır; ek istekler ayrıca fiyatlandırılır ve yazılı onayla başlar. ';

/** Several pages: long tables, a paragraph across pages, optional lines, schedule and payments. */
export const longQuote: Quote = buildQuote({
  id: 'long',
  revision: 2,
  title: 'Kurumsal web sitesi ve müşteri portalı',
  sender,
  client,
  sections: ['Keşif ve tasarım', 'Geliştirme', 'Yayın'].map((title, s) =>
    buildSection(
      Array.from({ length: 9 }, (_, i) =>
        buildItem({
          title: `${title}, iş paketi ${i + 1}${i % 4 === 1 ? ' (tüm ekran boyutları, erişilebilirlik denetimi ve teslim sonrası düzeltmeler dahil)' : ''}`,
          description: i % 3 === 0 ? sentence.repeat(1 + ((s + i) % 3)) : '',
          unit: (['hour', 'day', 'fixed'] as const)[i % 3] ?? 'hour',
          quantityMilli: 1_000 + i * 1_500,
          unitPrice: 1_250_75 + i * 100_00,
          unitCost: SECRET_COST,
          taxRateBps: i % 5 === 0 ? 1_000 : 2_000,
          discount: i === 2 ? { kind: 'percent', rateBps: 1_000 } : null,
          inclusion: i === 8 ? 'optional' : 'included',
        }),
      ),
      { title },
    ),
  ),
  discount: { kind: 'percent', rateBps: 500 },
  withholding: { enabled: true, rateBps: 2_000 },
  schedule: {
    startDate: '2026-02-02',
    skipWeekends: true,
    milestones: Array.from({ length: 6 }, (_, i) =>
      buildMilestone({
        id: `m${i}`,
        title: `Aşama ${i + 1}: teslim`,
        startOffsetDays: i * 7,
        durationDays: 8,
        deliverables: ['Çalışan sürüm', 'Kısa kullanım notu'],
      }),
    ),
  },
  paymentStages: [
    { id: 'p1', label: 'Peşinat', shareBps: 4_000, due: { kind: 'acceptance' } },
    { id: 'p2', label: '', shareBps: 3_000, due: { kind: 'milestone', milestoneId: 'm2' } },
    { id: 'p3', label: 'Kapanış', shareBps: 3_000, due: { kind: 'date', date: '2026-04-30' } },
  ],
  notes: 'Bu teklif iki revizyon turu içerir.\n\nSorularınız için bize yazabilirsiniz.',
  terms: Array.from({ length: 14 }, (_, i) => `${i + 1}. ${sentence.repeat(1 + (i % 4))}`).join(
    '\n',
  ),
});

/** One of everything, but short. */
export const compactQuote: Quote = {
  ...longQuote,
  id: 'compact',
  number: 'TKL-2026-003',
  sections: longQuote.sections.slice(0, 2).map((section) => ({
    ...section,
    items: section.items.filter((_, index) => [0, 2, 8].includes(index)),
  })),
  terms: 'Net 30',
};

const [basic, standard, full] = ['Temel', 'Standart', 'Kapsamlı'].map((name) => ({
  id: name.toLowerCase(),
  name,
  description: '',
}));
if (!basic || !standard || !full) throw new Error('No packages');

/** Three packages: each contains more of the lines than the one before. */
export const inPackages = (quote: Quote): Quote => ({
  ...quote,
  packages: {
    tiers: [
      { ...basic, description: 'Yayına çıkmak için gereken en küçük kapsam.' },
      standard,
      full,
    ],
    recommendedId: standard.id,
    defaultId: standard.id,
  },
  sections: quote.sections.map((section) => ({
    ...section,
    items: section.items.map((item, index) => ({
      ...item,
      packageIds: [null, [standard.id, full.id], [full.id]][index % 3] ?? null,
    })),
  })),
});
export const packagedQuote: Quote = inPackages({
  ...compactQuote,
  id: 'packaged',
  number: 'TKL-2026-005',
  revision: 1,
  // Every package has a line that only counts there.
  sections: compactQuote.sections.map((section, index) => ({
    ...section,
    items: section.items.map((item, at) => ({
      ...item,
      inclusion: index === 0 && at === 2 ? 'included' : item.inclusion,
    })),
  })),
});

/** The least a sent quote can contain; everything optional is empty. */
export const shortQuote: Quote = buildQuote({
  id: 'short',
  number: 'TKL-2026-002',
  status: 'sent',
  language: 'en',
  currency: 'EUR',
  title: 'Consulting',
  sections: [
    buildSection(
      [buildItem({ title: 'Workshop', quantityMilli: 1_500, unit: 'day', unitCost: SECRET_COST })],
      { title: '' },
    ),
  ],
  brand: { accentColor: '#ffee58', logoDataUrl: null, design: 'classic' },
  showSignatureBlock: false,
});

/** Largest amounts, unbroken words, very long texts and many lines. */
export const extremeMarkers = ['endofdescription', 'endofterms', 'lastitem', '99,999,999.99'];
export const extremeQuote: Quote = buildQuote({
  id: 'extreme',
  language: 'en',
  title: 'W'.repeat(300),
  client: { ...client, company: 'M'.repeat(300), address: 'x\n'.repeat(500) },
  sections: [
    buildSection([
      buildItem({
        title: 'https://example.com/' + 'a'.repeat(280),
        description: `${'long '.repeat(1_900)}endofdescription`,
        unitPrice: 99_999_999_99,
        quantityMilli: 100_000,
        taxRateBps: 2_000,
      }),
      ...Array.from({ length: 48 }, () => buildItem()),
      buildItem({ title: 'lastitem' }),
    ]),
  ],
  terms: `${'line\n'.repeat(1_900)}endofterms`,
});

export const asBackup = (quote: Quote) =>
  JSON.stringify(
    createQuoteBackup(
      { number: quote.number, current: quote, previous: [] },
      [],
      '2026-01-05T09:00:00.000Z',
    ),
  );
