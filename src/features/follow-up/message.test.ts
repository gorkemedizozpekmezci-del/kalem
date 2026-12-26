import { describe, expect, it } from 'vitest';
import { EMPTY_PARTY } from '../../domain/profile';
import { buildItem, buildQuote, buildSection } from '../../domain/testing/builders';
import { mailLink, TONES, writeMessage } from './message';

const TODAY = '2026-01-20';
const quote = buildQuote({
  language: 'tr',
  title: 'Web sitesi\nyenileme',
  revision: 2,
  sender: { ...EMPTY_PARTY, name: 'Elif Aydın', company: 'Örnek Atölye' },
  client: { ...EMPTY_PARTY, name: 'Mert', email: 'mert@cinar.example' },
  sections: [buildSection([buildItem({ unitCost: 98_765_43 })])],
});

describe('the follow-up message', () => {
  it('comes in three tones and in the language of the quote', () => {
    const bodies = TONES.map((tone) => writeMessage(quote, tone, TODAY).body);
    expect(new Set(bodies).size).toBe(3);
    for (const body of bodies) {
      expect(body).toMatch(/^Merhaba Mert,\n\n/);
      expect(body).toContain('“Web sitesi yenileme” (TKL-2026-001-R2)');
      expect(body).toContain('Teklif 4 Şub 2026 tarihine kadar geçerli.');
      expect(body).toMatch(/\n\nElif Aydın\nÖrnek Atölye$/);
      expect(body).not.toMatch(/9876|maliyet|marj|kâr|[{}]/i);
    }
    for (const tone of TONES) {
      const { body } = writeMessage({ ...quote, language: 'en' }, tone, TODAY);
      expect(body).toMatch(/^Hello Mert,\n\n/);
      expect(body).not.toMatch(/cost|margin|profit|[{}]/i);
    }
  });

  it('reads well without a title, a name or a sender, and after the quote has expired', () => {
    const bare = { ...quote, title: ' ', client: EMPTY_PARTY, sender: EMPTY_PARTY };
    const { subject, body } = writeMessage(bare, 'clear', '2026-03-01');
    expect(subject).toBe('TKL-2026-001-R2 numaralı teklif');
    expect(body).toMatch(/^Merhaba,\n\n/);
    expect(body).toMatch(/4 Şub 2026 tarihinde doldu; [^\n]+$/);
    expect(body).not.toMatch(/“”|undefined|\n{3}/);
  });
});

describe('the email link', () => {
  const message = { subject: 'Teklif & soru?', body: 'Merhaba,\n\nğ + 1' };

  it('carries the text over unchanged', () => {
    const link = mailLink(' mert@cinar.example ', message) ?? '';
    expect(link).toMatch(/^mailto:mert@cinar\.example\?subject=/);
    const url = new URL(link);
    expect(url.searchParams.get('subject')).toBe(message.subject);
    expect(url.searchParams.get('body')).toBe('Merhaba,\r\n\r\nğ + 1');
  });

  it('gives an address no way to add recipients or text', () => {
    const link = mailLink('a@b.example?bcc=c@d.example&body=x,e@f.example', message) ?? '';
    const url = new URL(link);
    expect([...url.searchParams.keys()]).toEqual(['subject', 'body']);
    expect(link).not.toContain(',');
    const header = mailLink('', { ...message, subject: 'A\r\nBcc: c@d.example' }) ?? '';
    expect(header).toMatch(/^mailto:\?subject=A%20Bcc/);
  });

  it('is left out when a mail program would cut it off', () => {
    expect(mailLink('', { subject: '', body: 'ğ'.repeat(1_000) })).toBeNull();
    // Half of a character, as left behind by cutting a text, must not fail.
    expect(mailLink('', { subject: '\ud83d', body: '' })).toContain('%EF%BF%BD');
  });
});
