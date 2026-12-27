/**
 * The only shape that the payment summary for clients may render.
 *
 * Like `ClientQuote`, it copies every field by name. What a `ClientQuote` does not have, such as a
 * cost, cannot get in here.
 */
import type { Job } from './job';
import {
  toClientQuote,
  type ClientBankAccount,
  type ClientPaymentDue,
  type ClientQuote,
} from './client-quote';
import { computeBalance, type PaymentRow } from './payments';
import type { BankAccount, Currency, Quote } from './quote';

export interface PaymentSummary extends Pick<
  ClientQuote,
  'number' | 'revision' | 'title' | 'language' | 'currency' | 'sender' | 'client' | 'brand'
> {
  date: string;
  rows: {
    key: string;
    kind: PaymentRow['kind'];
    position: number;
    label: string;
    due: ClientPaymentDue | null;
    planned: number | null;
    paid: { amount: number; currency: Currency; date: string } | null;
  }[];
  payable: number;
  received: number;
  remaining: number;
  overpaid: number;
  hasForeignPayments: boolean;
  bank: ClientBankAccount | null;
}

/** `account` is that of the profile, so that nobody pays to one that is no longer in use. */
export function toPaymentSummary(
  quote: Quote,
  job: Job | null | undefined,
  account: BankAccount | null,
  today: string,
): PaymentSummary {
  const client = toClientQuote({ ...quote, bank: account });
  const balance = computeBalance(quote, job);
  const dues = new Map(client.paymentStages.map(({ id, due }) => [id, due]));
  return {
    number: client.number,
    revision: client.revision,
    title: client.title,
    language: client.language,
    currency: client.currency,
    sender: client.sender,
    client: client.client,
    brand: client.brand,
    date: today,
    rows: balance.rows
      // What is left beyond the plan is in the total, and has no name the client would know.
      .filter(({ planned, payment }) => planned !== null || payment !== null)
      .map(({ key, kind, position, label, stageId, planned, payment }) => ({
        ...{ key, kind, position, label, planned },
        due: (stageId !== null && dues.get(stageId)) || null,
        paid: payment && {
          amount: payment.received.amount,
          currency: payment.received.currency,
          date: payment.paidOn,
        },
      })),
    payable: balance.payable,
    received: balance.received,
    remaining: balance.remaining,
    overpaid: balance.overpaid,
    hasForeignPayments: balance.hasForeignPayments,
    bank: client.bank,
  };
}
