import {
  addPackage,
  addPackages,
  movePackage,
  removePackage,
  removePackages,
  updatePackage,
  updatePackages,
} from '../../domain/editing';
import { packageName } from '../../document/text';
import { computeMargin } from '../../domain/margin';
import { filledOptionalParts } from '../../domain/optional-parts';
import { withPackage } from '../../domain/packages';
import { computePricing } from '../../domain/pricing';
import { LIMITS, type Quote } from '../../domain/quote';
import { createI18n } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { SelectField, TextAreaField, TextField } from '../../ui/fields';
import { showNotice, type NoticeAction } from '../../ui/notice';
import { Editable, OptionalPanel, RowActions } from './parts';
import type { Edit } from './session';

/** Longer names do not fit above a column of the comparison. */
const MAX_NAME_LENGTH = 40;
const NONE = '';
/** From small to large. */
const SUGGESTED = ['package.basic', 'package.standard', 'package.full'] as const;

interface PackagesPanelProps {
  quote: Quote;
  showCost: boolean;
  undoAction: NoticeAction | undefined;
  edit: Edit;
}

export function PackagesPanel({ quote, showCost, undoAction, edit }: PackagesPanelProps) {
  const i18n = useI18n();
  const { t, formatMoney, formatRate } = i18n;
  const { packages } = quote;
  // The client reads the names, so they start out in the language of the quote.
  const { t: say } = createI18n(quote.language);
  const split = () => {
    const tiers = SUGGESTED.map((name) => ({ id: crypto.randomUUID(), name: say(name) }));
    edit((q) => addPackages(q, tiers));
  };
  const options =
    packages?.tiers.map(
      ({ id, name }, index) => [id, packageName({ position: index + 1, name }, i18n)] as const,
    ) ?? [];

  return (
    <OptionalPanel
      part="packages"
      title={t('packages.title')}
      hint={t('packages.hint')}
      isFilled={filledOptionalParts(quote).packages}
      onAdd={split}
    >
      <Editable>
        {packages ? (
          <>
            <p className="mb-3 text-sm text-stone-700">{t('packages.assign')}</p>
            <ul className="grid gap-3">
              {packages.tiers.map((tier, index) => {
                const name = packageName({ position: index + 1, name: tier.name }, i18n);
                const offer = withPackage(quote, tier.id);
                const pricing = computePricing(offer);
                const ratio = showCost ? computeMargin(offer, pricing).marginRatio : null;
                return (
                  <li key={tier.id} className="rounded-md border border-stone-200 p-3">
                    <div className="flex items-end gap-2">
                      <TextField
                        className="flex-1"
                        label={t('packages.name', { number: index + 1 })}
                        value={tier.name}
                        maxLength={MAX_NAME_LENGTH}
                        onChange={(next) => {
                          edit((q) => updatePackage(q, tier.id, { name: next }), `${tier.id}.name`);
                        }}
                      />
                      <RowActions
                        id={tier.id}
                        name={name}
                        canMoveUp={index > 0}
                        canMoveDown={index < packages.tiers.length - 1}
                        onMove={(direction) => {
                          edit((q) => movePackage(q, tier.id, direction));
                        }}
                        // A choice needs two.
                        canRemove={packages.tiers.length > 2}
                        onRemove={() => {
                          edit((q) => removePackage(q, tier.id));
                        }}
                      />
                    </div>
                    <TextAreaField
                      className="mt-3"
                      label={t('packages.description')}
                      rows={1}
                      value={tier.description}
                      onChange={(description) => {
                        edit(
                          (q) => updatePackage(q, tier.id, { description }),
                          `${tier.id}.description`,
                        );
                      }}
                    />
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-700">
                      <span>
                        {t('detail.payable')}:{' '}
                        <span className="font-semibold text-stone-900 tabular-nums">
                          {formatMoney(pricing.payable, quote.currency)}
                        </span>
                      </span>
                      {ratio !== null && (
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-medium tabular-nums ${ratio < 0 ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-950'}`}
                        >
                          {t('editor.item.margin', { margin: formatRate(ratio * 10_000) })}
                        </span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 grid items-start gap-3 sm:grid-cols-2">
              <SelectField
                label={t('packages.recommended')}
                hint={t('packages.recommended.hint')}
                value={packages.recommendedId ?? NONE}
                options={[[NONE, t('packages.recommended.none')], ...options]}
                onChange={(id) => {
                  edit((q) => updatePackages(q, { recommendedId: id === NONE ? null : id }));
                }}
              />
              <SelectField
                label={t('packages.default')}
                hint={t('packages.default.hint')}
                value={packages.defaultId}
                options={options}
                onChange={(defaultId) => {
                  edit((q) => updatePackages(q, { defaultId }));
                }}
              />
            </div>
            <div className="editor-only mt-4 flex flex-wrap gap-2">
              <Button
                icon="plus"
                disabled={packages.tiers.length >= LIMITS.packages}
                onClick={() => {
                  const id = crypto.randomUUID();
                  const taken = packages.tiers.map(({ name }) => name);
                  const free = SUGGESTED.map((key) => say(key)).find((name) => {
                    return !taken.includes(name);
                  });
                  edit((q) => addPackage(q, { id, name: free ?? '' }));
                }}
              >
                {t('packages.add')}
              </Button>
              <Button
                variant="quietDanger"
                onClick={() => {
                  edit(removePackages);
                  showNotice('success', t('packages.removed'), undoAction);
                }}
              >
                {t('packages.removeAll')}
              </Button>
            </div>
          </>
        ) : (
          <Button icon="plus" className="editor-only" onClick={split}>
            {t('packages.split')}
          </Button>
        )}
      </Editable>
    </OptionalPanel>
  );
}
