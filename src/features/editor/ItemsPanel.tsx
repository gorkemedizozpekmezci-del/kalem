import { useState } from 'react';
import {
  addCatalogItem,
  addItem,
  addSection,
  moveItem,
  moveSection,
  removeItem,
  removeSection,
  updateItem,
  updateSection,
} from '../../domain/editing';
import type { MarginAnalysis } from '../../domain/margin';
import { isDiscountCapped, type PricedLine, type Pricing } from '../../domain/pricing';
import {
  LIMITS,
  maxQuantityMilli,
  maxUnitAmount,
  type LineItem,
  type Quote,
} from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { showNotice } from '../../ui/notice';
import { DecimalField, NumberField, SelectField, TextAreaField, TextField } from '../../ui/fields';
import { CatalogPicker } from '../library/pickers';
import { SaveItemButton } from '../library/SaveToLibrary';
import { useWorkspace } from '../workspace';
import { DiscountFields, Editable, Panel, RowActions } from './parts';
import type { Edit } from './session';

interface ItemsPanelProps {
  quote: Quote;
  pricing: Pricing;
  /** `null` while margins are hidden; cost fields are then not rendered at all. */
  margin: MarginAnalysis | null;
  edit: Edit;
}

export function ItemsPanel({ quote, pricing, margin, edit }: ItemsPanelProps) {
  const { t, formatMoney } = useI18n();
  const defaultTaxRateBps = useWorkspace((state) => state.settings.profile.taxRateBps);
  const [addedId, setAddedId] = useState<string | null>(null);
  /** The section that a catalog item is being chosen for. */
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const lines = new Map([...pricing.lines, ...pricing.optionalLines].map((l) => [l.itemId, l]));
  const marginRatios = new Map(
    margin?.lines.map(({ itemId, result }) => [itemId, result?.marginRatio ?? null]),
  );

  const add = (recipe: (quote: Quote, id: string) => Quote) => {
    const id = crypto.randomUUID();
    edit((current) => recipe(current, id));
    setAddedId(id);
  };

  return (
    <Panel title={t('editor.items')}>
      {quote.sections.length === 0 && (
        <p className="mb-4 text-sm text-slate-700">{t('editor.items.empty')}</p>
      )}
      <div className="grid gap-6">
        {quote.sections.map((section, index) => (
          <div key={section.id} className="border-l-2 border-slate-300 pl-3 sm:pl-4">
            <Editable>
              <div className="flex items-end gap-2">
                <TextField
                  className="flex-1"
                  label={t('editor.section.title')}
                  value={section.title}
                  autoFocus={section.id === addedId}
                  onChange={(title) => {
                    edit((q) => updateSection(q, section.id, { title }), `${section.id}.title`);
                  }}
                />
                <RowActions
                  id={section.id}
                  name={section.title || t('editor.section.title')}
                  canMoveUp={index > 0}
                  canMoveDown={index < quote.sections.length - 1}
                  onMove={(direction) => {
                    edit((q) => moveSection(q, section.id, direction));
                  }}
                  onRemove={() => {
                    edit((q) => removeSection(q, section.id));
                  }}
                />
              </div>
            </Editable>
            <ul className="mt-3 grid gap-3">
              {section.items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  quote={quote}
                  line={lines.get(item.id)}
                  showCost={margin !== null}
                  marginRatio={marginRatios.get(item.id) ?? null}
                  autoFocus={item.id === addedId}
                  edit={edit}
                />
              ))}
            </ul>
            <Editable>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <Button
                  className="editor-only"
                  disabled={section.items.length >= LIMITS.itemsPerSection}
                  onClick={() => {
                    add((q, id) => addItem(q, section.id, id, defaultTaxRateBps));
                  }}
                >
                  {t('editor.item.add')}
                </Button>
                <Button
                  className="editor-only"
                  disabled={section.items.length >= LIMITS.itemsPerSection}
                  onClick={() => {
                    setPickingFor(section.id);
                  }}
                >
                  {t('library.addItem')}
                </Button>
                <p className="ml-auto text-slate-700">
                  {t('editor.section.total')}:{' '}
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatMoney(
                      pricing.sectionTotals.find((s) => s.sectionId === section.id)?.net ?? 0,
                      quote.currency,
                    )}
                  </span>
                </p>
              </div>
            </Editable>
          </div>
        ))}
      </div>
      <Editable>
        <Button
          className="editor-only mt-5"
          variant={quote.sections.length === 0 ? 'primary' : 'secondary'}
          disabled={quote.sections.length >= LIMITS.sections}
          onClick={() => {
            add(addSection);
          }}
        >
          {t('editor.section.add')}
        </Button>
      </Editable>
      {pickingFor !== null && (
        <CatalogPicker
          currency={quote.currency}
          onPick={(entry) => {
            add((q, id) => addCatalogItem(q, pickingFor, id, entry));
            setPickingFor(null);
            if (entry.currency !== quote.currency) {
              showNotice(
                'success',
                t('library.pickedOtherCurrency', { name: entry.title, currency: entry.currency }),
              );
            }
          }}
          onClose={() => {
            setPickingFor(null);
          }}
        />
      )}
    </Panel>
  );
}

interface ItemCardProps {
  item: LineItem;
  quote: Quote;
  line: PricedLine | undefined;
  showCost: boolean;
  marginRatio: number | null;
  autoFocus: boolean;
  edit: Edit;
}

function ItemCard({ item, quote, line, showCost, marginRatio, autoFocus, edit }: ItemCardProps) {
  const { t, formatMoney, formatRate } = useI18n();
  const { currency } = quote;
  const update = (patch: Partial<LineItem>, coalesceKey?: string) => {
    edit((q) => updateItem(q, item.id, patch), coalesceKey && `${item.id}.${coalesceKey}`);
  };

  return (
    <li className="rounded-md border border-slate-200 p-3">
      <Editable>
        <div className="flex items-end gap-2">
          <TextField
            className="flex-1"
            label={t('editor.item.title')}
            value={item.title}
            autoFocus={autoFocus}
            onChange={(title) => {
              update({ title }, 'title');
            }}
          />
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
        </div>
        <div className="mt-3 grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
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
            label={t(`editor.item.quantity.${item.unit}`)}
            value={item.quantityMilli}
            digits={3}
            max={maxQuantityMilli(item.unitPrice, item.unitCost ?? 0)}
            onChange={(quantityMilli) => {
              update({ quantityMilli }, 'quantity');
            }}
          />
          <NumberField
            label={t('editor.item.price', { currency })}
            value={item.unitPrice}
            digits={2}
            minDigits={2}
            max={maxUnitAmount(item.quantityMilli)}
            onChange={(unitPrice) => {
              update({ unitPrice }, 'price');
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
            value={item.inclusion}
            options={(['included', 'optional', 'optional-selected'] as const).map((inclusion) => [
              inclusion,
              t(`editor.item.inclusion.${inclusion}`),
            ])}
            onChange={(inclusion) => {
              update({ inclusion });
            }}
          />
          <DiscountFields
            label={t('editor.discount')}
            value={item.discount}
            currency={currency}
            isCapped={isDiscountCapped(line?.gross ?? 0, item.discount)}
            onChange={(discount, isTyping) => {
              update({ discount }, isTyping ? 'discount' : undefined);
            }}
          />
          {showCost && (
            <DecimalField
              label={t('editor.item.cost', { currency })}
              value={item.unitCost}
              digits={2}
              minDigits={2}
              max={maxUnitAmount(item.quantityMilli)}
              hint={
                marginRatio === null
                  ? undefined
                  : t('editor.item.margin', { margin: formatRate(marginRatio * 10_000) })
              }
              onChange={(unitCost) => {
                update({ unitCost }, 'cost');
              }}
            />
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
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
        <SaveItemButton item={item} currency={currency} />
        <p>
          {t('editor.item.net')}:{' '}
          <span className="font-semibold text-slate-900 tabular-nums">
            {formatMoney(line?.net ?? 0, currency)}
          </span>
        </p>
      </div>
    </li>
  );
}
