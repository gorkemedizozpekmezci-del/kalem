import { use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toLocalIsoDate } from '../../domain/dates';
import type { Quote } from '../../domain/quote';
import {
  checkBeforeSending,
  partOf,
  type QuotePart,
  type SendCheck,
  type SendIssue,
} from '../../domain/send-check';
import { useI18n } from '../../i18n/useI18n';
import { Icon } from '../../ui/Icon';
import { Popover } from '../../ui/Popover';
import { CoachPopover } from '../coach/CoachPopover';
import { useIssueText } from '../quotes/useIssueText';
import { OpenPartsContext, panelId } from './parts';

const PARTS: readonly QuotePart[] = [
  'general',
  'client',
  'items',
  'schedule',
  'payment',
  'texts',
  'sender',
];

const panelOf = (part: QuotePart) => document.getElementById(panelId(part));

/** Unfolds a part of the form, scrolls there and puts the focus on its heading. */
function useGoToPart() {
  const { open } = use(OpenPartsContext);
  return (part: QuotePart) => {
    open(part);
    scrollToPart(part);
  };
}

function scrollToPart(part: QuotePart) {
  const panel = panelOf(part);
  const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  panel?.scrollIntoView({ behavior: isCalm ? 'instant' : 'smooth', block: 'start' });
  panel?.querySelector('h2')?.focus({ preventScroll: true });
}

/** How far from the top a panel may be to count as the one being read. */
const READING_LINE_PX = 200;

/**
 * The part of the form that is being worked on: the one with the focus or, once the author scrolls
 * by hand, the one at the top.
 */
function useCurrentPart(): QuotePart {
  const [current, setCurrent] = useState<QuotePart>('general');
  useEffect(() => {
    let isFocusLeading = false;
    const onFocus = (event: FocusEvent) => {
      const part = PARTS.find((id) => panelOf(id)?.contains(event.target as Node));
      if (part === undefined) return;
      isFocusLeading = true;
      setCurrent(part);
    };
    const onScroll = () => {
      if (isFocusLeading) return;
      const above = PARTS.filter(
        (id) => (panelOf(id)?.getBoundingClientRect().top ?? Infinity) < READING_LINE_PX,
      );
      setCurrent(above.at(-1) ?? 'general');
    };
    const onHandScroll = () => {
      isFocusLeading = false;
    };
    document.addEventListener('focusin', onFocus);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', onHandScroll, { passive: true });
    window.addEventListener('touchmove', onHandScroll, { passive: true });
    return () => {
      document.removeEventListener('focusin', onFocus);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', onHandScroll);
      window.removeEventListener('touchmove', onHandScroll);
    };
  }, []);
  return current;
}

interface SectionMapProps {
  quote: Quote;
  /** Whether to show what is missing. A quote that has been sent is past that. */
  isDraft: boolean;
}

/** Where things are in the form, and what still needs attention before the quote can go out. */
export function SectionMap({ quote, isDraft }: SectionMapProps) {
  const { t, formatRate } = useI18n();
  const current = useCurrentPart();
  const goToPart = useGoToPart();
  const strip = useRef<HTMLUListElement>(null);
  const today = toLocalIsoDate(new Date());
  const { blockers, warnings } = useMemo(
    () => (isDraft ? checkBeforeSending(quote, today) : { blockers: [], warnings: [] }),
    [quote, today, isDraft],
  );
  const blocked = new Set(blockers.map(partOf));
  const flagged = new Set([...blockers, ...warnings].map(partOf));

  // Keeps the current part in sight where the strip is wider than the screen.
  useEffect(() => {
    const list = strip.current;
    const item = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !item) return;
    list.scrollLeft = item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
  }, [current]);

  const itemCount = quote.sections.reduce((count, { items }) => count + items.length, 0);
  const assigned = quote.paymentStages.reduce((total, { shareBps }) => total + shareBps, 0);
  const details: Partial<Record<QuotePart, ReactNode>> = {
    items: `(${itemCount})`,
    payment: quote.paymentStages.length > 0 && (
      <>
        {formatRate(assigned)}
        {!flagged.has('payment') && <Icon name="check" className="text-emerald-700" />}
      </>
    ),
  };

  return (
    <div className="-mx-4 flex items-center gap-2 border-b border-stone-200 bg-paper px-4 max-xl:sticky max-xl:top-0 max-xl:z-10 sm:-mx-6 sm:px-6">
      <nav aria-label={t('map.title')} className="min-w-0 flex-1">
        <ul ref={strip} className="relative -ml-2 flex [scrollbar-width:none] overflow-x-auto">
          {PARTS.map((part) => (
            <li key={part}>
              <button
                type="button"
                aria-current={part === current ? 'location' : undefined}
                className="flex min-h-10 items-center gap-1 border-b-2 border-transparent px-2.5 text-sm whitespace-nowrap text-stone-700 -outline-offset-2 hover:text-stone-950 aria-[current]:border-brand aria-[current]:font-semibold aria-[current]:text-brand"
                onClick={() => {
                  goToPart(part);
                }}
              >
                <span>{t(`map.${part}`)} </span>
                {details[part]}
                {flagged.has(part) && (
                  <>
                    <Icon
                      name={blocked.has(part) ? 'blocked' : 'alert'}
                      className={blocked.has(part) ? 'text-red-700' : 'text-amber-700'}
                    />
                    <span className="sr-only">
                      {t(blocked.has(part) ? 'map.blocked' : 'map.warned')}
                    </span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      {isDraft && (
        <div className="flex shrink-0 items-center">
          <CoachPopover quote={quote} today={today} onGoTo={goToPart} />
          <Readiness blockers={blockers} warnings={warnings} />
        </div>
      )}
    </div>
  );
}

function Readiness({ blockers, warnings }: SendCheck) {
  const { t } = useI18n();
  if (blockers.length + warnings.length === 0) {
    return (
      <p className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-emerald-800">
        <Icon name="check" />
        <span className="sm:hidden">{t('map.ready.short')}</span>
        <span className="max-sm:hidden">{t('map.ready')}</span>
      </p>
    );
  }
  const isBlocked = blockers.length > 0;
  return (
    <div className="shrink-0">
      <Popover
        className={isBlocked ? 'text-red-800' : 'text-amber-900'}
        label={
          <>
            <Icon name={isBlocked ? 'blocked' : 'alert'} />
            {isBlocked
              ? t('map.missing', { count: blockers.length })
              : t('map.toCheck', { count: warnings.length })}
          </>
        }
      >
        <IssueList title={t('map.missing.hint')} issues={blockers} />
        <IssueList title={t('map.toCheck.hint')} issues={warnings} />
      </Popover>
    </div>
  );
}

function IssueList({ title, issues }: { title: string; issues: SendIssue[] }) {
  const describe = useIssueText();
  const goToPart = useGoToPart();
  if (issues.length === 0) return null;
  return (
    <>
      <p className="px-2.5 pt-1.5 pb-1 text-xs text-stone-600">{title}</p>
      <ul>
        {issues.map((issue, index) => (
          <li key={index}>
            <button
              type="button"
              className="flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left wrap-anywhere text-stone-800 hover:bg-paper"
              onClick={() => {
                goToPart(partOf(issue));
              }}
            >
              <Icon
                name={typeof issue === 'string' ? 'blocked' : 'alert'}
                className={`mt-0.5 ${typeof issue === 'string' ? 'text-red-700' : 'text-amber-700'}`}
              />
              <span>{describe(issue)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
