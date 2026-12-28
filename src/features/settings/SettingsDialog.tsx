import { useEffect, useId, useRef, useState } from 'react';
import { withoutEmptyAccounts } from '../../domain/bank';
import { numberPrefixSchema } from '../../domain/numbering';
import type { SenderProfile } from '../../domain/profile';
import { currencySchema, type Currency, type Language } from '../../domain/quote';
import { LANGUAGE_NAMES } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { NumberField, SelectField, TextAreaField, TextField } from '../../ui/fields';
import { runAction } from '../../ui/notice';
import { CoachFields } from '../coach/CoachFields';
import { BankFields } from '../profile/BankFields';
import { BrandFields } from '../profile/BrandFields';
import { PartyFields } from '../profile/PartyFields';
import { SignatureField } from '../profile/SignatureField';
import { useWorkspace, workspace } from '../workspace';

interface SettingsDialogProps {
  /** Goes straight to the bank account for this currency. */
  initialCurrency?: Currency;
  /** Goes straight to the signature. */
  startAt?: 'signature';
  onClose: () => void;
}

export function SettingsDialog({ initialCurrency, startAt, onClose }: SettingsDialogProps) {
  const bankRef = useRef<HTMLElement>(null);
  const signatureRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (initialCurrency === undefined && startAt === undefined) return;
    // The dialog moves the focus to its first field when it opens.
    const frame = requestAnimationFrame(() => {
      const part = startAt === 'signature' ? signatureRef.current : bankRef.current;
      part?.scrollIntoView();
      part?.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [initialCurrency, startAt]);
  const { t } = useI18n();
  const settings = useWorkspace((state) => state.settings);
  const [uiLanguage, setUiLanguage] = useState(settings.uiLanguage);
  const [numberPrefix, setNumberPrefix] = useState(settings.numberPrefix);
  const [workdayMilli, setWorkdayMilli] = useState(settings.workdayMilli);
  const [coach, setCoach] = useState(settings.coach);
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
            () =>
              workspace.updateSettings({
                uiLanguage,
                numberPrefix,
                workdayMilli,
                coach,
                profile: { ...profile, bankAccounts: withoutEmptyAccounts(profile.bankAccounts) },
              }),
            onClose,
          );
        }}
      >
        <section>
          <h3 className="mb-3 font-semibold text-stone-900">{t('settings.numbering')}</h3>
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
            <NumberField
              label={t('settings.workday')}
              hint={t('settings.workday.hint')}
              value={workdayMilli}
              digits={3}
              min={1_000}
              max={24_000}
              onChange={setWorkdayMilli}
            />
          </div>
        </section>

        <section>
          <h3 className="font-semibold text-stone-900">{t('settings.profile')}</h3>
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
          <div ref={signatureRef} className="mt-4">
            <SignatureField
              value={profile.signatureDataUrl}
              onChange={(signatureDataUrl) => {
                patchProfile({ signatureDataUrl });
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

        <section>
          <h3 className="font-semibold text-stone-900">{t('coach.title')}</h3>
          <p>{t('coach.settings.hint')}</p>
          <CoachFields value={coach} onChange={setCoach} />
        </section>

        <section ref={bankRef}>
          <h3 className="font-semibold text-stone-900">{t('settings.bank')}</h3>
          <p className="mb-3">{t('settings.bank.hint')}</p>
          <BankFields
            value={profile.bankAccounts}
            initialCurrency={initialCurrency ?? profile.currency}
            onChange={(bankAccounts) => {
              patchProfile({ bankAccounts });
            }}
          />
        </section>
      </form>
    </Dialog>
  );
}
