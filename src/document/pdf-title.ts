import { formatQuoteNumber } from '../domain/numbering';

/** Leaves room for the folder within the 260 characters many Windows programs allow. */
const MAX_LENGTH = 120;

/** A file name such as `TKL-2026-001-R2 - Web sitesi`, without characters Windows rejects. */
export function pdfTitle(quote: { number: string; revision: number; title: string }): string {
  const name = quote.title
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const id = formatQuoteNumber(quote);
  const full = name === '' ? id : `${id} - ${name}`;
  if (full.length <= MAX_LENGTH) return full;
  const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(full);
  let end = 0;
  for (const { index, segment } of characters) {
    if (index + segment.length > MAX_LENGTH) break;
    end = index + segment.length;
  }
  return full.slice(0, end).trimEnd();
}
