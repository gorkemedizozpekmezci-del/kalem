/** Bank accounts, and whether a number in them can be right. Everything is worked out offline. */
import type { SenderProfile } from './profile';
import type { BankAccount, Currency, Quote } from './quote';

export const EMPTY_ACCOUNT: BankAccount = { holder: '', bankName: '', iban: '', swift: '' };

const compact = (iban: string) => iban.replace(/[\s-]/g, '').toUpperCase();

/** Whether it is meant to be an IBAN, as opposed to an account number of another kind. */
export const looksLikeIban = (number: string) => /^[A-Z]{2}\d{2}/.test(compact(number));

/** The one country whose length is worth knowing here. The check digits cover the others. */
const TURKISH_LENGTH = 26;

/** Checks the form and the check digits (ISO 13616, modulo 97), not whether the account exists. */
export function isValidIban(iban: string): boolean {
  const text = compact(iban);
  if (!/^[A-Z]{2}\d{2}[0-9A-Z]{11,30}$/.test(text)) return false;
  if (text.startsWith('TR') && text.length !== TURKISH_LENGTH) return false;
  let rest = 0;
  for (const character of text.slice(4) + text.slice(0, 4)) {
    const value = parseInt(character, 36);
    rest = (rest * (value > 9 ? 100 : 10) + value) % 97;
  }
  return rest === 1;
}

/** In groups of four, as it is printed on cards. Anything else stays as it was typed. */
export const formatIban = (iban: string) =>
  isValidIban(iban) ? (compact(iban).match(/.{1,4}/g) ?? []).join(' ') : iban.trim();

/** Without a number, nobody can pay to it. */
export const isUsableAccount = (account: BankAccount | null | undefined): account is BankAccount =>
  account !== null && account !== undefined && account.iban.trim() !== '';

/** The account for payments in this currency, if there is one. */
export function accountFor(
  { bankAccounts }: Pick<SenderProfile, 'bankAccounts'>,
  currency: Currency,
): BankAccount | null {
  const account = bankAccounts[currency];
  return isUsableAccount(account) ? account : null;
}

/** Leaves out accounts in which nothing was entered. */
export function withoutEmptyAccounts(
  accounts: SenderProfile['bankAccounts'],
): SenderProfile['bankAccounts'] {
  const filled = Object.entries(accounts).filter(([, account]) =>
    Object.values(account).some((value) => value.trim() !== ''),
  );
  return Object.fromEntries(filled);
}

/** How a number is written, with spaces or without, makes no difference. */
export function isSameAccount(a: BankAccount, b: BankAccount): boolean {
  const same = (x: string, y: string) => x.trim() === y.trim();
  return (
    compact(a.iban) === compact(b.iban) &&
    compact(a.swift) === compact(b.swift) &&
    same(a.holder, b.holder) &&
    same(a.bankName, b.bankName)
  );
}

/** An account is for one currency, so it cannot stay in a quote that changes to another. */
export const changeCurrency = (
  quote: Quote,
  currency: Currency,
  profile: Pick<SenderProfile, 'bankAccounts'>,
): Quote => ({ ...quote, currency, bank: quote.bank && accountFor(profile, currency) });
