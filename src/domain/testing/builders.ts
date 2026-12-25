import type { LineItem, Milestone, Party, Quote, Section } from '../quote';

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
    schemaVersion: 1,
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
    brand: { accentColor: '#1f3a5f', logoDataUrl: null },
    sections: [],
    discount: null,
    withholding: { enabled: false, rateBps: 2_000 },
    paymentStages: [],
    schedule: { startDate: null, skipWeekends: false, milestones: [] },
    notes: '',
    terms: '',
    showSignatureBlock: true,
    createdAt: '2026-01-05T09:00:00.000Z',
    updatedAt: '2026-01-05T09:00:00.000Z',
    ...overrides,
  };
}
