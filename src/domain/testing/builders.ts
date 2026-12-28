import type { Job } from '../job';
import type { BankAccount } from '../quote';
import { SCHEMA_VERSION } from '../quote';
import type { LineItem, Milestone, Party, Quote, Section } from '../quote';
import type { CatalogItem, SavedClient, SavedTemplate } from '../library';

let nextId = 0;
const uniqueId = (prefix: string) => `${prefix}-${++nextId}`;

const emptyParty: Party = {
  name: '',
  company: '',
  email: '',
  phone: '',
  website: '',
  address: '',
  taxOffice: '',
  taxNumber: '',
};

/** One tax-free hour at 100.00, unless overridden. */
export function buildItem(overrides: Partial<LineItem> = {}): LineItem {
  return {
    id: uniqueId('item'),
    title: 'Item',
    description: '',
    unit: 'hour',
    quantityMilli: 1_000,
    unitPrice: 100_00,
    taxRateBps: 0,
    discount: null,
    inclusion: 'included',
    unitCost: null,
    packageIds: null,
    ...overrides,
  };
}

export function buildSection(items: LineItem[], overrides: Partial<Section> = {}): Section {
  return { id: uniqueId('section'), title: 'Section', items, ...overrides };
}

export function buildMilestone(overrides: Partial<Milestone> = {}): Milestone {
  return {
    id: uniqueId('milestone'),
    title: 'Milestone',
    description: '',
    startOffsetDays: 0,
    durationDays: 1,
    deliverables: [],
    ...overrides,
  };
}

export function buildQuote(overrides: Partial<Quote> = {}): Quote {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: uniqueId('quote'),
    number: 'TKL-2026-001',
    revision: 1,
    status: 'draft',
    title: 'Quote',
    language: 'tr',
    currency: 'TRY',
    issueDate: '2026-01-05',
    validUntil: '2026-02-04',
    sender: emptyParty,
    client: emptyParty,
    brand: { accentColor: '#1f3a5f', logoDataUrl: null, design: 'classic' },
    sections: [],
    packages: null,
    discount: null,
    withholding: { enabled: false, rateBps: 2_000 },
    paymentStages: [],
    schedule: { startDate: null, skipWeekends: false, milestones: [] },
    notes: '',
    terms: '',
    showSignatureBlock: true,
    bank: null,
    signatureDataUrl: null,
    sentAt: null,
    decidedAt: null,
    acceptedPackageId: null,
    createdAt: '2026-01-05T09:00:00.000Z',
    updatedAt: '2026-01-05T09:00:00.000Z',
    ...overrides,
  };
}

export function buildClient(
  party: Partial<Party> = {},
  overrides: Partial<SavedClient> = {},
): SavedClient {
  return {
    id: uniqueId('client'),
    party: { ...emptyParty, company: 'Client', ...party },
    linkedNumbers: [],
    excludedNumbers: [],
    updatedAt: '2026-01-05T09:00:00.000Z',
    ...overrides,
  };
}

export function buildCatalogItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: uniqueId('catalog'),
    title: 'Service',
    description: '',
    unit: 'hour',
    quantityMilli: 1_000,
    currency: 'TRY',
    unitPrice: 100_00,
    taxRateBps: 2_000,
    unitCost: 40_00,
    updatedAt: '2026-01-05T09:00:00.000Z',
    ...overrides,
  };
}

export function buildTemplate(overrides: Partial<SavedTemplate> = {}): SavedTemplate {
  return {
    id: uniqueId('template'),
    name: 'Template',
    title: 'Quote',
    language: 'tr',
    currency: 'TRY',
    design: 'classic',
    sections: [buildSection([buildItem()])],
    packages: null,
    discount: null,
    withholding: { enabled: false, rateBps: 2_000 },
    paymentStages: [],
    schedule: { skipWeekends: true, milestones: [] },
    notes: '',
    terms: '',
    showSignatureBlock: true,
    updatedAt: '2026-01-05T09:00:00.000Z',
    ...overrides,
  };
}

/** Nothing noted yet, for the number `buildQuote` gives. */
export function buildJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'TKL-2026-001',
    payments: [],
    actuals: [],
    unplanned: [],
    completedOn: null,
    updatedAt: '2026-01-05T09:00:00.000Z',
    ...overrides,
  };
}

/** With the IBAN that is in the Turkish standard as an example. */
export function buildAccount(overrides: Partial<BankAccount> = {}): BankAccount {
  return {
    holder: 'Stüdyo Kalem',
    bankName: 'Örnek Bank',
    iban: 'TR33 0006 1005 1978 6457 8413 26',
    swift: 'ORNKTRIS',
    ...overrides,
  };
}
