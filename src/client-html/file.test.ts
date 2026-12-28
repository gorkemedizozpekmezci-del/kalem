import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { toClientQuote } from '../domain/client-quote';
import type { Quote } from '../domain/quote';
import { packagedQuoteArbitrary, quoteArbitrary } from '../domain/testing/arbitraries';
import {
  buildAccount,
  buildItem,
  buildMilestone,
  buildQuote,
  buildSection,
} from '../domain/testing/builders';
import { createClientFile } from './file';
import { html, safeJson } from './html';

const write = (quote: Quote) => createClientFile(toClientQuote(quote));
const mapItems = (
  quote: Quote,
  change: (
    item: Quote['sections'][number]['items'][number],
  ) => Quote['sections'][number]['items'][number],
): Quote => ({
  ...quote,
  sections: quote.sections.map((section) => ({ ...section, items: section.items.map(change) })),
});

describe('the file for clients', () => {
  it('is the same file whether or not costs were entered', async () => {
    await fc.assert(
      fc.property(fc.oneof(quoteArbitrary, packagedQuoteArbitrary), async (quote) => {
        const expected = await write(mapItems(quote, (item) => ({ ...item, unitCost: null })));
        expect(await write(quote)).toBe(expected);
      }),
      { numRuns: 60 },
    );
  });

  it('contains no cost and none of the words the app uses for it', async () => {
    const secret = 98_765_43;
    const inclusions = ['included', 'optional', 'optional-selected'] as const;
    const file = await write({
      ...buildQuote({
        sections: [
          buildSection(inclusions.map((inclusion) => buildItem({ inclusion, unitCost: secret }))),
        ],
      }),
      internalMemo: 'secret memo',
    } as Quote);
    expect(file).not.toMatch(/9876543|98[.,]765|secret memo/);
    expect(file).not.toMatch(/unitCost|margin(?!-|:|\s*:|\{)|profit|revenue|maliyet|marj/i);
  });

  it('allows only its own script and style, and loads nothing', async () => {
    const file = await write(buildQuote({ sections: [buildSection([buildItem()])] }));
    const hash = async (content = '') => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));
      return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
    };
    const policy = /Content-Security-Policy" content="([^"]*)"/.exec(file)?.[1];
    const style = /<style>([\s\S]*?)<\/style>/.exec(file)?.[1];
    const script = /<script>([\s\S]*?)<\/script>/.exec(file)?.[1];
    expect(script?.length).toBeGreaterThan(500);
    expect(policy?.replaceAll('&#39;', "'")).toBe(
      `default-src 'none'; script-src ${await hash(script)}; style-src ${await hash(style)}; img-src data:; base-uri 'none'; form-action 'none'`,
    );
    expect(file).not.toMatch(/https?:|\ssrc="(?!data:)|<link|@import|url\(|\sstyle="|\son\w+="/i);
    // No library may slip into the script unnoticed.
    expect(script?.length).toBeLessThan(12_000);
  });

  it('treats every text as text', async () => {
    const attack = `"'></textarea></script></style><script>alert(1)</script><img src=x onerror=alert(1)>{{7*7}}&amp;<!--`;
    const party = {
      name: attack,
      company: attack,
      email: attack,
      phone: attack,
      website: attack,
      address: attack,
      taxOffice: attack,
      taxNumber: attack,
    };
    const file = await write(
      buildQuote({
        number: attack.slice(0, 50),
        title: attack,
        sender: party,
        client: party,
        notes: attack,
        terms: attack,
        sections: [
          buildSection(
            [
              buildItem({ title: attack, description: attack }),
              buildItem({ title: attack, description: attack, inclusion: 'optional' }),
            ],
            { title: attack },
          ),
        ],
        schedule: {
          startDate: null,
          skipWeekends: true,
          milestones: [
            buildMilestone({
              id: 'm',
              title: attack,
              description: attack,
              deliverables: [attack],
            }),
          ],
        },
        paymentStages: [
          {
            id: 'p',
            label: attack,
            shareBps: 10_000,
            due: { kind: 'milestone', milestoneId: 'm' },
          },
        ],
      }),
    );
    expect(file).not.toContain('<script>alert');
    expect(file).not.toContain('<img');
    expect(file.match(/<script/g)).toHaveLength(2);
    expect(file.match(/<\/script/g)).toHaveLength(2);
    expect(file.match(/<\/textarea/g)).toHaveLength(1);
    expect(file.match(/<!--/g)).toBeNull();
  });

  it('marks drafts, and offers a choice only where there is one', async () => {
    const plain = buildQuote({ language: 'tr', sections: [buildSection([buildItem()])] });
    const draft = await write(plain);
    expect(draft).toContain('<strong>TASLAK</strong>');
    expect(draft).toMatch(/<title>TASLAK/);
    expect(draft).not.toMatch(/<textarea|type="checkbox"|class="bar"/);
    const sent = await write(
      mapItems({ ...plain, status: 'sent' }, (item) => ({ ...item, inclusion: 'optional' })),
    );
    expect(sent).not.toMatch(/<strong>TASLAK|<title>TASLAK|class="draft"/);
    expect(sent).toMatch(/type="checkbox"/);
  });

  it('can be answered with a code once it is sent, with or without optional lines', async () => {
    const draft = buildQuote({ sections: [buildSection([buildItem({ inclusion: 'optional' })])] });
    expect(await write(draft)).toContain('"fingerprint":null');
    expect(await write(draft)).not.toContain('type="radio"');
    const sent = await write({
      ...draft,
      status: 'sent',
      sections: [buildSection([buildItem()])],
    });
    expect(sent).toMatch(/"fingerprint":"[0-9a-f]{10}"/);
    expect(sent.match(/type="radio"/g)).toHaveLength(2);
    // The author has to see the decision of the client, never one that was made for them.
    expect(sent).not.toMatch(/type="radio"[^>]*checked/);
  });

  it('can be written for a quote without any content', async () => {
    const file = await write(buildQuote({ title: '' }));
    expect(file).toContain('<h1>Teklif</h1>');
    expect(file.replace(/<script[\s\S]*?<\/script>/g, '')).not.toMatch(
      /undefined|null|NaN|data-totals>/,
    );
  });
});

describe('html', () => {
  it('escapes values but not nested html, and leaves out what is missing', () => {
    expect(
      html`<b title="${'"x"'}">${[1, '<', html`<i>&</i>`, false, null, undefined]}</b>`.value,
    ).toBe('<b title="&quot;x&quot;">1&lt;<i>&</i></b>');
    expect(safeJson({ a: '</script>' }).value).toBe('{"a":"\\u003c/script>"}');
  });
});

it('the file shows the bank account, escaped, only if the quote has one', async () => {
  const quote = buildQuote({ language: 'en', sections: [buildSection([buildItem()])] });
  expect(await write(quote)).not.toContain('Bank details');
  const file = await write({ ...quote, bank: buildAccount({ holder: '<b>Ayşe</b>' }) });
  expect(file).toContain('Bank details');
  expect(file).toContain('TR33 0006 1005 1978 6457 8413 26');
  expect(file).toContain('&lt;b&gt;Ayşe&lt;/b&gt;');
});

describe('the file of a quote with packages', () => {
  const attack = `"' data-in="9"><img src=x onerror=alert(1)></label><!--`;
  const quote = buildQuote({
    language: 'en',
    status: 'sent',
    packages: {
      tiers: [
        { id: 's', name: 'Small', description: '' },
        { id: 'l', name: attack, description: attack },
      ],
      recommendedId: 'l',
      defaultId: 's',
    },
    sections: [
      buildSection([
        buildItem({ title: 'Design', unitCost: 98_765_43 }),
        buildItem({ title: 'Campaign', packageIds: ['l'] }),
        buildItem({ title: 'Support', packageIds: ['l'], inclusion: 'optional' }),
      ]),
    ],
  });

  it('is complete without the script: only the suggested package shows, the rest is hidden', async () => {
    const file = await write(quote);
    expect(file).toMatch(/<li>\s*<p class="row">\s*<span>Design/);
    expect(file.match(/type="radio"[^>]*data-tier="\d"[^>]*>/g)).toHaveLength(2);
    expect(file.match(/data-tier="\d"[^>]*checked/g)).toEqual([
      expect.stringContaining('data-tier="0"'),
    ]);
    expect(file).toMatch(/<li data-in="1" hidden>\s*<p class="row">\s*<span>Campaign/);
    expect(file).toMatch(/<li data-in="0">\s*<p class="row">\s*<span>Campaign/);
    expect(file).not.toMatch(/9876543|98[.,]765|<img|<!--/);
  });

  it('has no trace of packages in an ordinary quote', async () => {
    const file = await write({ ...quote, packages: null, sections: [buildSection([buildItem()])] });
    const body = file.replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
    expect(body).not.toMatch(/data-in|data-tier|Package/);
  });
});

it('the file is the same with and without a signature of the sender', async () => {
  const quote = buildQuote({ status: 'sent', sections: [buildSection([buildItem()])] });
  const signed = { ...quote, signatureDataUrl: 'data:image/png;base64,AAAA' };
  expect(toClientQuote(signed).signatureDataUrl).not.toBeNull();
  expect(await write(signed)).toBe(await write(quote));
});
