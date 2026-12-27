import { useState } from 'react';
import { EMPTY_ACCOUNT, isUsableAccount, isValidIban } from '../../domain/bank';
import type { SenderProfile } from '../../domain/profile';
import { currencySchema, type Currency } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { SelectField, TextField } from '../../ui/fields';

interface BankFieldsProps {
  value: SenderProfile['bankAccounts'];
  /** Shown first. */
  initialCurrency: Currency;
  onChange: (value: SenderProfile['bankAccounts']) => void;
}

/** One account per currency, of which one is shown at a time. */
export function BankFields({ value, initialCurrency, onChange }: BankFieldsProps) {
  const { t } = useI18n();
  const [currency, setCurrency] = useState(initialCurrency);
  const account = value[currency] ?? EMPTY_ACCOUNT;
  const isDoubtful = isUsableAccount(account) && !isValidIban(account.iban);
  const text = (field: keyof typeof account, isInvalid = false) => (
    <TextField
      label={t(`bank.${field}`)}
      value={account[field]}
      isInvalid={isInvalid}
      hint={isInvalid && t('bank.iban.doubtful')}
      onChange={(next) => {
        onChange({ ...value, [currency]: { ...account, [field]: next } });
      }}
    />
  );
  return (
    <div className="grid items-start gap-3 sm:grid-cols-2">
      <SelectField
        className="sm:col-span-2 sm:max-w-1/2 sm:pr-1.5"
        label={t('bank.currency')}
        value={currency}
        options={currencySchema.options.map((option) => [
          option,
          isUsableAccount(value[option]) ? t('bank.currency.known', { currency: option }) : option,
        ])}
        onChange={setCurrency}
      />
      {text('holder')}
      {text('bankName')}
      {text('iban', isDoubtful)}
      {text('swift')}
    </div>
  );
}
