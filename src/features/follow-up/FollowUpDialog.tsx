import { useRef, useState } from 'react';
import { toLocalIsoDate } from '../../domain/dates';
import { formatQuoteNumber } from '../../domain/numbering';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { TextAreaField, TextField } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { CalendarDialog } from './CalendarDialog';
import { mailLink, TONES, writeMessage, type Message, type Tone } from './message';

/** A message to ask the client about a quote. Kalem writes it; the author sends it. */
export function FollowUpDialog({ quote, onClose }: { quote: Quote; onClose: () => void }) {
  const { t } = useI18n();
  const [tone, setTone] = useState<Tone>('gentle');
  // Kept per tone, so that a look at another one does not lose what was typed.
  const [edited, setEdited] = useState<Partial<Record<Tone, Message>>>({});
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const message = edited[tone] ?? writeMessage(quote, tone, toLocalIsoDate(new Date()));
  const link = mailLink(quote.client.email, message);

  const edit = (change: Partial<Message>) => {
    setEdited({ ...edited, [tone]: { ...message, ...change } });
    setCopied(null);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.body);
      setCopied('done');
    } catch {
      form.current?.querySelector('textarea')?.select();
      setCopied('failed');
    }
  };

  if (isCalendarOpen) return <CalendarDialog quote={quote} onClose={onClose} />;
  return (
    <Dialog
      key="message"
      title={t('followUp.title', { number: formatQuoteNumber(quote) })}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.close')}</Button>
          {link !== null && (
            <a
              href={link}
              className="inline-flex min-h-9 items-center justify-center rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-brand hover:border-field hover:bg-paper"
            >
              {t('followUp.mail')}
            </a>
          )}
          <Button icon="copy" variant="primary" onClick={() => void copy()}>
            {t('followUp.copy')}
          </Button>
        </>
      }
    >
      <p>{t('followUp.intro')}</p>
      <div
        role="group"
        aria-label={t('followUp.tone')}
        className="mt-3 inline-flex flex-wrap rounded-lg bg-stone-200 p-1"
      >
        {TONES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === tone}
            className="min-h-8 rounded-md px-3 text-sm font-medium text-stone-700 aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm"
            onClick={() => {
              setTone(option);
              setCopied(null);
            }}
          >
            {t(`followUp.tone.${option}`)}
          </button>
        ))}
      </div>
      <div ref={form} className="mt-3 space-y-3">
        <TextField
          label={t('followUp.subjectLabel')}
          value={message.subject}
          onChange={(subject) => {
            edit({ subject });
          }}
        />
        <TextAreaField
          label={t('followUp.message')}
          rows={9}
          value={message.body}
          onChange={(body) => {
            edit({ body });
          }}
        />
      </div>
      <p role="status" className="mt-2 min-h-5 font-medium text-stone-900">
        {copied && t(`followUp.copied.${copied}`)}
      </p>
      {link === null && <p>{t('followUp.tooLong')}</p>}
      {link !== null && quote.client.email.trim() === '' && <p>{t('followUp.noAddress')}</p>}
      <button
        type="button"
        className="mt-1 inline-flex min-h-8 items-center gap-1.5 font-medium text-brand underline underline-offset-2"
        onClick={() => {
          setIsCalendarOpen(true);
        }}
      >
        <Icon name="calendar" />
        {t('followUp.remind')}
      </button>
    </Dialog>
  );
}
