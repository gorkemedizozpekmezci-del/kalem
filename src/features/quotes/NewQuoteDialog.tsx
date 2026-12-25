import { useState } from 'react';
import { languageSchema, type Language } from '../../domain/quote';
import { TEMPLATE_IDS, type TemplateId } from '../../domain/templates';
import { LANGUAGE_NAMES } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { SelectField } from '../../ui/fields';

const FORM_ID = 'new-quote';
const CHOICES = ['blank', ...TEMPLATE_IDS] as const;

interface NewQuoteDialogProps {
  onClose: () => void;
  onCreate: (language: Language, template: TemplateId | null) => void;
}

export function NewQuoteDialog({ onClose, onCreate }: NewQuoteDialogProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const [choice, setChoice] = useState<(typeof CHOICES)[number]>('blank');
  const [language, setLanguage] = useState(i18n.language);

  return (
    <Dialog
      title={t('quotes.new')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" type="submit" form={FORM_ID}>
            {t('new.create')}
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        onSubmit={(event) => {
          event.preventDefault();
          onClose();
          onCreate(language, choice === 'blank' ? null : choice);
        }}
      >
        <fieldset>
          <legend className="mb-2 font-medium text-slate-900">{t('new.start')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CHOICES.map((id) => (
              <label
                key={id}
                className="flex cursor-pointer gap-3 rounded-lg border border-slate-300 p-3 hover:bg-slate-50 has-checked:border-brand has-checked:ring-1 has-checked:ring-brand"
              >
                <input
                  type="radio"
                  name="template"
                  value={id}
                  checked={choice === id}
                  aria-describedby={`template-${id}`}
                  onChange={() => {
                    setChoice(id);
                  }}
                  className="mt-0.5 size-4 shrink-0 accent-brand"
                />
                <span>
                  <span className="block font-medium text-slate-900">{t(`new.${id}`)}</span>
                  <span id={`template-${id}`} className="block text-xs text-slate-600">
                    {t(`new.${id}.hint`)}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="mt-3 text-xs text-slate-600">{t('new.prices')}</p>
        <SelectField
          className="mt-4 sm:w-1/2"
          label={t('editor.language')}
          value={language}
          options={languageSchema.options.map((code) => [code, LANGUAGE_NAMES[code]])}
          onChange={setLanguage}
        />
      </form>
    </Dialog>
  );
}
