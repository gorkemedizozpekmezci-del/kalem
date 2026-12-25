import { useId, useState } from 'react';
import { numberPrefixSchema } from '../../domain/numbering';
import type { SenderProfile } from '../../domain/profile';
import { currencySchema, type Language } from '../../domain/quote';
import { LANGUAGE_NAMES } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { NumberField, SelectField, TextAreaField, TextField } from '../../ui/fields';
import { runAction } from '../../ui/notice';
import { BrandFields } from '../profile/BrandFields';
import { PartyFields } from '../profile/PartyFields';
import { useWorkspace, workspace } from '../workspace';

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const settings = useWorkspace((state) => state.settings);
  const [uiLanguage, setUiLanguage] = useState(settings.uiLanguage);
  const [numberPrefix, setNumberPrefix] = useState(settings.numberPrefix);
  const [profile, setProfile] = useState(settings.profile);
  const formId = useId();
  const isPrefixValid = numberPrefixSchema.safeParse(numberPrefix).success;

  const patchProfile = (patch: Partial<SenderProfile>) => {
    setProfile((current) => ({ ...current, ...patch }));
  };

  return (
    <Dialog
      title={t('settings.title')}
      size="wide"
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" disabled={!isPrefixValid}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="grid gap-7"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isPrefixValid) return;
          runAction(
            t,
            () => workspace.updateSettings({ uiLanguage, numberPrefix, profile }),
            onClose,
          );
        }}
      >
        <section>
          <h3 className="mb-3 font-semibold text-slate-900">{t('settings.numbering')}</h3>
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <SelectField<Language | 'auto'>
              label={t('settings.language')}
              value={uiLanguage ?? 'auto'}
              options={[
                ['auto', t('settings.language.auto')],
                ['tr', LANGUAGE_NAMES.tr],
                ['en', LANGUAGE_NAMES.en],
              ]}
              onChange={(language) => {
                setUiLanguage(language === 'auto' ? null : language);
              }}
            />
            <TextField
              label={t('settings.prefix')}
              value={numberPrefix}
              isInvalid={!isPrefixValid}
              hint={
                isPrefixValid
                  ? t('settings.prefix.hint', {
                      example: `${numberPrefix}-${new Date().getFullYear()}-001`,
                    })
                  : t('settings.prefix.invalid')
              }
              onChange={(value) => {
                setNumberPrefix(value.trim());
              }}
            />
          </div>
        </section>

        <section>
          <h3 className="font-semibold text-slate-900">{t('settings.profile')}</h3>
          <p className="mb-3">{t('settings.profile.hint')}</p>
          <PartyFields
            value={profile.sender}
            onChange={(field, value) => {
              setProfile((current) => ({
                ...current,
                sender: { ...current.sender, [field]: value },
              }));
            }}
          />
          <div className="mt-4">
            <BrandFields
              value={profile.brand}
              onChange={(patch) => {
                setProfile((current) => ({ ...current, brand: { ...current.brand, ...patch } }));
              }}
            />
          </div>
          <div className="mt-4 grid items-start gap-3 sm:grid-cols-2">
            <SelectField
              label={t('settings.profile.currency')}
              value={profile.currency}
              options={currencySchema.options.map((currency) => [currency, currency])}
              onChange={(currency) => {
                patchProfile({ currency });
              }}
            />
            <NumberField
              label={t('settings.profile.taxRate')}
              value={profile.taxRateBps}
              digits={2}
              max={10_000}
              onChange={(taxRateBps) => {
                patchProfile({ taxRateBps });
              }}
            />
            <TextAreaField
              className="sm:col-span-2"
              label={t('settings.profile.terms')}
              rows={4}
              value={profile.terms}
              onChange={(terms) => {
                patchProfile({ terms });
              }}
            />
          </div>
        </section>
      </form>
    </Dialog>
  );
}
