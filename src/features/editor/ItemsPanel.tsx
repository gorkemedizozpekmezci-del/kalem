import { useState } from 'react';
import {
  addCatalogItem,
  addItem,
  addSection,
  moveSection,
  removeSection,
  updateSection,
} from '../../domain/editing';
import type { MarginAnalysis } from '../../domain/margin';
import { priceLine, type Pricing } from '../../domain/pricing';
import { LIMITS, type Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { showNotice } from '../../ui/notice';
import { TextField } from '../../ui/fields';
import { CalibrationNote } from '../job/CalibrationNote';
import { CatalogPicker } from '../library/pickers';
import { useWorkspace } from '../workspace';
import { useActivePackageName } from '../useActivePackageName';
import { ItemRow, ROW_GRID } from './ItemRow';
import { Editable, Panel, RowActions } from './parts';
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
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  /** The section that a catalog item is being chosen for. */
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const marginRatios = new Map(
    margin?.lines.map(({ itemId, result }) => [itemId, result?.marginRatio ?? null]),
  );

  const activeName = useActivePackageName(quote);
  const itemIds = quote.sections.flatMap(({ items }) => items.map(({ id }) => id));
  const areAllOpen = itemIds.every((id) => openIds.has(id));

  const add = (recipe: (quote: Quote, id: string) => Quote) => {
    const id = crypto.randomUUID();
    edit((current) => recipe(current, id));
    setAddedId(id);
  };
  const addLine = (sectionId: string) => {
    add((q, id) => addItem(q, sectionId, id, defaultTaxRateBps));
  };

  return (
    <Panel
      part="items"
      title={t('editor.items')}
      actions={
        itemIds.length > 0 && (
          <Button
            variant="quiet"
            onClick={() => {
              setOpenIds(new Set(areAllOpen ? [] : itemIds));
            }}
          >
            {t(areAllOpen ? 'editor.items.closeAll' : 'editor.items.openAll')}
          </Button>
        )
      }
    >
      {margin !== null && (
        <p className="mb-4 flex items-start gap-1.5 text-xs text-amber-950">
          <Icon name="lock" className="size-3.5" />
          {t('editor.items.private')}
        </p>
      )}
      {margin !== null && quote.status === 'draft' && <CalibrationNote />}
      {quote.sections.length === 0 && (
        <p className="mb-4 text-sm text-stone-700">{t('editor.items.empty')}</p>
      )}
      <div className="grid gap-6">
        {quote.sections.map((section, index) => (
          <div key={section.id} className="@container border-l-2 border-stone-300 pl-3 sm:pl-4">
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
            {section.items.length > 0 && (
              <div
                aria-hidden="true"
                className={`${ROW_GRID} mt-3 border-b border-stone-200 pb-1 text-xs font-medium text-stone-600 @max-md:hidden!`}
              >
                <span>{t('editor.item.title')}</span>
                <span>{t('editor.item.quantity')}</span>
                <span>{t('editor.item.price', { currency: quote.currency })}</span>
                <span className="text-right">{t('editor.item.net')}</span>
              </div>
            )}
            <ul className="divide-y divide-stone-200">
              {section.items.map((item, itemIndex) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  quote={quote}
                  line={priceLine(item)}
                  usualTaxRateBps={defaultTaxRateBps}
                  showCost={margin !== null}
                  marginRatio={marginRatios.get(item.id) ?? null}
                  autoFocus={item.id === addedId}
                  isOpen={openIds.has(item.id)}
                  onToggle={(isOpen) => {
                    const next = new Set(openIds);
                    if (isOpen) next.add(item.id);
                    else next.delete(item.id);
                    setOpenIds(next);
                  }}
                  onEnter={
                    itemIndex === section.items.length - 1 && itemIndex + 1 < LIMITS.itemsPerSection
                      ? () => {
                          addLine(section.id);
                        }
                      : null
                  }
                  edit={edit}
                />
              ))}
            </ul>
            <Editable>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <Button
                  icon="plus"
                  className="editor-only"
                  disabled={section.items.length >= LIMITS.itemsPerSection}
                  onClick={() => {
                    addLine(section.id);
                  }}
                >
                  {t('editor.item.add')}
                </Button>
                <Button
                  icon="library"
                  className="editor-only"
                  disabled={section.items.length >= LIMITS.itemsPerSection}
                  onClick={() => {
                    setPickingFor(section.id);
                  }}
                >
                  {t('library.addItem')}
                </Button>
                <p className="ml-auto min-w-0 wrap-anywhere text-stone-700">
                  {t('editor.section.total')}
                  {activeName !== null && ` (${activeName})`}:{' '}
                  <span className="font-semibold text-stone-900 tabular-nums">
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
          icon="plus"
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
