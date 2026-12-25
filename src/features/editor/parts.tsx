import { createContext, use, type ReactNode } from 'react';
import type { Direction } from '../../domain/editing';
import { MAX_LINE_AMOUNT, type Currency, type Discount } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { NumberField, SelectField } from '../../ui/fields';

/** Whether the form only shows a quote that can no longer be edited. */
export const ReadOnlyContext = createContext(false);

/** A disabled fieldset turns everything in it read-only; see `.editor-only` in index.css. */
export function Editable({ children }: { children: ReactNode }) {
  return (
    <fieldset disabled={use(ReadOnlyContext)} className="min-w-0">
      {children}
    </fieldset>
  );
}

interface PanelProps {
  title: string;
  /** Work in read-only quotes, too. */
  actions?: ReactNode;
  children: ReactNode;
}

export function Panel({ title, actions, children }: PanelProps) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

interface RowActionsProps {
  id: string;
  /** Names the row for screen readers. */
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (direction: Direction) => void;
  onRemove: () => void;
}

export function RowActions({
  id,
  name,
  canMoveUp,
  canMoveDown,
  onMove,
  onRemove,
}: RowActionsProps) {
  const { t } = useI18n();
  const buttonId = (direction: Direction) => `${id}${direction === -1 ? '-up' : '-down'}`;

  const move = (direction: Direction) => {
    onMove(direction);
    // Moving the row in the page drops the focus, which would strand keyboard users.
    requestAnimationFrame(() => {
      const opposite: Direction = direction === 1 ? -1 : 1;
      for (const candidate of [direction, opposite]) {
        const button = document.getElementById(buttonId(candidate));
        if (button instanceof HTMLButtonElement && !button.disabled) {
          button.focus();
          return;
        }
      }
    });
  };

  return (
    <div className="editor-only flex shrink-0">
      <Button
        id={buttonId(-1)}
        variant="quiet"
        className="px-2.5!"
        disabled={!canMoveUp}
        aria-label={t('editor.moveUp', { name })}
        title={t('editor.moveUp', { name })}
        onClick={() => {
          move(-1);
        }}
      >
        ↑
      </Button>
      <Button
        id={buttonId(1)}
        variant="quiet"
        className="px-2.5!"
        disabled={!canMoveDown}
        aria-label={t('editor.moveDown', { name })}
        title={t('editor.moveDown', { name })}
        onClick={() => {
          move(1);
        }}
      >
        ↓
      </Button>
      <Button
        variant="quietDanger"
        className="px-2.5!"
        aria-label={t('editor.remove', { name })}
        title={t('editor.remove', { name })}
        onClick={onRemove}
      >
        ✕
      </Button>
    </div>
  );
}

interface DiscountFieldsProps {
  label: string;
  value: Discount | null;
  currency: Currency;
  isCapped: boolean;
  /** `isTyping` is set while a number is being entered, as opposed to choosing the kind. */
  onChange: (value: Discount | null, isTyping: boolean) => void;
}

export function DiscountFields({
  label,
  value,
  currency,
  isCapped,
  onChange,
}: DiscountFieldsProps) {
  const { t } = useI18n();
  return (
    <>
      <SelectField
        label={label}
        value={value?.kind ?? 'none'}
        options={[
          ['none', t('editor.discount.none')],
          ['percent', t('editor.discount.percent')],
          ['amount', t('editor.discount.amount')],
        ]}
        onChange={(kind) => {
          if (kind === 'none') onChange(null, false);
          else if (kind === 'percent') onChange({ kind, rateBps: 0 }, false);
          else onChange({ kind, amount: 0 }, false);
        }}
      />
      {value?.kind === 'percent' && (
        <NumberField
          label={t('editor.discount.rate')}
          value={value.rateBps}
          digits={2}
          max={10_000}
          onChange={(rateBps) => {
            onChange({ kind: 'percent', rateBps }, true);
          }}
        />
      )}
      {value?.kind === 'amount' && (
        <NumberField
          label={t('editor.discount.value', { currency })}
          value={value.amount}
          digits={2}
          minDigits={2}
          max={MAX_LINE_AMOUNT}
          hint={isCapped ? t('editor.discount.capped') : undefined}
          onChange={(amount) => {
            onChange({ kind: 'amount', amount }, true);
          }}
        />
      )}
    </>
  );
}
