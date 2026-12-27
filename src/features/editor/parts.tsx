import { createContext, use, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { Direction } from '../../domain/editing';
import { MAX_LINE_AMOUNT, type Currency, type Discount } from '../../domain/quote';
import type { OptionalPart } from '../../domain/optional-parts';
import type { QuotePart } from '../../domain/send-check';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { NumberField, SelectField } from '../../ui/fields';

/** Whether the form only shows a quote that can no longer be edited. */
export const ReadOnlyContext = createContext(false);

interface OpenParts {
  opened: ReadonlySet<QuotePart | OptionalPart>;
  /** Unfolds a part. `takeFocus` moves the focus to its first field. */
  open: (part: QuotePart | OptionalPart, takeFocus?: boolean) => void;
}

/** The parts that start folded up and that the author has asked for since. */
export const OpenPartsContext = createContext<OpenParts>({
  opened: new Set(),
  open: () => undefined,
});

export const panelId = (part: QuotePart | OptionalPart) => `part-${part}`;

/** Keeps the parts that have been opened; for the value of `OpenPartsContext`. */
export function useOpenParts(): OpenParts {
  const [opened, setOpened] = useState<OpenParts['opened']>(new Set());
  return {
    opened,
    open: (part, takeFocus = false) => {
      // At once, because the caller goes on to what has just been unfolded.
      flushSync(() => {
        setOpened((current) => new Set(current).add(part));
      });
      if (!takeFocus) return;
      const panel = document.getElementById(panelId(part));
      const field = panel?.querySelector<HTMLElement>(':is(input, select, textarea):enabled');
      (field ?? panel?.querySelector('h2'))?.focus();
    },
  };
}

/** A disabled fieldset turns everything in it read-only; see `.editor-only` in index.css. */
export function Editable({ children }: { children: ReactNode }) {
  return (
    <fieldset disabled={use(ReadOnlyContext)} className="min-w-0">
      {children}
    </fieldset>
  );
}

interface PanelProps {
  /** What the section map calls it, if it leads here. */
  part?: QuotePart | OptionalPart;
  title: string;
  /** Next to the title, for a panel that is folded up. */
  summary?: ReactNode;
  /** Work in read-only quotes, too. */
  actions?: ReactNode;
  children?: ReactNode;
}

export function Panel({ part, title, summary, actions, children }: PanelProps) {
  return (
    <section
      id={part && panelId(part)}
      className={`rounded-lg border border-stone-200 bg-white px-4 sm:px-5 ${children ? 'py-4 sm:py-5' : 'py-3'}`}
    >
      <div
        className={`flex items-center justify-between gap-x-4 gap-y-2 ${children ? 'mb-4 flex-wrap' : ''}`}
      >
        <div className="min-w-0 text-sm text-stone-700">
          <h2 tabIndex={part && -1} className="mr-2 inline text-base font-semibold">
            {title}
          </h2>
          {summary}
        </div>
        {actions && <div className="flex max-w-full shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

interface OptionalPanelProps {
  part: OptionalPart;
  title: string;
  /** What it is good for, in one sentence. */
  hint: string;
  isFilled: boolean;
  /** Adds the first entry, for parts that are a list. */
  onAdd?: () => void;
  children: ReactNode;
}

/** A single line until the quote has something in this part or the author asks for it. */
export function OptionalPanel({
  part,
  title,
  hint,
  isFilled,
  onAdd,
  children,
}: OptionalPanelProps) {
  const { t } = useI18n();
  const isReadOnly = use(ReadOnlyContext);
  const { opened, open } = use(OpenPartsContext);
  // Clearing the last field must not take the form away under the author's hands.
  const [wasFilled, setWasFilled] = useState(isFilled);
  if (isFilled && !wasFilled) setWasFilled(true);

  if (isFilled || (!isReadOnly && (wasFilled || opened.has(part)))) {
    return (
      <Panel part={part} title={title}>
        {children}
      </Panel>
    );
  }
  return (
    <Panel
      part={part}
      title={title}
      summary={
        isReadOnly ? (
          t('editor.optional.none')
        ) : (
          <>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-stone-700">
              {t('editor.optional')}
            </span>
            <span className="mt-1 block">{hint}</span>
          </>
        )
      }
      actions={
        !isReadOnly && (
          <Button
            icon="plus"
            aria-label={`${t('editor.optional.add')}: ${title}`}
            onClick={() => {
              open(part, !onAdd);
              onAdd?.();
            }}
          >
            {t('editor.optional.add')}
          </Button>
        )
      }
    />
  );
}

interface RowActionsProps {
  id: string;
  /** Names the row for screen readers. */
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (direction: Direction) => void;
  canRemove?: boolean;
  onRemove: () => void;
}

export function RowActions({
  id,
  name,
  canMoveUp,
  canMoveDown,
  onMove,
  canRemove = true,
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
        className="px-2!"
        disabled={!canMoveUp}
        aria-label={t('editor.moveUp', { name })}
        title={t('editor.moveUp', { name })}
        onClick={() => {
          move(-1);
        }}
      >
        <Icon name="arrowUp" />
      </Button>
      <Button
        id={buttonId(1)}
        variant="quiet"
        className="px-2!"
        disabled={!canMoveDown}
        aria-label={t('editor.moveDown', { name })}
        title={t('editor.moveDown', { name })}
        onClick={() => {
          move(1);
        }}
      >
        <Icon name="arrowDown" />
      </Button>
      <Button
        variant="quietDanger"
        className="px-2!"
        disabled={!canRemove}
        aria-label={t('editor.remove', { name })}
        title={t('editor.remove', { name })}
        onClick={onRemove}
      >
        <Icon name="trash" />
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
