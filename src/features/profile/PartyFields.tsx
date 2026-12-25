import { LIMITS, type Party } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { TextAreaField, TextField } from '../../ui/fields';

interface PartyFieldsProps {
  value: Party;
  onChange: (field: keyof Party, value: string) => void;
}

export function PartyFields({ value, onChange }: PartyFieldsProps) {
  const { t } = useI18n();
  const text = (
    field: Exclude<keyof Party, 'address'>,
    type: 'text' | 'email' | 'tel' = 'text',
  ) => (
    <TextField
      label={t(`party.${field}`)}
      type={type}
      value={value[field]}
      onChange={(next) => {
        onChange(field, next);
      }}
    />
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {text('company')}
      {text('name')}
      {text('email', 'email')}
      {text('phone', 'tel')}
      <TextAreaField
        className="sm:col-span-2"
        label={t('party.address')}
        value={value.address}
        maxLength={LIMITS.addressText}
        onChange={(next) => {
          onChange('address', next);
        }}
      />
      {text('taxOffice')}
      {text('taxNumber')}
      {text('website')}
    </div>
  );
}
