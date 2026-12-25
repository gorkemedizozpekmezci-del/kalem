import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { runAction, showNotice } from '../../ui/notice';
import { usePrivacy } from '../privacy';
import { workspace } from '../workspace';

const STEPS = [
  ['write', 'pencil'],
  ['margin', 'eye'],
  ['send', 'document'],
] as const;

/** What someone sees who has no quotes: what this is for, and two ways to start. */
export function Welcome({ onCreate, onImport }: { onCreate: () => void; onImport: () => void }) {
  const { t, language } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const steps = STEPS.filter(([step]) => step !== 'margin' || !isMarginHidden);
  return (
    <div className="mx-auto max-w-3xl py-10 text-center sm:py-16">
      <h1 tabIndex={-1} className="text-3xl font-bold">
        {t('quotes.empty.title')}
      </h1>
      <p className="mx-auto mt-3 max-w-xl text-stone-700">{t('quotes.empty.body')}</p>
      <div className="mt-7 flex flex-wrap justify-center gap-2">
        <Button icon="plus" variant="main" onClick={onCreate}>
          {t('quotes.new')}
        </Button>
        <Button
          icon="compass"
          onClick={() => {
            runAction(
              t,
              () => workspace.addSamples(language),
              () => {
                showNotice('success', t('samples.added'));
              },
            );
          }}
        >
          {t('samples.explore')}
        </Button>
        <Button icon="import" variant="quiet" onClick={onImport}>
          {t('backup.import')}
        </Button>
      </div>
      <p className="mt-3 text-sm text-stone-600">{t('samples.explore.hint')}</p>
      <ol className="mt-12 grid gap-4 text-left sm:auto-cols-fr sm:grid-flow-col">
        {steps.map(([step, icon]) => (
          <li key={step} className="rounded-lg border border-stone-200 bg-white p-4">
            <span className="flex size-9 items-center justify-center rounded-full bg-brand-tint text-brand">
              <Icon name={icon} />
            </span>
            <h2 className="mt-3 font-semibold">{t(`quotes.empty.step.${step}`)}</h2>
            <p className="mt-1 text-sm text-stone-700">{t(`quotes.empty.step.${step}.body`)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
