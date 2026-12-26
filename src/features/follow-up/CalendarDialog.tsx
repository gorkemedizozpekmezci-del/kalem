import { useState } from 'react';
import { pdfTitle } from '../../document/pdf-title';
import { createCalendar, eventUid, paymentDates, type CalendarEvent } from '../../domain/calendar';
import { toLocalIsoDate } from '../../domain/dates';
import { isExpired } from '../../domain/lifecycle';
import { suggestFollowUpDate } from '../../domain/follow-up';
import { formatQuoteNumber } from '../../domain/numbering';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { downloadFile } from '../../ui/download';
import { CheckboxField, DateField } from '../../ui/fields';
import { showNotice } from '../../ui/notice';

/** Takes the dates of a quote along into the calendar of the author, which can remind them. */
export function CalendarDialog({ quote, onClose }: { quote: Quote; onClose: () => void }) {
  const { t, formatDate, formatMoney } = useI18n();
  const today = toLocalIsoDate(new Date());
  const isOpen = quote.status === 'sent';
  const canRemind = isOpen && !isExpired(quote, today);
  const { dated, undated } = paymentDates(quote);
  const [followUpDate, setFollowUpDate] = useState(() => suggestFollowUpDate(quote, today));
  const [hasFollowUp, setHasFollowUp] = useState(isOpen);
  const [hasValidity, setHasValidity] = useState(canRemind);
  // Before the client agrees, nothing is due.
  const [hasPayments, setHasPayments] = useState(quote.status === 'approved' && dated.length > 0);
  const [hasAmounts, setHasAmounts] = useState(false);

  const number = formatQuoteNumber(quote);
  const client = quote.client.company || quote.client.name;
  const nameOf = ({ label, position }: { label: string; position: number }) =>
    label.trim() || t('doc.stage', { number: position });

  const describe = (...extra: string[]) =>
    [quote.title.trim(), client, number, ...extra].filter(Boolean).join('\n');
  const events: CalendarEvent[] = [
    ...(hasFollowUp
      ? [
          {
            uid: eventUid(quote.number, 'follow-up'),
            date: followUpDate,
            summary: t('calendar.event.followUp', { name: client || number }),
            description: describe(),
          },
        ]
      : []),
    ...(hasValidity
      ? [
          {
            uid: eventUid(quote.number, 'valid-until'),
            date: quote.validUntil,
            summary: t('calendar.event.validity', { number }),
            description: describe(),
          },
        ]
      : []),
    ...(hasPayments
      ? dated.map((payment) => ({
          uid: eventUid(quote.number, 'payment', payment.stageId),
          date: payment.date,
          summary: t('calendar.event.payment', { label: nameOf(payment), number }),
          description: describe(
            ...(hasAmounts ? [formatMoney(payment.amount, quote.currency)] : []),
          ),
        }))
      : []),
  ];

  const download = () => {
    const file = `${pdfTitle(quote)}.ics`;
    downloadFile(
      file,
      createCalendar(events, new Date().toISOString()),
      'text/calendar;charset=utf-8',
    );
    onClose();
    showNotice('success', t('calendar.done', { file }));
  };

  return (
    <Dialog
      key="calendar"
      title={t('calendar.title', { number })}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button icon="backup" variant="primary" disabled={events.length === 0} onClick={download}>
            {t('export.download')}
          </Button>
        </>
      }
    >
      <p>{t('calendar.intro')}</p>
      <div className="mt-3 space-y-2">
        {isOpen && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <CheckboxField
              label={t('calendar.followUp')}
              checked={hasFollowUp}
              onChange={setHasFollowUp}
            />
            {hasFollowUp && (
              <DateField
                className="w-40"
                label={t('calendar.followUp.date')}
                labelClassName="sr-only"
                value={followUpDate}
                onChange={(date) => {
                  if (date !== null) setFollowUpDate(date);
                }}
              />
            )}
          </div>
        )}
        {canRemind && (
          <CheckboxField
            label={t('calendar.validity', { date: formatDate(quote.validUntil) })}
            checked={hasValidity}
            onChange={setHasValidity}
          />
        )}
        {dated.length > 0 && (
          <CheckboxField
            label={t('calendar.payments')}
            hint={dated
              .map((payment) => `${nameOf(payment)} (${formatDate(payment.date)})`)
              .join(', ')}
            checked={hasPayments}
            onChange={setHasPayments}
          />
        )}
        {dated.length > 0 && hasPayments && (
          <CheckboxField
            label={t('calendar.amounts')}
            hint={t('calendar.amounts.hint')}
            checked={hasAmounts}
            onChange={setHasAmounts}
          />
        )}
      </div>
      {undated.length > 0 && (
        <div className="mt-4 rounded-md bg-amber-100 px-3 py-2.5 text-amber-950">
          <p className="font-medium">{t('calendar.undated')}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {undated.map((payment) => (
              <li key={payment.stageId} className="break-words">
                {nameOf(payment)}: {t(`calendar.undated.${payment.reason}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!isOpen && dated.length === 0 && <p className="mt-3">{t('calendar.empty')}</p>}
    </Dialog>
  );
}
