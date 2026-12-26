/** An invented studio with invented clients, for the screenshots in the README. */
import { createWorkspaceBackup } from '../src/domain/backup';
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

const clients = quotes.map((quote) => ({
  id: `client-${quote.id}`,
  party: quote.client,
  updatedAt: quote.updatedAt,
}));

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
        settings: { ...DEFAULT_SETTINGS, uiLanguage },
        counters: { 'TKL-2026': 14 },
      },
      `${TODAY}T09:00:00.000Z`,
    ),
  );
