/**
 * Invented quotes, and the work on two of them, to try Kalem with. Samples are ordinary records that differ only in their id, and
 * in quote numbers of a series of their own, so they need no field in the data model and never use
 * up a number of the author.
 *
 * A sample that the author has changed counts as the author's work: it is only removed on request.
 */
import { hasLinks, NO_LINKS } from './client-links';
import { addCalendarDays, toLocalIsoDate } from './dates';
import { emptyJob, type Job } from './job';
import {
  clientName,
  isSameContent,
  toCatalogValues,
  type CatalogItem,
  type SavedClient,
} from './library';
import { createQuote, groupFamilies, type QuoteFamily } from './lifecycle';
import { formatQuoteNumber } from './numbering';
import { computePaymentPlan } from './payment-plan';
import { computePricing } from './pricing';
import { DEFAULT_PROFILE, EMPTY_PARTY, type SenderProfile } from './profile';
import type { Currency, Design, Language, LineItem, Party, Quote } from './quote';
import { applyTemplate, type TemplateId } from './templates';
import type { Workspace, WorkspaceChanges } from './workspace';

const ID_PREFIX = 'sample-';
const NUMBER_PREFIX: Record<Language, string> = { tr: 'ORNEK', en: 'SAMPLE' };

export const isSample = ({ id }: { id: string }) => id.startsWith(ID_PREFIX);

/** Samples only show what something looks like. They never count among the work of the author. */
export function ownFamilies(families: QuoteFamily[]): QuoteFamily[] {
  const own = families.filter(({ current }) => !isSample(current));
  return own.length > 0 ? own : families;
}

export interface Samples {
  quotes: Quote[];
  clients: SavedClient[];
  catalog: CatalogItem[];
  jobs: Job[];
}

interface SampleQuote {
  sequence: number;
  template: TemplateId;
  design: Design;
  currency: Currency;
  /** Price and internal cost of an hour; days and fixed items are derived from it. */
  rate: [price: number, cost: number];
  client: Partial<Party>;
  title: string;
  /** Age of the quote, and for how long it is valid from today on. */
  days: { old: number; valid: number; /** Else a week after that. */ start?: number };
  isPackaged?: true;
  overrides?: Partial<Quote>;
}

const SENDER: Record<Language, Partial<Party>> = {
  tr: {
    company: 'Örnek Atölye',
    name: 'Elif Aydın',
    email: 'merhaba@ornekatolye.example',
    address: 'Moda Caddesi 18\nKadıköy, İstanbul',
  },
  en: {
    company: 'Sample Studio',
    name: 'Nora Whitfield',
    email: 'hello@samplestudio.example',
    address: '18 Harbour Street\nBristol',
  },
};

const FIVE_PERCENT = { kind: 'percent', rateBps: 500 } as const;

const QUOTES: Record<Language, SampleQuote[]> = {
  tr: [
    {
      ...{ sequence: 4, template: 'web', design: 'classic', currency: 'TRY', rate: [1_400, 850] },
      client: { company: 'Mavi Liman Kitabevi', name: 'Deniz Koç', email: 'deniz@liman.example' },
      title: 'Kitabevi için internet mağazası',
      days: { old: 0, valid: 30 },
      overrides: { discount: FIVE_PERCENT },
    },
    {
      ...{ sequence: 3, template: 'design', design: 'minimal', currency: 'TRY' },
      rate: [1_500, 800],
      isPackaged: true,
      client: { company: 'Çınar Kahve A.Ş.', name: 'Mert Doğan', email: 'mert@cinar.example' },
      title: 'Mobil sipariş uygulaması tasarımı',
      days: { old: 9, valid: 5 },
      overrides: { status: 'sent' },
    },
    {
      ...{ sequence: 2, template: 'consulting', design: 'corporate', currency: 'TRY' },
      rate: [2_000, 900],
      client: { company: 'Yeşilova Klinik', name: 'Selin Ak', email: 'selin@yesilova.example' },
      title: 'Hasta portalı yol haritası',
      days: { old: 40, valid: -20, start: -38 },
      overrides: { status: 'approved', revision: 2, discount: FIVE_PERCENT },
    },
    {
      ...{ sequence: 1, template: 'web', design: 'classic', currency: 'EUR', rate: [55, 32] },
      client: { company: 'Orion Spor', name: 'Can Er', email: 'can@orion.example' },
      title: 'Üyelik sitesi yenileme',
      days: { old: 40, valid: -10 },
      overrides: { status: 'rejected' },
    },
    {
      ...{ sequence: 5, template: 'web', design: 'classic', currency: 'TRY', rate: [1_300, 780] },
      client: { company: 'Kuzey Mimarlık', name: 'Ece Tan', email: 'ece@kuzeymimarlik.example' },
      title: 'Proje tanıtım sitesi',
      days: { old: 6, valid: 14 },
      overrides: { status: 'approved' },
    },
  ],
  en: [
    {
      ...{ sequence: 4, template: 'web', design: 'classic', currency: 'GBP', rate: [75, 45] },
      client: { company: 'Harbour Books', name: 'Amy Reed', email: 'amy@harbour.example' },
      title: 'Online shop for a bookstore',
      days: { old: 0, valid: 30 },
      overrides: { discount: FIVE_PERCENT },
    },
    {
      ...{ sequence: 3, template: 'design', design: 'minimal', currency: 'GBP', rate: [80, 42] },
      isPackaged: true,
      client: { company: 'Plane Tree Coffee', name: 'Tom Hale', email: 'tom@planetree.example' },
      title: 'Mobile ordering app design',
      days: { old: 9, valid: 5 },
      overrides: { status: 'sent' },
    },
    {
      ...{ sequence: 2, template: 'consulting', design: 'corporate', currency: 'GBP' },
      rate: [110, 50],
      client: { company: 'Bluefern Clinics', name: 'Ivy Shaw', email: 'ivy@bluefern.example' },
      title: 'Patient portal roadmap',
      days: { old: 40, valid: -20, start: -38 },
      overrides: { status: 'approved', revision: 2, discount: FIVE_PERCENT },
    },
    {
      ...{ sequence: 1, template: 'web', design: 'classic', currency: 'EUR', rate: [85, 50] },
      client: { company: 'Orion Fitness', name: 'Max Lund', email: 'max@orion.example' },
      title: 'Member site redesign',
      days: { old: 40, valid: -10 },
      overrides: { status: 'rejected' },
    },
    {
      ...{ sequence: 5, template: 'web', design: 'classic', currency: 'GBP', rate: [72, 44] },
      client: { company: 'Northgate Architects', name: 'Eve Moss', email: 'eve@northgate.example' },
      title: 'Project showcase site',
      days: { old: 6, valid: 14 },
      overrides: { status: 'approved' },
    },
  ],
};

/** Which lines are not in every package, by their position in the template. */
const TIERS: Record<Language, string[]> = {
  tr: ['Temel', 'Standart', 'Kapsamlı'],
  en: ['Basic', 'Standard', 'Complete'],
};
const [BASIC, STANDARD, COMPLETE] = ['package-1', 'package-2', 'package-3'] as const;
const ONLY_IN: Record<string, string[]> = {
  'item-1-1': [STANDARD, COMPLETE],
  'item-1-2': [STANDARD, COMPLETE],
  'item-2-4': [STANDARD, COMPLETE],
  'item-2-5': [COMPLETE],
};

function withPackages(quote: Quote): Quote {
  const [basic = '', standard = '', complete = ''] = TIERS[quote.language];
  const tier = (id: string, name: string) => ({ id, name, description: '' });
  return {
    ...quote,
    packages: {
      tiers: [tier(BASIC, basic), tier(STANDARD, standard), tier(COMPLETE, complete)],
      ...{ recommendedId: STANDARD, defaultId: STANDARD },
    },
    sections: quote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => {
        const packageIds = ONLY_IN[item.id];
        // In a package of its own, the test is no option any more.
        return packageIds ? { ...item, packageIds, inclusion: 'included' as const } : item;
      }),
    })),
  };
}

const HOURS = { hour: 1, day: 8, fixed: 6 } as const;

const priced = (item: LineItem, [price, cost]: SampleQuote['rate']): LineItem => ({
  ...item,
  unitPrice: price * HOURS[item.unit] * 100,
  unitCost: cost * HOURS[item.unit] * 100,
});

const quoteId = (sequence: number, revision: number) =>
  `${ID_PREFIX}quote-${sequence}-r${revision}`;

function buildSample(sample: SampleQuote, language: Language, now: Date): Quote {
  const { sequence, rate, days, overrides } = sample;
  const today = toLocalIsoDate(now);
  const time = new Date(now.getTime() - days.old * 86_400_000).toISOString();
  const profile: SenderProfile = {
    ...DEFAULT_PROFILE,
    sender: { ...EMPTY_PARTY, ...SENDER[language] },
    brand: { ...DEFAULT_PROFILE.brand, accentColor: '#0f766e', design: sample.design },
    currency: sample.currency,
  };
  const number = `${NUMBER_PREFIX[language]}-${now.getFullYear()}-${String(sequence).padStart(3, '0')}`;
  const id = quoteId(sequence, overrides?.revision ?? 1);
  const blank = createQuote(number, language, profile, { id, now: time, today });
  const quote = applyTemplate(blank, sample.template, DEFAULT_PROFILE.taxRateBps);
  const status = overrides?.status ?? 'draft';
  const filled = {
    ...quote,
    title: sample.title,
    client: { ...EMPTY_PARTY, ...sample.client },
    issueDate: addCalendarDays(today, -days.old),
    validUntil: addCalendarDays(today, days.valid),
    sections: quote.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => priced(item, rate)),
    })),
    schedule: {
      ...quote.schedule,
      startDate: addCalendarDays(today, days.start ?? days.valid + 7),
    },
    sentAt: status === 'draft' ? null : time,
    decidedAt: status === 'approved' || status === 'rejected' ? time : null,
    ...overrides,
  };
  return sample.isPackaged ? withPackages(filled) : filled;
}

/** What the client had turned down: more days and no discount. */
function firstRevision(second: Quote, sequence: number): Quote {
  const time = new Date(Date.parse(second.createdAt) - 9 * 86_400_000).toISOString();
  return {
    ...second,
    ...{ id: quoteId(sequence, 1), revision: 1, status: 'rejected', discount: null },
    issueDate: addCalendarDays(second.issueDate, -9),
    validUntil: addCalendarDays(second.validUntil, -9),
    sections: second.sections.map((section, sectionIndex) => ({
      ...section,
      items: section.items.map((item, index) =>
        sectionIndex + index === 0 ? { ...item, quantityMilli: item.quantityMilli * 2 } : item,
      ),
    })),
    ...{ sentAt: time, decidedAt: time, createdAt: time, updatedAt: time },
  };
}

const UNPLANNED: Record<Language, { meeting: string; travel: string; amount: number }> = {
  tr: { meeting: 'Ek toplantı', travel: 'Yol gideri', amount: 1_800_00 },
  en: { meeting: 'Extra meeting', travel: 'Train tickets', amount: 85_00 },
};

/**
 * What happened after approval: one project is about to begin, the other is done, took longer than
 * planned and waits for its last payment. As old as its quote, see `isUntouchedFamily`.
 */
function buildJobs(quotes: readonly Quote[], language: Language, today: string): Job[] {
  return quotes
    .filter(({ status }) => status === 'approved')
    .map((quote): Job => {
      const { number, currency, updatedAt, schedule, paymentStages } = quote;
      const [deposit] = computePaymentPlan(paymentStages, computePricing(quote).payable).stages;
      const isStarted = schedule.startDate !== null && schedule.startDate < today;
      const job: Job = {
        ...emptyJob(number, updatedAt),
        payments: deposit
          ? [
              {
                id: `${ID_PREFIX}payment-1`,
                stageId: deposit.stageId,
                received: { amount: deposit.amount, currency },
                paidOn: addCalendarDays(quote.issueDate, 1),
              },
            ]
          : [],
      };
      if (!isStarted) return job;
      const { meeting, travel, amount } = UNPLANNED[language];
      const spent = (itemId: string, quantityMilli: number, unit: 'hour' | 'day') => ({
        ...{ itemId, time: { quantityMilli, unit }, extraCost: null },
      });
      return {
        ...job,
        actuals: [
          spent('item-1-1', 3_500, 'day'),
          spent('item-1-2', 9_000, 'hour'),
          spent('item-2-1', 5_000, 'day'),
          spent('item-2-2', 12_000, 'hour'),
        ],
        unplanned: [
          {
            ...{ id: `${ID_PREFIX}extra-1`, label: meeting, cost: null },
            time: { quantityMilli: 3_000, unit: 'hour' },
          },
          {
            ...{ id: `${ID_PREFIX}extra-2`, label: travel, time: null },
            cost: { amount, currency },
          },
        ],
        completedOn: addCalendarDays(today, -3),
      };
    });
}

export function createSamples(language: Language, now: Date): Samples {
  const updatedAt = now.toISOString();
  const quotes = QUOTES[language].flatMap((sample) => {
    const quote = buildSample(sample, language, now);
    return quote.revision === 1 ? [quote] : [quote, firstRevision(quote, sample.sequence)];
  });
  return {
    quotes,
    jobs: buildJobs(quotes, language, toLocalIsoDate(now)),
    clients: QUOTES[language].map(({ sequence, client }) => ({
      id: `${ID_PREFIX}client-${sequence}`,
      party: { ...EMPTY_PARTY, ...client },
      ...NO_LINKS,
      updatedAt,
    })),
    catalog: (quotes[0]?.sections ?? []).flatMap(({ items }) =>
      items
        .filter((item) => item.inclusion === 'included')
        .map((item) => ({
          id: `${ID_PREFIX}${item.id}`,
          ...toCatalogValues(item, quotes[0]?.currency ?? DEFAULT_PROFILE.currency),
          updatedAt,
        })),
    ),
  };
}

/** Every change of a quote moves `updatedAt` on, and samples start with both times alike. */
const isUntouchedQuote = (quote: Quote) => isSample(quote) && quote.createdAt === quote.updatedAt;

const ORIGINALS = (['tr', 'en'] as const).map((language) => createSamples(language, new Date(0)));

/** Library entries have no time of creation, so they are compared with what was added. */
function isUntouchedEntry(entry: SavedClient | CatalogItem): boolean {
  return ORIGINALS.some(({ clients, catalog }) => {
    if ('party' in entry) {
      const original = clients.find(({ id }) => id === entry.id);
      return (
        original !== undefined && !hasLinks(entry) && isSameContent(original.party, entry.party)
      );
    }
    const original = catalog.find(({ id }) => id === entry.id);
    return (
      original !== undefined && isSameContent({ ...original, updatedAt: entry.updatedAt }, entry)
    );
  });
}

/** A sample that now holds work of the author. */
export interface ChangedSample {
  kind: 'quotes' | 'clients' | 'catalog';
  /** Of the record or, for a quote, of its current revision. */
  id: string;
  /** With the revisions the author has made of it. */
  ids: string[];
  /** Only quotes have one. */
  number: string | null;
  /** Empty if the author has emptied it. */
  name: string;
}

export interface SampleReport {
  /** Samples as they were added. Quotes count once, whatever their revisions. */
  untouched: { quotes: string[][]; clients: string[]; catalog: string[] };
  changed: ChangedSample[];
}

export function reportSamples(workspace: Workspace): SampleReport {
  const families = groupFamilies(workspace.quotes)
    .map(({ current, previous }) => ({ current, all: [current, ...previous] }))
    .filter(({ all }) => all.some(isSample));
  const jobs = new Map(workspace.jobs.map((job) => [job.id, job]));
  /** The job of a sample is as old as one of its quotes until somebody notes something. */
  const isUntouchedFamily = (all: Quote[]) => {
    const job = jobs.get(all[0]?.number ?? '');
    return (
      all.every(isUntouchedQuote) &&
      (!job || all.some(({ updatedAt }) => updatedAt === job.updatedAt))
    );
  };
  const clients = workspace.clients.filter(isSample);
  const catalog = workspace.catalog.filter(isSample);
  const idsOf = (records: { id: string }[]) => records.map(({ id }) => id);
  return {
    untouched: {
      quotes: families.filter(({ all }) => isUntouchedFamily(all)).map(({ all }) => idsOf(all)),
      clients: idsOf(clients.filter(isUntouchedEntry)),
      catalog: idsOf(catalog.filter(isUntouchedEntry)),
    },
    changed: [
      ...families
        .filter(({ all }) => !isUntouchedFamily(all))
        .map(({ current, all }) => ({
          kind: 'quotes' as const,
          id: current.id,
          ids: idsOf(all),
          number: formatQuoteNumber(current),
          name: current.title,
        })),
      ...clients
        .filter((client) => !isUntouchedEntry(client))
        .map(({ id, party }) => ({
          kind: 'clients' as const,
          ...{ id, ids: [id], number: null, name: clientName(party) },
        })),
      ...catalog
        .filter((item) => !isUntouchedEntry(item))
        .map(({ id, title }) => ({
          kind: 'catalog' as const,
          ...{ id, ids: [id], number: null, name: title },
        })),
    ],
  };
}

export const countUntouched = ({ untouched }: SampleReport) =>
  untouched.quotes.length + untouched.clients.length + untouched.catalog.length;

/** Whether there is nothing of the author yet: no records at all, or only untouched samples. */
export function hasNoOwnData(workspace: Workspace): boolean {
  const { quotes, clients, catalog, templates } = workspace;
  return (
    templates.length === 0 &&
    [...quotes, ...clients, ...catalog].every(isSample) &&
    reportSamples(workspace).changed.length === 0
  );
}

/**
 * Adds the samples that are not there; one that the author has kept is not overwritten, and neither
 * gets a payment that the author did not note.
 */
export function addSamples(workspace: Workspace, language: Language, now: Date): WorkspaceChanges {
  const samples = createSamples(language, now);
  const missing = <T extends { id: string }>(all: T[], existing: readonly { id: string }[]) => {
    const ids = new Set(existing.map(({ id }) => id));
    return { put: all.filter(({ id }) => !ids.has(id)) };
  };
  const numbers = new Set([
    ...workspace.quotes.map(({ number }) => number),
    ...workspace.jobs.map(({ id }) => id),
  ]);
  return {
    ...missing(samples.quotes, workspace.quotes),
    clients: missing(samples.clients, workspace.clients),
    catalog: missing(samples.catalog, workspace.catalog),
    jobs: { put: samples.jobs.filter(({ id }) => !numbers.has(id)) },
  };
}

/** Removes untouched samples and, of the changed ones, only those whose id is in `alsoIds`. */
export function removeSamples(
  workspace: Workspace,
  alsoIds: ReadonlySet<string>,
): WorkspaceChanges {
  const { untouched, changed } = reportSamples(workspace);
  const also = (kind: ChangedSample['kind']) =>
    changed
      .filter((sample) => sample.kind === kind && alsoIds.has(sample.id))
      .flatMap(({ ids }) => ids);
  return {
    deleteIds: [...untouched.quotes.flat(), ...also('quotes')],
    clients: { deleteIds: [...untouched.clients, ...also('clients')] },
    catalog: { deleteIds: [...untouched.catalog, ...also('catalog')] },
  };
}
