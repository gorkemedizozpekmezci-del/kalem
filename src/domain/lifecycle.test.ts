import { describe, expect, it } from 'vitest';
import { toLocalIsoDate } from './dates';
import {
  allowedStatuses,
  changeStatus,
  createQuote,
  createRevision,
  duplicateQuote,
  groupFamilies,
  isExpired,
  updateDraft,
  type QuoteFamily,
  type Stamp,
} from './lifecycle';
import { DEFAULT_PROFILE } from './profile';
import { quoteSchema, type Quote, type QuoteStatus } from './quote';
import { buildItem, buildQuote, buildSection } from './testing/builders';

const stamp: Stamp = { id: 'new', now: '2026-06-01T10:00:00.000Z', today: '2026-06-01' };

function familyOf(...quotes: Quote[]): QuoteFamily {
  const [family] = groupFamilies(quotes);
  if (!family) throw new Error('No quotes given');
  return family;
}

describe('status', () => {
  it('records when a quote was sent and decided, and takes a mistaken decision back', () => {
    const at = (now: string) => ({ ...stamp, now });
    const monday = '2026-04-06T08:00:00.000Z';
    const tuesday = '2026-04-07T08:00:00.000Z';
    const friday = '2026-04-10T08:00:00.000Z';
    const draft = buildQuote({ sections: [buildSection([buildItem()])] });
    const sent = changeStatus(familyOf(draft), 'sent', at(monday));
    expect(sent).toMatchObject({ sentAt: monday, decidedAt: null });
    const rejected = changeStatus(familyOf(sent), 'rejected', at(tuesday));
    expect(rejected).toMatchObject({ sentAt: monday, decidedAt: tuesday });
    const approved = changeStatus(familyOf(rejected), 'approved', at(friday));
    expect(approved).toMatchObject({ sentAt: monday, decidedAt: friday });
    const reopened = changeStatus(familyOf(approved), 'sent', at(friday));
    expect(reopened).toMatchObject({ sentAt: monday, decidedAt: null });
    expect(createRevision(familyOf(approved), stamp)).toMatchObject({
      sentAt: null,
      decidedAt: null,
    });
  });

  it.each<[QuoteStatus, QuoteStatus[]]>([
    ['draft', ['sent']],
    ['sent', ['approved', 'rejected']],
    ['approved', ['sent', 'rejected']],
    ['rejected', ['sent', 'approved']],
  ])('allows %s to become %j', (from, to) => {
    expect(allowedStatuses(from)).toEqual(to);
  });

  it('never returns to draft', () => {
    const family = familyOf(buildQuote({ status: 'sent' }));
    expect(() => changeStatus(family, 'draft', stamp)).toThrow('Cannot change status');
  });

  it('changes nothing but the status and the modification time', () => {
    const quote = buildQuote({ sections: [buildSection([buildItem()])] });
    const sent = changeStatus(familyOf(quote), 'sent', stamp);
    expect(sent).toEqual({ ...quote, status: 'sent', sentAt: stamp.now, updatedAt: stamp.now });
  });

  it('refuses to send a quote that is not ready, but not to correct a sent one', () => {
    expect(() => changeStatus(familyOf(buildQuote()), 'sent', stamp)).toThrow('no-lines');
    const approved = familyOf(buildQuote({ status: 'approved' }));
    expect(changeStatus(approved, 'sent', stamp).status).toBe('sent');
  });
});

describe('updateDraft', () => {
  it('takes the content but keeps identity and status', () => {
    const quote = buildQuote();
    const edited = { ...quote, title: 'New', status: 'approved', revision: 9 } as const;
    expect(updateDraft(familyOf(quote), edited, stamp.now)).toEqual({
      ...quote,
      title: 'New',
      updatedAt: stamp.now,
    });
  });

  it('refuses locked quotes, superseded revisions and invalid content', () => {
    const sent = buildQuote({ status: 'sent' });
    const draft = buildQuote({ revision: 2 });
    expect(() => updateDraft(familyOf(sent), sent, stamp.now)).toThrow('no longer');
    expect(() => updateDraft(familyOf(sent, draft), sent, stamp.now)).toThrow('no longer');
    expect(() => updateDraft(familyOf(draft), { ...draft, issueDate: '' }, stamp.now)).toThrow(
      'Invalid value in issueDate',
    );
  });
});

describe('isExpired', () => {
  it('starts the day after the last valid day, for sent quotes only', () => {
    const sent = { status: 'sent', validUntil: '2026-06-01' } as const;
    expect(isExpired(sent, '2026-06-01')).toBe(false);
    expect(isExpired(sent, '2026-06-02')).toBe(true);
    expect(isExpired({ ...sent, status: 'approved' }, '2026-06-02')).toBe(false);
    expect(isExpired({ ...sent, status: 'draft' }, '2026-06-02')).toBe(false);
  });
});

describe('groupFamilies', () => {
  it('puts the latest revision first and keeps the rest as history', () => {
    const revisions = [2, 1, 3].map((revision) => buildQuote({ revision }));
    const family = familyOf(...revisions);
    expect(family.current.revision).toBe(3);
    expect(family.previous.map((quote) => quote.revision)).toEqual([2, 1]);
  });

  it('lists recently changed quotes first', () => {
    const families = groupFamilies([
      buildQuote({ number: 'A', updatedAt: '2026-01-01T00:00:00.000Z' }),
      buildQuote({ number: 'B', updatedAt: '2026-03-01T00:00:00.000Z' }),
      buildQuote({ number: 'C', updatedAt: '2026-01-01T00:00:00.000Z' }),
    ]);
    expect(families.map((family) => family.number)).toEqual(['B', 'C', 'A']);
  });
});

describe('createRevision', () => {
  it('drafts the next revision under the same number and leaves the original alone', () => {
    const original = buildQuote({
      status: 'sent',
      sections: [buildSection([buildItem({ unitCost: 5_00 })])],
    });
    const before = structuredClone(original);

    const revision = createRevision(familyOf(original), stamp);

    expect(original).toEqual(before);
    expect(revision).toMatchObject({
      id: 'new',
      number: original.number,
      revision: 2,
      status: 'draft',
      sections: original.sections,
      // The builder's quote is valid for 30 days, and so is the revision.
      issueDate: '2026-06-01',
      validUntil: '2026-07-01',
    });
  });

  it('is refused for drafts', () => {
    expect(() => createRevision(familyOf(buildQuote()), stamp)).toThrow('draft');
  });
});

describe('duplicateQuote', () => {
  it('starts over as the first draft of a new number', () => {
    const source = buildQuote({ status: 'approved', revision: 4, title: 'Website' });
    expect(duplicateQuote(source, 'TKL-2026-009', stamp)).toMatchObject({
      id: 'new',
      number: 'TKL-2026-009',
      revision: 1,
      status: 'draft',
      title: 'Website',
    });
  });
});

it('a signature stays with the document it was added to', () => {
  const signatureDataUrl = 'data:image/png;base64,AAAA';
  const signed = buildQuote({ status: 'sent', signatureDataUrl });
  expect(createRevision(familyOf(signed), stamp).signatureDataUrl).toBeNull();
  expect(duplicateQuote(signed, 'TKL-2026-009', stamp).signatureDataUrl).toBeNull();
  expect(changeStatus(familyOf(signed), 'approved', stamp).signatureDataUrl).toBe(signatureDataUrl);
  // The one of the profile waits until the author adds it.
  const profile = { ...DEFAULT_PROFILE, signatureDataUrl };
  expect(createQuote('TKL-2026-001', 'tr', profile, stamp).signatureDataUrl).toBeNull();
});

describe('createQuote', () => {
  it('creates a valid draft from the profile', () => {
    const profile = { ...DEFAULT_PROFILE, currency: 'EUR', terms: 'Net 30' } as const;
    const quote = createQuote('TKL-2026-001', 'en', profile, stamp);
    expect(quoteSchema.parse(quote)).toEqual(quote);
    expect(quote).toMatchObject({
      language: 'en',
      status: 'draft',
      validUntil: '2026-07-01',
      currency: 'EUR',
      terms: 'Net 30',
    });
  });
});

describe('toLocalIsoDate', () => {
  it('uses the local calendar day', () => {
    expect(toLocalIsoDate(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
    expect(toLocalIsoDate(new Date(2026, 10, 25, 23, 30))).toBe('2026-11-25');
  });
});

it('writes the fields of a new quote in the order of the schema', () => {
  // An import compares quotes as text.
  const quote = createQuote('TKL-2026-001', 'tr', DEFAULT_PROFILE, stamp);
  const sent = changeStatus(
    familyOf({ ...quote, sections: [buildSection([buildItem()])] }),
    'sent',
    stamp,
  );
  for (const written of [quote, sent]) {
    expect(JSON.stringify(quoteSchema.parse(written))).toBe(JSON.stringify(written));
  }
});
