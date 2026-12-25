import { useMemo, useState } from 'react';
import { countUntouched, reportSamples } from '../../domain/samples';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { CheckboxField } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { runAction, showNotice } from '../../ui/notice';
import { useWorkspace, workspace } from '../workspace';

function useSampleReport() {
  const state = useWorkspace((current) => current);
  return useMemo(() => reportSamples(state), [state]);
}

/** Shown as long as there are samples that nobody has worked on. */
export function SampleBar() {
  const { t } = useI18n();
  const report = useSampleReport();
  const [isClearing, setIsClearing] = useState(false);
  if (countUntouched(report) === 0) return null;
  return (
    <aside
      aria-label={t('samples.bar')}
      className="border-b border-brand/15 bg-brand-tint text-sm text-brand"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 px-4 py-1 sm:px-6">
        <p className="flex items-center gap-2 py-1">
          <Icon name="compass" />
          {t('samples.bar')}
        </p>
        <button
          type="button"
          className="min-h-8 font-semibold underline underline-offset-2"
          onClick={() => {
            setIsClearing(true);
          }}
        >
          {t('samples.clear')}
        </button>
      </div>
      {isClearing && (
        <ClearDialog
          onClose={() => {
            setIsClearing(false);
          }}
        />
      )}
    </aside>
  );
}

function ClearDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { untouched, changed } = useSampleReport();
  const [alsoIds, setAlsoIds] = useState<ReadonlySet<string>>(new Set());
  return (
    <Dialog
      title={t('samples.clear.title')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            icon="trash"
            variant="danger"
            onClick={() => {
              runAction(
                t,
                () => workspace.removeSamples(alsoIds),
                () => {
                  showNotice('success', t('samples.cleared'));
                  onClose();
                },
              );
            }}
          >
            {t('samples.clear.confirm')}
          </Button>
        </>
      }
    >
      <p>
        {t('samples.clear.body', {
          quotes: untouched.quotes.length,
          entries: untouched.clients.length + untouched.catalog.length,
        })}
      </p>
      {changed.length > 0 && (
        <section className="mt-4">
          <h3 className="font-semibold">{t('samples.clear.changed')}</h3>
          <p>{t('samples.clear.changed.body')}</p>
          <ul className="mt-2">
            {changed.map(({ id, number, name }) => (
              <li key={id} className="wrap-anywhere">
                <CheckboxField
                  label={[number, name || t('quotes.untitled')].filter(Boolean).join(' · ')}
                  checked={alsoIds.has(id)}
                  onChange={(isChecked) => {
                    const next = new Set(alsoIds);
                    if (isChecked) next.add(id);
                    else next.delete(id);
                    setAlsoIds(next);
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </Dialog>
  );
}
