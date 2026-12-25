import { describe, expect, it } from 'vitest';
import { pdfTitle } from './pdf-title';

describe('pdfTitle', () => {
  it('combines number and title, with the revision if there is one', () => {
    const quote = { number: 'TKL-2026-001', revision: 1, title: 'Web Projesi' };
    expect(pdfTitle(quote)).toBe('TKL-2026-001 - Web Projesi');
    expect(pdfTitle({ ...quote, revision: 2 })).toBe('TKL-2026-001-R2 - Web Projesi');
  });

  it('is only the number while the title is blank', () => {
    expect(pdfTitle({ number: 'TKL-2026-001', revision: 1, title: '  ' })).toBe('TKL-2026-001');
  });

  it('is short enough for a Windows path and never ends in half an emoji', () => {
    const long = pdfTitle({ number: 'TKL-2026-001', revision: 1, title: 'a'.repeat(300) });
    expect(long).toBe(`TKL-2026-001 - ${'a'.repeat(105)}`);
    const emoji = pdfTitle({ number: 'TKL-2026-001', revision: 1, title: '😀'.repeat(100) });
    expect(emoji).toBe(`TKL-2026-001 - ${'😀'.repeat(52)}`);
  });

  it('leaves out characters that are not allowed in file names', () => {
    expect(pdfTitle({ number: 'Q-1', revision: 1, title: 'Web/Mobil: "Faz 1"\n?' })).toBe(
      'Q-1 - Web Mobil Faz 1',
    );
  });
});
