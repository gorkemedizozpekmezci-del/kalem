import type { KeyboardEvent } from 'react';
import { moveItem, putInPackage, removeItem, updateItem } from '../../domain/editing';
import { packageName } from '../../document/text';
import { isInPackage } from '../../domain/packages';
import { isDiscountCapped, type PricedLine } from '../../domain/pricing';
import {
  maxQuantityMilli,
  maxUnitAmount,
  type Discount,
  type LineItem,
  type Packages,
  type Quote,
} from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { DecimalField, NumberField, SelectField, TextAreaField, TextField } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { SaveItemButton } from '../library/SaveToLibrary';
import { DiscountFields, Editable, RowActions } from './parts';
import type { Edit } from './session';

/** Shared with the column headings. Only where a section is wide enough, all fits in one line. */
export const ROW_GRID =
  'grid gap-2 grid-cols-[4.25rem_minmax(0,1fr)_auto] @md:grid-cols-[minmax(0,1fr)_6.25rem_6.75rem_6.25rem]';
const LABEL = '@md:sr-only';

interface ItemRowProps {
  item: LineItem;
  quote: Quote;
  line: PricedLine;
  /** What a line is taxed with unless the author says otherwise. */
  usualTaxRateBps: number;
  showCost: boolean;
  marginRatio: number | null;
  autoFocus: boolean;
  isOpen: boolean;
  onToggle: (isOpen: boolean) => void;
  /** Enter in the price field; `null` if there is nothing to add after this line. */
  onEnter: (() => void) | null;
  edit: Edit;
}

export function ItemRow({
  item,
  quote,
  line,
  usualTaxRateBps,
  showCost,
  marginRatio,
  autoFocus,
  isOpen,
  onToggle,
  onEnter,
  edit,
}: ItemRowProps) {
  const { t, formatMoney, formatRate } = useI18n();
  const { currency } = quote;
  const name = item.title || t('margin.untitledItem');
  const detailsId = `${item.id}-details`;
  const update = (patch: Partial<LineItem>, coalesceKey?: string) => {
    edit((q) => updateItem(q, item.id, patch), coalesceKey && `${item.id}.${coalesceKey}`);
  };
  const describeDiscount = (discount: Discount) =>
    t('editor.item.tag.discount', {
      discount:
        discount.kind === 'percent'
          ? formatRate(discount.rateBps)
          : formatMoney(discount.amount, currency),
    });
  const tags = [
    item.inclusion !== 'included' && t(`editor.item.inclusion.${item.inclusion}`),
    item.taxRateBps !== usualTaxRateBps &&
      t('totals.taxRate', { rate: formatRate(item.taxRateBps) }),
    item.discount && describeDiscount(item.discount),
  ].filter((tag) => typeof tag === 'string');

  const enterCost = () => {
    onToggle(true);
    requestAnimationFrame(() => {
      document.getElementById(`${item.id}-cost`)?.querySelector('input')?.focus();
    });
  };

  return (
    <li className="py-3 first:pt-2">
      <Editable>
        <div className={`${ROW_GRID} items-start`}>
          <TextField
            className="@max-md:col-span-3"
            labelClassName={LABEL}
            label={t('editor.item.title')}
            value={item.title}
            autoFocus={autoFocus}
            onChange={(title) => {
              update({ title }, 'title');
            }}
          />
          <div className="flex items-end gap-1.5">
            <NumberField
              labelClassName={LABEL}
              label={t(`editor.item.quantity.${item.unit}`)}
              value={item.quantityMilli}
              digits={3}
              max={maxQuantityMilli(item.unitPrice, item.unitCost ?? 0)}
              onChange={(quantityMilli) => {
                update({ quantityMilli }, 'quantity');
              }}
            />
            {/* The label of the field says it, too. */}
            <span
              aria-hidden="true"
              className="w-8 shrink-0 pb-2 text-xs text-stone-600 @max-md:hidden"
            >
              {t(`editor.item.unit.short.${item.unit}`)}
            </span>
          </div>
          <div
            onKeyDown={(event: KeyboardEvent) => {
              if (event.key !== 'Enter' || event.repeat || onEnter === null) return;
              // A number that is out of range has to be put right first.
              if (event.target instanceof Element && event.target.ariaInvalid === 'true') return;
              event.preventDefault();
              onEnter();
            }}
          >
            <NumberField
              labelClassName={LABEL}
              label={t('editor.item.price', { currency })}
              value={item.unitPrice}
              digits={2}
              minDigits={2}
              max={maxUnitAmount(item.quantityMilli)}
              onChange={(unitPrice) => {
                update({ unitPrice }, 'price');
              }}
            />
          </div>
          <p className="min-h-9 self-end pt-2 text-right text-sm font-semibold whitespace-nowrap text-stone-900 tabular-nums">
            <span className="sr-only">{t('editor.item.net')}: </span>
            {formatMoney(line.net, currency)}
          </p>
        </div>
      </Editable>

      {quote.packages && (
        <Memberships item={item} name={name} tiers={quote.packages.tiers} edit={edit} />
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs">
        {showCost && item.unitCost === null && (
          <Editable>
            <button
              type="button"
              className="editor-only flex min-h-6 items-center gap-1 rounded-full border border-dashed border-amber-700 bg-amber-50 px-2 font-medium text-amber-900 hover:bg-amber-100"
              aria-label={`${t('editor.item.addCost')}: ${name}`}
              onClick={enterCost}
            >
              <Icon name="plus" className="size-3" />
              {t('editor.item.addCost')}
            </button>
          </Editable>
        )}
        {showCost && marginRatio !== null && (
          <span
            className={`rounded-full px-2 py-1 font-medium tabular-nums ${marginRatio < 0 ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-950'}`}
          >
            {t('editor.item.margin', { margin: formatRate(marginRatio * 10_000) })}
          </span>
        )}
        {tags.map((tag) => (
          <span key={tag} className="rounded-full bg-stone-100 px-2 py-1 text-stone-700">
            {tag}
          </span>
        ))}
        <div className="ml-auto flex items-center">
          <Button
            variant="quiet"
            className="min-h-8! px-1.5! text-xs!"
            aria-label={`${t('editor.item.details')}: ${name}`}
            aria-expanded={isOpen}
            aria-controls={isOpen ? detailsId : undefined}
            onClick={() => {
              onToggle(!isOpen);
            }}
          >
            <Icon
              name="chevronDown"
              className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
            />
            {t('editor.item.details')}
          </Button>
          <Editable>
            <RowActions
              id={item.id}
              name={item.title || t('editor.item.title')}
              canMoveUp={moveItem(quote, item.id, -1) !== quote}
              canMoveDown={moveItem(quote, item.id, 1) !== quote}
              onMove={(direction) => {
                edit((q) => moveItem(q, item.id, direction));
              }}
              onRemove={() => {
                edit((q) => removeItem(q, item.id));
              }}
            />
          </Editable>
        </div>
      </div>

      {isOpen && (
        <div id={detailsId} className="mt-2 rounded-md bg-paper p-3">
          <Editable>
            <div className="grid grid-cols-2 items-start gap-3 @md:grid-cols-3">
              <SelectField
                label={t('editor.item.unit')}
                value={item.unit}
                options={(['hour', 'day', 'fixed'] as const).map((unit) => [
                  unit,
                  t(`editor.item.unit.${unit}`),
                ])}
                onChange={(unit) => {
                  update({ unit });
                }}
              />
              <NumberField
                label={t('editor.item.tax')}
                value={item.taxRateBps}
                digits={2}
                max={10_000}
                onChange={(taxRateBps) => {
                  update({ taxRateBps }, 'tax');
                }}
              />
              <SelectField
                label={t('editor.item.inclusion')}
                hint={t(`editor.item.inclusion.${item.inclusion}.hint`)}
                value={item.inclusion}
                options={(['included', 'optional', 'optional-selected'] as const).map(
                  (inclusion) => [inclusion, t(`editor.item.inclusion.${inclusion}`)],
                )}
                onChange={(inclusion) => {
                  update({ inclusion });
                }}
              />
              <DiscountFields
                label={t('editor.discount')}
                value={item.discount}
                currency={currency}
                isCapped={isDiscountCapped(line.gross, item.discount)}
                onChange={(discount, isTyping) => {
                  update({ discount }, isTyping ? 'discount' : undefined);
                }}
              />
              {showCost && (
                <div id={`${item.id}-cost`}>
                  <DecimalField
                    label={t('editor.item.cost', { currency })}
                    value={item.unitCost}
                    digits={2}
                    minDigits={2}
                    max={maxUnitAmount(item.quantityMilli)}
                    onChange={(unitCost) => {
                      update({ unitCost }, 'cost');
                    }}
                  />
                </div>
              )}
            </div>
            <TextAreaField
              className="mt-3"
              label={t('editor.item.description')}
              rows={1}
              value={item.description}
              onChange={(description) => {
                update({ description }, 'description');
              }}
            />
          </Editable>
          <div className="mt-2">
            <SaveItemButton item={item} currency={currency} />
          </div>
        </div>
      )}
    </li>
  );
}

interface MembershipsProps {
  item: LineItem;
  name: string;
  tiers: Packages['tiers'];
  edit: Edit;
}

/** Right below the line, because deciding on it is what packages are about. */
function Memberships({ item, name, tiers, edit }: MembershipsProps) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <Editable>
      <div
        role="group"
        aria-label={t('packages.of', { name })}
        className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs"
      >
        {tiers.map((tier, index) => (
          <label
            key={tier.id}
            className="flex min-h-7 items-center gap-1.5 rounded-full border border-stone-300 px-2.5 text-stone-700 has-checked:border-brand has-checked:font-medium has-checked:text-stone-900"
          >
            <input
              type="checkbox"
              checked={isInPackage(item, tier.id)}
              className="accent-brand"
              onChange={(event) => {
                const isIn = event.target.checked;
                edit((q) => putInPackage(q, item.id, tier.id, isIn));
              }}
            />
            <span className="wrap-anywhere">
              {packageName({ position: index + 1, name: tier.name }, i18n)}
            </span>
          </label>
        ))}
        {item.packageIds?.length === 0 && (
          <span className="font-medium text-red-800">{t('packages.nowhere')}</span>
        )}
      </div>
    </Editable>
  );
}
