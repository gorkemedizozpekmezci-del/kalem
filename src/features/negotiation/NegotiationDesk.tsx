import { useDeferredValue, useId, useMemo, useState, type ReactNode } from 'react';
import {
  applyConcession,
  discountForTarget,
  discountLimit,
  effectiveRate,
  evaluate,
  MAX_RED_LINE_BPS,
  suggestScopes,
  type Concession,
  type Outcome,
  type Standing,
  type TargetBasis,
} from '../../domain/negotiation';
import { packageName } from '../../document/text';
import { formatQuoteNumber } from '../../domain/numbering';
import { activePackageId, isInPackage, withPackage } from '../../domain/packages';
import { FULL_RATE_BPS, type Discount, type Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { DecimalField, NumberField, SelectField } from '../../ui/fields';
import { Icon } from '../../ui/Icon';
import { CostBar } from '../CostBar';
import { usePrivacy } from '../privacy';
import { useRedLine } from './red-line';

/** Calls `close` once the change is in place. */
type Apply = (concession: Concession, close: () => void) => void;

/**
 * INTERNAL. While costs are hidden there is neither a way in nor anything calculated. The same goes
 * without `onApply`, for quotes that cannot be negotiated.
 */
export function useNegotiation(
  quote: Quote,
  onApply: Apply | null,
): { open: (() => void) | null; button: ReactNode; view: ReactNode } {
  const { t } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const [isOpen, setIsOpen] = useState(false);
  if (isMarginHidden || !onApply) return { open: null, button: null, view: null };
  const open = () => {
    setIsOpen(true);
  };
  const close = () => {
    setIsOpen(false);
  };
  return {
    open,
    button: (
      <Button icon="negotiate" title={t('desk.open.hint')} onClick={open}>
        {t('desk.open')}
      </Button>
    ),
    view: isOpen && <Desk quote={quote} onApply={onApply} onClose={close} />,
  };
}

type Mode = 'discount' | 'target';
const MODES = ['discount', 'target'] as const;
const HALF_BPS = FULL_RATE_BPS / 2;

interface DeskProps {
  quote: Quote;
  onApply: Apply;
  onClose: () => void;
}

function Desk({ quote: offered, onApply, onClose }: DeskProps) {
  const i18n = useI18n();
  const { t, formatMoney } = i18n;
  const money = (amount: number) => formatMoney(amount, offered.currency);
  const [packageId, setPackageId] = useState(() => activePackageId(offered));
  // Everything on the desk is about one package; the others are only compared.
  const quote = useMemo(
    () => (packageId === null ? offered : withPackage(offered, packageId)),
    [offered, packageId],
  );
  const packages =
    offered.packages?.tiers.map(
      ({ id, name }, index) => [id, packageName({ position: index + 1, name }, i18n)] as const,
    ) ?? [];
  const [redLineBps, setRedLine] = useRedLine();
  const [mode, setMode] = useState<Mode>('discount');
  const [discount, setDiscount] = useState<Discount | null>(quote.discount);
  const [basis, setBasis] = useState<TargetBasis>('payable');
  const [target, setTarget] = useState<number | null>(null);

  const before = useMemo(() => evaluate(quote, redLineBps), [quote, redLineBps]);
  const after = useMemo(
    () => evaluate(applyConcession(quote, { kind: 'discount', discount }), redLineBps),
    [quote, discount, redLineBps],
  );
  const rateBps = effectiveRate(after.pricing);
  // Most discounts are small, so the slider only covers all of them when that is needed.
  const [isSliderFull, setIsSliderFull] = useState(false);
  // The same amount can be a small part of one package and most of another.
  const sliderMax = isSliderFull || rateBps > HALF_BPS ? FULL_RATE_BPS : HALF_BPS;
  const others = useMemo(
    () =>
      (offered.packages?.tiers ?? [])
        .filter(({ id }) => id !== packageId)
        .map(({ id }) => {
          const offer = withPackage(offered, id);
          return {
            id,
            before: evaluate(offer, redLineBps),
            after: evaluate(applyConcession(offer, { kind: 'discount', discount }), redLineBps),
          };
        }),
    [offered, packageId, discount, redLineBps],
  );
  // The discount is shared, so it may matter in another package only.
  const isChanged = [{ before, after }, ...others].some(
    (offer) => offer.after.pricing.quoteDiscount !== offer.before.pricing.quoteDiscount,
  );

  const setRate = (rate: number) => {
    setTarget(null);
    setDiscount(rate === 0 ? null : { kind: 'percent', rateBps: rate });
    if (rate > HALF_BPS) setIsSliderFull(true);
  };
  const totalOf = ({ pricing }: Outcome) =>
    basis === 'payable' ? pricing.payable : pricing.netTotal;
  const reached = totalOf(after);
  const isAbovePrice = target !== null && target > reached && after.pricing.quoteDiscount === 0;

  return (
    <Dialog
      size="wide"
      title={t('desk.title', { number: formatQuoteNumber(quote) })}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!isChanged}
            onClick={() => {
              onApply({ kind: 'discount', discount }, onClose);
            }}
          >
            {t(quote.status === 'draft' ? 'desk.apply' : 'desk.apply.revision')}
          </Button>
        </>
      }
    >
      <p className="flex items-center gap-2 font-medium text-amber-950">
        <Icon name="lock" />
        {t(quote.status === 'draft' ? 'desk.private' : 'desk.private.revision')}
      </p>
      {packageId !== null && (
        <SelectField
          className="mt-3 sm:w-1/2"
          label={t('desk.package')}
          value={packageId}
          options={packages}
          onChange={(id) => {
            setPackageId(id);
            // The target was named for the other package; the discount stays.
            setTarget(null);
          }}
        />
      )}
      <div className="mt-3 grid items-start gap-5 md:grid-cols-2">
        {/* On phones, the result comes right after what changes it. */}
        <div className="min-w-0 max-md:contents md:grid md:gap-4">
          <div
            role="group"
            aria-label={t('desk.mode')}
            className="flex w-fit rounded-lg bg-stone-200 p-1"
          >
            {MODES.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === mode}
                className="min-h-8 rounded-md px-3 text-sm font-medium text-stone-700 aria-pressed:bg-white aria-pressed:text-stone-900 aria-pressed:shadow-sm"
                onClick={() => {
                  setMode(option);
                }}
              >
                {t(`desk.mode.${option}`)}
              </button>
            ))}
          </div>
          {mode === 'discount' ? (
            <div className="flex items-end gap-3">
              <Slider label={t('desk.slider')} max={sliderMax} value={rateBps} onChange={setRate} />
              <NumberField
                className="w-24 shrink-0"
                label={t('desk.rate')}
                digits={2}
                max={FULL_RATE_BPS}
                value={rateBps}
                onChange={setRate}
              />
            </div>
          ) : (
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <DecimalField
                label={t('desk.target', { currency: quote.currency })}
                digits={2}
                minDigits={2}
                max={Number.MAX_SAFE_INTEGER}
                value={target ?? reached}
                hint={
                  isAbovePrice
                    ? t('desk.target.above')
                    : target !== null && target !== reached
                      ? t('desk.target.rounded', { amount: money(reached) })
                      : undefined
                }
                onChange={(amount) => {
                  if (amount === null) return;
                  setTarget(amount);
                  setDiscount(discountForTarget(quote, basis, amount));
                }}
              />
              <SelectField
                label={t('desk.basis')}
                value={basis}
                options={[
                  ['payable', t('desk.basis.payable')],
                  ['net', t('desk.basis.net')],
                ]}
                onChange={(next) => {
                  setBasis(next);
                  setTarget(null);
                }}
              />
            </div>
          )}
          <NumberField
            className="max-md:order-2"
            label={t('desk.redLine')}
            hint={t('desk.redLine.hint')}
            digits={2}
            max={MAX_RED_LINE_BPS}
            value={redLineBps}
            onChange={setRedLine}
          />
          <Limits outcome={after} redLineBps={redLineBps} money={money} />
        </div>
        <Result before={before} after={after} money={money} />
      </div>
      {others.length > 0 && <Others offers={others} names={new Map(packages)} money={money} />}
      <Scopes
        quote={quote}
        otherPackages={packages.filter(([id]) => id !== packageId)}
        targetPayable={after.pricing.payable}
        redLineBps={redLineBps}
        money={money}
        onApply={(itemIds) => {
          onApply({ kind: 'scope', itemIds }, onClose);
        }}
      />
    </Dialog>
  );
}

interface SliderProps {
  label: string;
  max: number;
  value: number;
  onChange: (rateBps: number) => void;
}

function Slider({ label, max, value, onChange }: SliderProps) {
  const { formatRate } = useI18n();
  const id = useId();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-stone-700">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        step={50}
        value={value}
        aria-valuetext={formatRate(value)}
        className="h-9 w-full accent-brand"
        onChange={(event) => {
          onChange(event.target.valueAsNumber);
        }}
      />
    </div>
  );
}

interface MoneyProps {
  money: (amount: number) => string;
}

/** How far a discount can go. The limits do not depend on the discount on the desk. */
function Limits({
  outcome,
  redLineBps,
  money,
}: { outcome: Outcome; redLineBps: number } & MoneyProps) {
  const { t, formatRate } = useI18n();
  const isUncertain = outcome.missingCosts > 0;
  const describe = (marginBps: number) => {
    const limit = discountLimit(outcome, marginBps);
    if (!limit) return t('desk.limit.none');
    const text = `${formatRate(limit.rateBps)} (${money(limit.amount)})`;
    return isUncertain ? t('desk.atMost', { value: text }) : text;
  };
  return (
    <div className="max-md:order-2">
      <dl className="grid gap-1.5">
        <Pair label={t('desk.limit.redLine')}>{describe(redLineBps)}</Pair>
        <Pair label={t('desk.limit.breakEven')}>{describe(0)}</Pair>
      </dl>
      {isUncertain && (
        <p className="mt-2 rounded-md bg-amber-100 px-3 py-2 text-amber-950">
          {t('desk.missing', { count: outcome.missingCosts })}
        </p>
      )}
    </div>
  );
}

function Pair({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3">
      <dt>{label}</dt>
      <dd className="font-medium text-stone-900 tabular-nums">{children}</dd>
    </div>
  );
}

function Result({ before, after, money }: { before: Outcome; after: Outcome } & MoneyProps) {
  const { t, formatRate } = useI18n();
  const isUncertain = after.missingCosts > 0;
  const margin = ({ profit }: Outcome) =>
    profit.marginRatio === null ? '–' : formatRate(profit.marginRatio * FULL_RATE_BPS);
  const rows: [label: string, valueOf: (outcome: Outcome) => string, isProfit?: true][] = [
    [
      t('totals.discount'),
      ({ pricing }) => `${money(pricing.quoteDiscount)} (${formatRate(effectiveRate(pricing))})`,
    ],
    [t('detail.netTotal'), ({ pricing }) => money(pricing.netTotal)],
    [t('detail.payable'), ({ pricing }) => money(pricing.payable)],
    [t('desk.netProfit'), ({ profit }) => money(profit.profit), true],
    [t('margin.ratio'), margin, true],
  ];
  return (
    <section
      aria-label={t('desk.result')}
      className="min-w-0 rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 p-4 text-amber-950"
    >
      <dl className="grid gap-2">
        {rows.map(([label, valueOf, isProfit]) => {
          const [now, next] = [valueOf(before), valueOf(after)];
          return (
            <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <dt>{label}</dt>
              <dd className="ml-auto text-right tabular-nums">
                <span className="font-semibold">
                  {isProfit && isUncertain ? t('desk.atMost', { value: next }) : next}
                </span>
                {now !== next && (
                  <span className="block text-xs">{t('desk.before', { value: now })}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <CostBar profit={after.profit} />
      {/* Announced only when it changes, not with every step of the slider. */}
      <p role="status">
        <StandingLabel standing={after.standing} isUncertain={isUncertain} />
      </p>
    </section>
  );
}

const STANDING_STYLES: Record<Standing, string> = {
  loss: 'bg-red-100 text-red-900',
  below: 'bg-red-100 text-red-900',
  ok: 'bg-emerald-100 text-emerald-950',
};

function StandingLabel({ standing, isUncertain }: { standing: Standing; isUncertain: boolean }) {
  const { t } = useI18n();
  const isOpen = standing === 'ok' && isUncertain;
  return (
    <span
      className={`inline-block rounded-md px-2 py-0.5 font-medium ${isOpen ? 'bg-amber-200 text-amber-950' : STANDING_STYLES[standing]}`}
    >
      {t(isOpen ? 'desk.standing.unknown' : `desk.standing.${standing}`)}
    </span>
  );
}

interface OthersProps extends MoneyProps {
  offers: { id: string; before: Outcome; after: Outcome }[];
  names: ReadonlyMap<string, string>;
}

/** What the discount on the desk does to the packages that are not on it. */
function Others({ offers, names, money }: OthersProps) {
  const { t, formatRate } = useI18n();
  return (
    <section className="mt-5 border-t border-stone-200 pt-4">
      <h3 className="text-base font-semibold text-stone-900">{t('desk.others')}</h3>
      <ul className="mt-2 grid gap-3 sm:grid-cols-2">
        {offers.map(({ id, before, after }) => {
          const { pricing, profit, missingCosts, standing } = after;
          const isUncertain = missingCosts > 0;
          const profitText = t('desk.scope.profit', {
            amount: money(profit.profit),
            rate:
              profit.marginRatio === null ? '–' : formatRate(profit.marginRatio * FULL_RATE_BPS),
          });
          return (
            <li key={id} className="min-w-0 rounded-lg border border-stone-200 p-3">
              <p className="font-medium wrap-anywhere text-stone-900">{names.get(id)}</p>
              <p className="mt-0.5 tabular-nums">
                {t('desk.scope.payable', { amount: money(pricing.payable) })}
                {pricing.payable !== before.pricing.payable &&
                  ` (${t('desk.before', { value: money(before.pricing.payable) })})`}
              </p>
              <p className="mt-0.5 mb-1 font-medium tabular-nums">
                {isUncertain ? t('desk.atMost', { value: profitText }) : profitText}
              </p>
              <StandingLabel standing={standing} isUncertain={isUncertain} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface ScopesProps extends MoneyProps {
  quote: Quote;
  targetPayable: number;
  redLineBps: number;
  /** A line cannot be optional in one package only. */
  otherPackages: (readonly [id: string, name: string])[];
  onApply: (itemIds: string[]) => void;
}

function Scopes({ quote, targetPayable, redLineBps, otherPackages, money, onApply }: ScopesProps) {
  const { t, formatRate } = useI18n();
  // Moving the slider stays fluent: with many lines, there are many combinations.
  const goal = useDeferredValue(targetPayable);
  const suggestions = useMemo(
    () => suggestScopes(quote, goal, redLineBps),
    [quote, goal, redLineBps],
  );
  const items = new Map(
    quote.sections.flatMap((section) => section.items.map((item) => [item.id, item])),
  );
  const isLower = goal < evaluate(quote, redLineBps).pricing.payable;
  return (
    <section className="mt-5 border-t border-stone-200 pt-4">
      <h3 className="text-base font-semibold text-stone-900">{t('desk.scope')}</h3>
      <p className="mt-0.5">{t('desk.scope.hint')}</p>
      {suggestions.length === 0 ? (
        <p className="mt-2 text-stone-900">{t(isLower ? 'desk.scope.none' : 'desk.scope.start')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-stone-200">
          {suggestions.map(({ itemIds, outcome: { pricing, profit, missingCosts, standing } }) => {
            const names = itemIds.map((id) => items.get(id)?.title || t('margin.untitledItem'));
            const alsoIn = otherPackages
              .filter(([packageId]) =>
                itemIds.some((id) => {
                  const item = items.get(id);
                  return item && isInPackage(item, packageId);
                }),
              )
              .map(([, name]) => name);
            const difference = pricing.payable - goal;
            const profitText = t('desk.scope.profit', {
              amount: money(profit.profit),
              rate:
                profit.marginRatio === null ? '–' : formatRate(profit.marginRatio * FULL_RATE_BPS),
            });
            return (
              <li
                key={itemIds.join()}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
              >
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-medium break-words text-stone-900">{names.join(' + ')}</p>
                  <p className="mt-0.5 tabular-nums">
                    {t('desk.scope.payable', { amount: money(pricing.payable) })}
                    {difference !== 0 &&
                      ` (${t(difference > 0 ? 'desk.scope.above' : 'desk.scope.below', {
                        amount: money(Math.abs(difference)),
                      })})`}
                  </p>
                  <p className="mt-0.5 mb-1 font-medium tabular-nums">
                    {missingCosts > 0 ? t('desk.atMost', { value: profitText }) : profitText}
                  </p>
                  <StandingLabel standing={standing} isUncertain={missingCosts > 0} />
                  {alsoIn.length > 0 && (
                    <p className="mt-1 break-words">
                      {t('desk.scope.shared', { names: alsoIn.join(', ') })}
                    </p>
                  )}
                </div>
                <Button
                  aria-label={t('desk.scope.apply.for', { lines: names.join(', ') })}
                  onClick={() => {
                    onApply(itemIds);
                  }}
                >
                  {t('desk.scope.apply')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
