import { useId, useState } from 'react';
import type { SavedTemplate } from '../../domain/library';
import type { Quote } from '../../domain/quote';
import { findTemplateByName, toTemplate } from '../../domain/saved-template';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { TextField } from '../../ui/fields';
import { runAction, showNotice } from '../../ui/notice';
import { RadioCard } from '../../ui/RadioCard';
import { usePrivacy } from '../privacy';
import { useWorkspace, workspace } from '../workspace';
import { EntryDialog } from './EntryDialogs';

export function SaveTemplateDialog({ quote, onClose }: { quote: Quote; onClose: () => void }) {
  const { t } = useI18n();
  const formId = useId();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const templates = useWorkspace((state) => state.templates);
  const [name, setName] = useState(quote.title);
  const [keepPrices, setKeepPrices] = useState(true);
  const [newId] = useState(() => crypto.randomUUID());
  const existing = findTemplateByName(templates, name);

  const save = (id: string) => {
    runAction(
      t,
      () => workspace.saveTemplate(toTemplate(quote, { name, keepPrices }), id),
      (saved) => {
        onClose();
        showNotice('success', t('library.saved', { name: saved.name }));
      },
    );
  };
  const hint = (option: 'keep' | 'reset') =>
    t(`template.${option}.hint${isMarginHidden ? '' : '.costs'}`);

  return (
    <Dialog
      title={t('template.save')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          {existing && (
            <Button
              onClick={() => {
                save(existing.id);
              }}
            >
              {t('template.replace')}
            </Button>
          )}
          <Button type="submit" form={formId} variant="primary" disabled={name.trim() === ''}>
            {t(existing ? 'library.similar.add' : 'common.save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() !== '') save(newId);
        }}
      >
        <TextField label={t('template.name')} value={name} onChange={setName} autoFocus />
        {/* Always there, so that screen readers announce the text when it appears. */}
        <p role="status" className="mt-1 text-xs text-slate-900">
          {existing && t('template.exists')}
        </p>
        <fieldset className="mt-3">
          <legend className="mb-2 font-medium text-slate-900">{t('template.prices')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <RadioCard
              name="prices"
              title={t('template.keep')}
              hint={hint('keep')}
              checked={keepPrices}
              onSelect={() => {
                setKeepPrices(true);
              }}
            />
            <RadioCard
              name="prices"
              title={t('template.reset')}
              hint={hint('reset')}
              checked={!keepPrices}
              onSelect={() => {
                setKeepPrices(false);
              }}
            />
          </div>
        </fieldset>
        <p className="mt-4 text-xs">{t('template.content')}</p>
      </form>
    </Dialog>
  );
}

export function TemplateDialog({
  template,
  onClose,
}: {
  template: SavedTemplate;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { id } = template;
  const [name, setName] = useState(template.name);
  return (
    <EntryDialog
      title={t('library.templates.edit')}
      canSave={name.trim() !== ''}
      onSave={() => {
        runAction(t, () => workspace.saveTemplate({ ...template, name: name.trim() }, id), onClose);
      }}
      onRemove={() => {
        runAction(
          t,
          () => workspace.removeTemplate(id),
          () => {
            onClose();
            showNotice('success', t('library.removed', { name: template.name }), {
              label: t('common.undo'),
              run: () => {
                runAction(t, () => workspace.saveTemplate(template, id));
              },
            });
          },
        );
      }}
      onClose={onClose}
    >
      <TextField label={t('template.name')} value={name} onChange={setName} />
      <p className="mt-3">{t('library.templates.hint')}</p>
    </EntryDialog>
  );
}
