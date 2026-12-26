/** Ready-made messages to ask a client about a quote, in the language of that quote. */
import { formatQuoteNumber } from '../../domain/numbering';
import type { Quote } from '../../domain/quote';
import { createI18n } from '../../i18n';

export const TONES = ['gentle', 'clear', 'last'] as const;
export type Tone = (typeof TONES)[number];

export interface Message {
  subject: string;
  body: string;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export function writeMessage(quote: Quote, tone: Tone, today: string): Message {
  const { t, formatDate } = createI18n(quote.language);
  const number = formatQuoteNumber(quote);
  const title = oneLine(quote.title);
  const name = oneLine(quote.client.name);
  const date = formatDate(quote.validUntil);
  const sender = [quote.sender.name, quote.sender.company].map(oneLine).filter(Boolean);
  return {
    subject: title
      ? t('followUp.subject', { number, title })
      : t('followUp.subject.plain', { number }),
    body: [
      name ? t('followUp.greeting', { name }) : t('followUp.greeting.plain'),
      t(`followUp.body.${tone}`, {
        quote: title ? t('followUp.quote', { number, title }) : number,
      }),
      t(quote.validUntil < today ? 'followUp.expired' : 'followUp.valid', { date }),
      ...(sender.length > 0 ? [sender.join('\n')] : []),
    ].join('\n\n'),
  };
}

/** Windows cuts off or refuses longer ones. */
const MAX_LINK_LENGTH = 2_000;

/**
 * Opens the mail program with everything filled in; `null` if it is too long for that. Encoded, so
 * that an address cannot add recipients or headers of its own.
 */
export function mailLink(address: string, { subject, body }: Message): string | null {
  const encode = (text: string) => encodeURIComponent(text.toWellFormed());
  const to = encode(address.trim()).replaceAll('%40', '@');
  const lines = body.replace(/\r\n?|\n/g, '\r\n');
  const link = `mailto:${to}?subject=${encode(oneLine(subject))}&body=${encode(lines)}`;
  return link.length > MAX_LINK_LENGTH ? null : link;
}
