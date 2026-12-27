/** Wording shared by the A4 document and the file that clients open. */
import { formatIban, looksLikeIban } from '../domain/bank';
import type { ClientBankAccount, ClientPaymentDue, ClientQuote } from '../domain/client-quote';
import type { I18n } from '../i18n';

type ClientParty = ClientQuote['sender'];
type Milestone = ClientQuote['timeline']['milestones'][number];

const MAX_ADDRESS_LINES = 6;

export const isFilled = (text: string) => text.trim() !== '';

function addressLines(address: string): string[] {
  const lines = address
    .split('\n')
    .map((line) => line.trim())
    .filter(isFilled);
  return lines.length > MAX_ADDRESS_LINES ? [lines.join(', ')] : lines;
}

/** The filled-in details of a party, most important first. */
export function partyLines(party: ClientParty, { t }: I18n): string[] {
  const taxNumber = isFilled(party.taxNumber)
    ? t('doc.taxNumber', { number: party.taxNumber })
    : '';
  return [
    party.company,
    party.name,
    ...addressLines(party.address),
    [party.taxOffice, taxNumber].filter(isFilled).join(' · '),
    party.email,
    party.phone,
    party.website,
  ].filter(isFilled);
}

export function formatPeriod(
  milestone: Pick<Milestone, 'startDay' | 'endDay' | 'startDate' | 'endDate'>,
  { t, formatDate }: I18n,
): string {
  const { startDay, endDay, startDate, endDate } = milestone;
  if (startDate !== null && endDate !== null) {
    return startDate === endDate
      ? formatDate(startDate)
      : `${formatDate(startDate)} – ${formatDate(endDate)}`;
  }
  return startDay === endDay
    ? t('doc.day', { day: startDay })
    : t('doc.days', { start: startDay, end: endDay });
}

export function formatDue(due: ClientPaymentDue, { t, formatDate }: I18n): string {
  switch (due.kind) {
    case 'acceptance':
      return t('doc.due.acceptance');
    case 'date':
      return formatDate(due.date);
    case 'milestone':
      return t('doc.due.milestone', {
        title: isFilled(due.milestoneTitle) ? due.milestoneTitle : t('doc.untitledMilestone'),
      });
  }
}

/** What a payment is called: by its label or, without one, by its place in the plan. */
export function paymentName(
  { kind, position, label }: { kind: PaymentKind; position: number; label: string },
  { t }: I18n,
): string {
  if (isFilled(label)) return label;
  return kind === 'stage' ? t('doc.stage', { number: position }) : t(`doc.summary.${kind}`);
}
type PaymentKind = 'stage' | 'whole' | 'difference' | 'other';

/** What a package is called: by its name or, without one, by its place. */
export const packageName = (
  { position, name }: { position: number; name: string },
  { t }: I18n,
): string => (isFilled(name) ? name : t('doc.package', { number: position }));

/** The filled-in details of a bank account. */
export function bankRows(
  { holder, bankName, iban, swift }: ClientBankAccount,
  { t }: I18n,
): [label: string, value: string][] {
  const rows: [string, string][] = [
    [t('bank.holder'), holder],
    [t('bank.bankName'), bankName],
    [t(looksLikeIban(iban) ? 'bank.iban' : 'doc.bank.number'), formatIban(iban)],
    [t('bank.swift'), swift],
  ];
  return rows.filter(([, value]) => isFilled(value));
}
