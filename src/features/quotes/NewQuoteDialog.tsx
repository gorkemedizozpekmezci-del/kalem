import { useState } from 'react';
import { clientName, type SavedClient } from '../../domain/library';
import { languageSchema } from '../../domain/quote';
import { templateAmount } from '../../domain/saved-template';
import { TEMPLATE_IDS } from '../../domain/templates';
import { LANGUAGE_NAMES } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { SelectField } from '../../ui/fields';
import { runAction, showNotice } from '../../ui/notice';
import { RadioCard } from '../../ui/RadioCard';
import { navigate, quoteHref } from '../../ui/route';
import { sortTemplates } from '../library/sort';
import { useWorkspace, workspace } from '../workspace';
import { showInList } from './list-view';

const FORM_ID = 'new-quote';
const CHOICES = ['blank', ...TEMPLATE_IDS] as const;

interface NewQuoteDialogProps {
  /** The saved client that the quote is for. */
  client?: SavedClient | undefined;
  /** The template of the author that is chosen at first. */
  templateId?: string | undefined;
  onClose: () => void;
}

/** Creates a quote and opens it. */
export function NewQuoteDialog({ client, templateId, onClose }: NewQuoteDialogProps) {
  const i18n = useI18n();
  const { t, formatMoney } = i18n;
  const templates = useWorkspace((state) => state.templates);
  const [savedId, setSavedId] = useState<string | null>(templateId ?? null);
  const saved = templates.find(({ id }) => id === savedId);
  const [choice, setChoice] = useState<(typeof CHOICES)[number]>('blank');
  const [language, setLanguage] = useState(i18n.language);

  const create = () => {
    const template = choice === 'blank' ? null : choice;
    runAction(
      t,
      () =>
        saved
          ? workspace.createFromSaved(saved.id, client?.id)
          : workspace.create(language, template, client?.id),
      (quote) => {
        showNotice('success', t('notice.created', { number: quote.number }));
        showInList(quote.number);
        navigate(quoteHref(quote.id));
      },
    );
  };

  return (
    <Dialog
      title={
        client ? t('client.newQuote.title', { name: clientName(client.party) }) : t('quotes.new')
      }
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
          create();
        }}
      >
        <fieldset>
          <legend className="mb-2 font-medium text-stone-900">{t('new.start')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CHOICES.map((id) => (
              <RadioCard
                key={id}
                name="template"
                title={t(`new.${id}`)}
                hint={t(`new.${id}.hint`)}
                checked={!saved && choice === id}
                onSelect={() => {
                  setChoice(id);
                  setSavedId(null);
                }}
              />
            ))}
          </div>
        </fieldset>
        <p className="mt-2 text-xs text-stone-600">{t('new.prices')}</p>
        {templates.length > 0 && (
          <fieldset className="mt-5">
            <legend className="mb-2 font-medium text-stone-900">{t('new.own')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {sortTemplates(templates, i18n.language).map((template) => {
                const net = templateAmount(template);
                const amount =
                  net === null
                    ? t('template.unpriced', { currency: template.currency })
                    : formatMoney(net, template.currency);
                return (
                  <RadioCard
                    key={template.id}
                    name="template"
                    title={template.name}
                    hint={`${LANGUAGE_NAMES[template.language]} · ${amount}`}
                    checked={template.id === savedId}
                    onSelect={() => {
                      setSavedId(template.id);
                    }}
                  />
                );
              })}
            </div>
          </fieldset>
        )}
        <fieldset disabled={saved !== undefined}>
          <SelectField
            className="mt-4 sm:w-1/2"
            label={t('editor.language')}
            value={saved?.language ?? language}
            hint={saved && t('new.own.language')}
            options={languageSchema.options.map((code) => [code, LANGUAGE_NAMES[code]])}
            onChange={setLanguage}
          />
        </fieldset>
      </form>
    </Dialog>
  );
}
