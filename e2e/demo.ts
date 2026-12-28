/** An invented studio with invented clients, for the screenshots in the README. */
import { createWorkspaceBackup } from '../src/domain/backup';
import { NO_LINKS } from '../src/domain/client-links';
import { defaultRateInputs } from '../src/domain/hourly-rate';
import { emptyJob, type Job } from '../src/domain/job';
import { toCatalogValues } from '../src/domain/library';
import type { Language, LineItem, Party, Quote } from '../src/domain/quote';
import { applyTemplate, type TemplateId } from '../src/domain/templates';
import { buildQuote } from '../src/domain/testing/builders';
import { DEFAULT_SETTINGS, EMPTY_WORKSPACE } from '../src/domain/workspace';

export const TODAY = '2026-03-16';

const blank: Party = {
  name: '',
  company: '',
  email: '',
  phone: '',
  website: '',
  address: '',
  taxOffice: '',
  taxNumber: '',
};
const sender: Party = {
  ...blank,
  name: 'Elif Aydın',
  company: 'Atölye Kuzey',
  email: 'hello@atolyekuzey.example',
  website: 'atolyekuzey.example',
  address: 'Moda Caddesi 18\nKadıköy, İstanbul',
};
const brand = { accentColor: '#0f766e', logoDataUrl: null, design: 'classic' as const };

interface Demo {
  id: string;
  sequence: number;
  template: TemplateId;
  language: Language;
  currency: Quote['currency'];
  /** Price and internal cost per hour; days and fixed items are derived from it. */
  rate: [price: number, cost: number];
  client: Partial<Party>;
  title: string;
  /** When the work begins, unless in the middle of April. */
  start?: string;
  overrides?: Partial<Quote>;
}

const HOURS = { hour: 1, day: 8, fixed: 6 } as const;

function price(item: LineItem, [hourly, cost]: [number, number]): LineItem {
  const hours = HOURS[item.unit];
  return { ...item, unitPrice: hourly * hours * 100, unitCost: cost * hours * 100 };
}

function build(demo: Demo): Quote {
  const draft = buildQuote({
    id: demo.id,
    number: `TKL-2026-${String(demo.sequence).padStart(3, '0')}`,
    language: demo.language,
    currency: demo.currency,
    issueDate: '2026-03-10',
    validUntil: '2026-04-09',
    sender,
    brand,
    client: { ...blank, ...demo.client },
    updatedAt: `2026-03-10T09:${String(demo.sequence).padStart(2, '0')}:00.000Z`,
  });
  const quote = applyTemplate(draft, demo.template, 2_000);
  return {
    ...quote,
    title: demo.title,
    sections: quote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => price(item, demo.rate)),
    })),
    schedule: { ...quote.schedule, startDate: demo.start ?? '2026-04-13', skipWeekends: true },
    ...demo.overrides,
  };
}

export const ENGLISH_ID = 'harbour';
export const TURKISH_ID = 'cinar';
/** Two revisions of one quote. */
export const PACKAGED_ID = 'aster';
export const FINISHED_NUMBER = 'TKL-2026-009';
/** With two approved quotes and some payments. */
export const CLIENT_ID = 'client-linden';
export const REVISED_IDS = ['bluefern-1', 'bluefern'] as const;

const quotes = [
  build({
    id: ENGLISH_ID,
    sequence: 14,
    template: 'web',
    language: 'en',
    currency: 'EUR',
    rate: [65, 38],
    client: {
      company: 'Harbour & Pine Ltd',
      name: 'Nora Whitfield',
      email: 'nora@harbourpine.example',
    },
    title: 'Online shop relaunch',
    overrides: { discount: { kind: 'percent', rateBps: 500 } },
  }),
  build({
    id: TURKISH_ID,
    sequence: 13,
    template: 'design',
    language: 'tr',
    currency: 'TRY',
    rate: [1_400, 750],
    client: { company: 'Çınar Kahve A.Ş.', name: 'Mert Doğan', email: 'mert@cinarkahve.example' },
    title: 'Mobil sipariş uygulaması tasarımı',
    overrides: { status: 'sent', sentAt: '2026-03-10T10:00:00.000Z', validUntil: '2026-03-20' },
  }),
  build({
    id: 'bluefern',
    sequence: 12,
    template: 'consulting',
    language: 'en',
    currency: 'GBP',
    rate: [90, 45],
    client: { company: 'Bluefern Clinics' },
    title: 'Patient portal roadmap',
    start: '2026-03-30',
    overrides: {
      status: 'approved',
      revision: 2,
      discount: { kind: 'percent', rateBps: 500 },
    },
  }),
  build({
    id: 'lale',
    sequence: 11,
    template: 'web',
    language: 'tr',
    currency: 'TRY',
    rate: [1_200, 700],
    client: { company: 'Lale Yayınevi' },
    title: 'Kitap kataloğu ve sipariş sitesi',
    overrides: { status: 'sent', issueDate: '2026-02-01', validUntil: '2026-03-03' },
  }),
  build({
    id: 'orion',
    sequence: 10,
    template: 'design',
    language: 'en',
    currency: 'USD',
    rate: [80, 42],
    client: { company: 'Orion Fitness' },
    title: 'Member app redesign',
    overrides: { status: 'rejected' },
  }),
];

const TIERS = ['Basic', 'Standard', 'Complete'].map((name) => ({
  id: name,
  name,
  description: '',
}));
const UPPER = ['Standard', 'Complete'];
const ONLY_IN: Record<string, string[]> = {
  ...{ 'item-1-1': UPPER, 'item-1-2': UPPER, 'item-2-4': UPPER, 'item-2-5': ['Complete'] },
};

const packaged = build({
  id: PACKAGED_ID,
  sequence: 15,
  template: 'design',
  language: 'en',
  currency: 'EUR',
  rate: [70, 40],
  client: { company: 'Aster Travel', name: 'Lea Moreau' },
  title: 'Booking app design',
  overrides: { packages: { tiers: TIERS, recommendedId: 'Standard', defaultId: 'Standard' } },
});
quotes.unshift({
  ...packaged,
  sections: packaged.sections.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      ONLY_IN[item.id]
        ? { ...item, packageIds: ONLY_IN[item.id] ?? null, inclusion: 'included' as const }
        : item,
    ),
  })),
  // For the coach to have something to say.
  terms: 'Prices exclude VAT.',
  paymentStages: packaged.paymentStages
    .slice(-1)
    .map((stage) => ({ ...stage, label: 'Final handover', shareBps: 10_000 })),
});
quotes.push(
  build({
    id: 'linden',
    sequence: 9,
    template: 'consulting',
    language: 'en',
    currency: 'GBP',
    rate: [95, 50],
    // The same client as before, to have a history.
    client: { company: 'Bluefern Clinics' },
    title: 'Appointment app concept',
    start: '2026-01-19',
    overrides: { status: 'approved', issueDate: '2026-01-12', validUntil: '2026-02-11' },
  }),
);

const spent = (itemId: string, quantityMilli: number, unit: 'hour' | 'day') => ({
  ...{ itemId, time: { quantityMilli, unit }, extraCost: null },
});
const deposit = (amount: number, paidOn: string) => ({
  ...{ id: 'deposit', stageId: 'stage-1', received: { amount, currency: 'GBP' as const }, paidOn },
});
const jobs: Job[] = [
  {
    ...emptyJob('TKL-2026-012', `${TODAY}T09:00:00.000Z`),
    payments: [deposit(3_898_80, '2026-03-12')],
  },
  {
    ...emptyJob(FINISHED_NUMBER, `${TODAY}T09:00:00.000Z`),
    payments: [deposit(4_332_00, '2026-01-15')],
    actuals: [
      spent('item-1-1', 3_500, 'day'),
      spent('item-1-2', 9_000, 'hour'),
      spent('item-2-1', 5_000, 'day'),
      spent('item-2-2', 12_000, 'hour'),
    ],
    unplanned: [
      {
        ...{ id: 'extra', label: 'Extra meeting', cost: null },
        time: { quantityMilli: 3_000, unit: 'hour' },
      },
    ],
    completedOn: '2026-03-06',
  },
];

/** What the client had before the approved revision: more days and no discount. */
function firstRevision(quote: Quote): Quote {
  const [first, ...others] = quote.sections;
  if (!first) throw new Error('The demo quote is empty');
  return {
    ...quote,
    id: REVISED_IDS[0],
    revision: 1,
    status: 'rejected',
    issueDate: '2026-03-02',
    validUntil: '2026-04-01',
    title: 'Patient portal concept',
    sections: [
      {
        ...first,
        items: first.items.map((item, index) =>
          index === 0 ? { ...item, quantityMilli: item.quantityMilli * 2 } : item,
        ),
      },
      ...others,
    ],
    discount: null,
  };
}

const clients = [...new Map(quotes.map((quote) => [quote.client.company, quote])).values()].map(
  (quote) => ({
    id: `client-${quote.id}`,
    party: quote.client,
    ...NO_LINKS,
    updatedAt: quote.updatedAt,
  }),
);

const catalog = quotes
  .filter(({ id }) => id === ENGLISH_ID)
  .flatMap(({ sections, currency, updatedAt }) =>
    sections
      .flatMap(({ items }) => items)
      .map((item) => ({ id: `catalog-${item.id}`, ...toCatalogValues(item, currency), updatedAt })),
  );

export const demoBackup = (uiLanguage: Language) =>
  JSON.stringify(
    createWorkspaceBackup(
      {
        ...EMPTY_WORKSPACE,
        quotes: [...quotes, ...quotes.filter(({ id }) => id === REVISED_IDS[1]).map(firstRevision)],
        clients,
        catalog,
        jobs,
        settings: {
          ...DEFAULT_SETTINGS,
          uiLanguage,
          hourlyRate: {
            ...defaultRateInputs({ currency: 'EUR' }),
            ...{ monthlyNet: 3_200_00, monthlyCosts: 650_00 },
          },
        },
        counters: { 'TKL-2026': 15 },
      },
      `${TODAY}T09:00:00.000Z`,
    ),
  );
