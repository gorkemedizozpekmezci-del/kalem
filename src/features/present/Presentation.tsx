/** What the author shows a client on a shared screen. Drawn from a `ClientQuote` and nothing else. */
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { calculate, initialTier, totalRows } from '../../client-html/choice';
import { toFileData } from '../../client-html/file';
import { isOfferedIn, offeredLines, scopeSections } from '../../client-html/offer';
import { readableAccent } from '../../document/color';
import { bankRows, formatDue, formatPeriod, isFilled } from '../../document/text';
import type { ClientLine, ClientQuote } from '../../domain/client-quote';
import type { ClientChoice } from '../../domain/editing';
import { createI18n } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog, DialogFailure, useModal } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { useFullscreen } from './useFullscreen';

interface PresentationProps {
  quote: ClientQuote;
  /** What to do with another choice; `null` if it cannot be used. */
  apply: { label: string; run: (choice: ClientChoice) => void } | null;
  onClose: () => void;
}

/** Speaks the language of the quote; only the controls are in the language of the app. */
export function Presentation({ quote, apply, onClose }: PresentationProps) {
  const { t: say, language } = useI18n();
  const i18n = useMemo(() => createI18n(quote.language), [quote.language]);
  const { t, formatDate, formatMoney, formatQuantity, formatRate } = i18n;
  const { sender, client, brand, timeline } = quote;
  const { props, failure } = useModal(onClose, { coversPage: true });
  // After the dialog, which has to be open by then.
  const { ref: screen, isFullscreen, toggle: toggleFullscreen } = useFullscreen<HTMLDivElement>();
  const titleId = useId();
  const optionsNoteId = useId();
  const packagesNoteId = useId();

  const data = useMemo(() => toFileData(quote, i18n), [quote, i18n]);
  const { packages } = quote;
  const [tier, setTier] = useState(() => initialTier(data));
  const lines = offeredLines(quote);
  // An option of another package stays ticked for when the client goes back, but does not count.
  const allOptions = lines.filter(({ isOptional }) => isOptional);
  const options = allOptions.filter((entry) => isOfferedIn(entry, tier));
  const others = lines.filter((entry) => !isOfferedIn(entry, tier));
  const initialIds = allOptions.filter(({ isSelected }) => isSelected).map(({ line }) => line.id);
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(() => new Set(initialIds));
  const [isLeaving, setIsLeaving] = useState(false);
  const isChanged =
    tier !== initialTier(data) ||
    options.some(({ line, isSelected }) => chosenIds.has(line.id) !== isSelected);
  const chosen = new Set(
    allOptions.filter(({ line }) => chosenIds.has(line.id)).map(({ index }) => index),
  );
  const outcome = calculate(data, chosen, tier);
  const rows = totalRows(data, outcome, tier);
  const payable = rows.at(-1);

  const sections = scopeSections(lines.filter((entry) => isOfferedIn(entry, tier)));
  const names = data.packages?.names ?? [];
  const chosenName = tier === null ? undefined : names[tier];
  const money = (amount: number) => formatMoney(amount, quote.currency);
  const titleOf = (line: ClientLine) => (isFilled(line.title) ? line.title : t('doc.untitledItem'));
  const factsOf = (line: ClientLine) => (
    <p className="text-base text-stone-600">
      {formatQuantity(line.quantityMilli, line.unit)} × {money(line.unitPrice)}
      {line.discount > 0 &&
        ` · ${
          line.discountRateBps === null
            ? t('doc.discount')
            : t('doc.discountRate', { rate: formatRate(line.discountRateBps) })
        }`}
    </p>
  );
  const senderName = sender.company || sender.name;
  const clientName = client.company || client.name;

  const toggle = (id: string) => {
    const next = new Set(chosenIds);
    if (!next.delete(id)) next.add(id);
    setChosenIds(next);
  };
  const close = () => {
    if (isChanged) setIsLeaving(true);
    else onClose();
  };
  const applyButton = isChanged && apply && (
    <Button
      variant="primary"
      onClick={() => {
        apply.run({
          packageId: packages?.tiers[tier ?? 0]?.id ?? null,
          optionIds: options.map(({ line }) => line.id).filter((id) => chosenIds.has(id)),
        });
      }}
    >
      {apply.label}
    </Button>
  );

  return (
    <>
      <dialog
        {...props}
        aria-labelledby={titleId}
        onCancel={(event) => {
          if (!isChanged) return;
          event.preventDefault();
          setIsLeaving(true);
        }}
        className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-white p-0 text-left text-stone-900"
        style={{ '--accent': readableAccent(brand.accentColor) } as CSSProperties}
      >
        <div ref={screen} className="h-full bg-white">
          {/*
           * Reachable by keyboard, because there may be nothing else in it to focus. The bar at the
           * bottom is part of it, so that the wheel also works there. What can have the focus above it
           * has a scroll margin, because a padding here would scroll for the buttons in the bar too.
           */}
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={titleId}
            lang={quote.language}
            className="flex h-full flex-col overflow-y-auto overscroll-contain -outline-offset-2"
          >
            <div className="shrink-0 grow px-5 py-6 sm:px-10 sm:py-10">
              <div className="mx-auto max-w-5xl text-lg wrap-anywhere">
                <header className="border-b-4 border-(--accent) pb-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    {brand.logoDataUrl === null ? (
                      <p className="font-bold text-(--accent)">{senderName}</p>
                    ) : (
                      <img src={brand.logoDataUrl} alt={senderName} className="max-h-16 max-w-60" />
                    )}
                    {quote.isDraft && (
                      <p className="rounded-md border-2 border-amber-800 px-2 text-base font-semibold text-amber-900">
                        {t('doc.draft')}
                      </p>
                    )}
                  </div>
                  <h2 id={titleId} className="mt-6 text-3xl font-bold sm:text-5xl sm:leading-tight">
                    {data.title}
                  </h2>
                  <p className="mt-3 text-stone-600">
                    {[
                      clientName,
                      data.number,
                      `${t('doc.validUntil')}: ${formatDate(quote.validUntil)}`,
                    ]
                      .filter(isFilled)
                      .join(' · ')}
                  </p>
                </header>

                {packages && (
                  <Part
                    title={t('doc.packages')}
                    note={t('file.packages.note')}
                    noteId={packagesNoteId}
                  >
                    <div
                      role="radiogroup"
                      aria-labelledby={packagesNoteId}
                      className="mt-4 grid items-stretch gap-3 md:auto-cols-fr md:grid-flow-col"
                    >
                      {packages.tiers.map((option, index) => (
                        <label
                          key={option.id}
                          className="flex cursor-pointer items-start gap-3 rounded-lg border-2 border-stone-300 p-4 has-checked:border-(--accent)"
                        >
                          <input
                            type="radio"
                            name={packagesNoteId}
                            className="mt-1 size-5 shrink-0 scroll-mb-40 accent-(--accent)"
                            checked={index === tier}
                            onChange={() => {
                              setTier(index);
                            }}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold">{names[index]}</span>
                            {option.isRecommended && (
                              <span className="block text-base font-semibold text-(--accent)">
                                {t('doc.package.recommended')}
                              </span>
                            )}
                            {isFilled(option.description) && (
                              <span className="block text-base whitespace-pre-wrap text-stone-700">
                                {option.description.trimEnd()}
                              </span>
                            )}
                            <span className="mt-1 block text-xl font-bold tabular-nums">
                              {money(calculate(data, chosen, index).payable)}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </Part>
                )}

                {sections.length > 0 && (
                  <Part
                    title={
                      chosenName === undefined
                        ? t('doc.items')
                        : t('doc.items.package', { name: chosenName })
                    }
                    note={t('file.exclTax')}
                  >
                    {sections.map((section) => (
                      <div key={section.id} className="mt-5">
                        {isFilled(section.title) && (
                          <h4 className="font-semibold text-stone-700">{section.title}</h4>
                        )}
                        <ul className="divide-y divide-stone-200">
                          {section.lines.map(({ line }) => (
                            <li key={line.id} className="py-3">
                              <Row label={titleOf(line)} value={money(line.net)} />
                              {factsOf(line)}
                              <Text>{line.description}</Text>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </Part>
                )}

                {options.length > 0 && (
                  <Part
                    title={t('doc.optional')}
                    note={t('present.options.note')}
                    noteId={optionsNoteId}
                  >
                    <ul className="mt-4 grid gap-3" aria-describedby={optionsNoteId}>
                      {options.map(({ line }) => (
                        <li
                          key={line.id}
                          className="rounded-lg border-2 border-stone-300 has-checked:border-(--accent)"
                        >
                          <label className="flex cursor-pointer items-start gap-4 p-4">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-6 shrink-0 scroll-mb-40 accent-(--accent)"
                              checked={chosenIds.has(line.id)}
                              onChange={() => {
                                toggle(line.id);
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <Row label={titleOf(line)} value={money(line.net)} />
                              {factsOf(line)}
                              <Text>{line.description}</Text>
                            </div>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </Part>
                )}

                {others.length > 0 && (
                  <Part title={t('file.others')} note={t('file.others.note')}>
                    <ul className="mt-2 divide-y divide-stone-200">
                      {others.map(({ line, tiers, isOptional }) => (
                        <li key={line.id} className="py-3">
                          <Row label={titleOf(line)} value={money(line.net)} />
                          <p className="text-base text-stone-600">
                            {tiers?.map((index) => names[index]).join(', ')}
                            {isOptional && ` · ${t('doc.package.optional')}`}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </Part>
                )}

                {timeline.milestones.length > 0 && (
                  <Part
                    title={t('doc.timeline')}
                    note={timeline.skipWeekends ? t('doc.timeline.workingDays') : undefined}
                  >
                    <ol className="mt-2 divide-y divide-stone-200">
                      {timeline.milestones.map((milestone) => (
                        <li key={milestone.id} className="py-3">
                          <Row
                            label={
                              isFilled(milestone.title)
                                ? milestone.title
                                : t('doc.untitledMilestone')
                            }
                            value={formatPeriod(milestone, i18n)}
                          />
                          <Text>{milestone.description}</Text>
                          {milestone.deliverables.length > 0 && (
                            <ul className="mt-1 list-disc pl-6 text-base text-stone-600">
                              {milestone.deliverables.map((deliverable, index) => (
                                <li key={index}>{deliverable}</li>
                              ))}
                            </ul>
                          )}
                        </li>
                      ))}
                    </ol>
                  </Part>
                )}

                {data.lines.length > 0 && (
                  <Part title={t('file.totals')}>
                    <dl className="mt-2">
                      {rows.map(({ label, value }) => (
                        <div
                          key={label}
                          className="flex flex-wrap justify-between gap-x-6 py-1.5 last:mt-1 last:border-t-2 last:border-(--accent) last:pt-3 last:text-2xl last:font-bold last:text-(--accent)"
                        >
                          <dt>{label}</dt>
                          <dd className="ml-auto tabular-nums">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </Part>
                )}

                {quote.paymentStages.length > 0 && (
                  <Part title={t('doc.payment')}>
                    <ul className="mt-2 divide-y divide-stone-200">
                      {quote.paymentStages.map((stage, index) => (
                        <li key={stage.id} className="py-3">
                          <Row
                            label={
                              isFilled(stage.label)
                                ? stage.label
                                : t('doc.stage', { number: index + 1 })
                            }
                            value={money(outcome.payments[index] ?? 0)}
                          />
                          <p className="text-base text-stone-600">
                            {formatRate(stage.shareBps)} · {formatDue(stage.due, i18n)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </Part>
                )}

                {quote.bank && (
                  <Part title={t('doc.bank')}>
                    <dl className="mt-2 grid gap-2">
                      {bankRows(quote.bank, i18n).map(([label, value]) => (
                        <div key={label}>
                          <dt className="text-base text-stone-600">{label}</dt>
                          <dd className="font-semibold">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </Part>
                )}

                {isFilled(quote.notes) && (
                  <Part title={t('doc.notes')}>
                    <Text>{quote.notes}</Text>
                  </Part>
                )}
                {isFilled(quote.terms) && (
                  <Part title={t('doc.terms')}>
                    <Text>{quote.terms}</Text>
                  </Part>
                )}
              </div>
            </div>
            <div lang={language} className="sticky bottom-0 shrink-0 bg-white">
              <DialogFailure text={failure} />
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-stone-300 px-5 py-3 sm:px-10">
                {payable && (
                  <p
                    role="status"
                    lang={quote.language}
                    className="flex flex-wrap items-baseline gap-x-3"
                  >
                    <span className="min-w-0">
                      {chosenName !== undefined && `${chosenName} · `}
                      {payable.label}
                    </span>{' '}
                    <strong className="text-2xl text-(--accent) tabular-nums sm:text-3xl">
                      {payable.value}
                    </strong>
                  </p>
                )}
                <div className="ml-auto flex flex-wrap justify-end gap-2">
                  {isChanged && (
                    <Button
                      variant="quiet"
                      onClick={() => {
                        setChosenIds(new Set(initialIds));
                        setTier(initialTier(data));
                      }}
                    >
                      {say('present.reset')}
                    </Button>
                  )}
                  {applyButton}
                  {document.fullscreenEnabled && (
                    <Button onClick={toggleFullscreen}>
                      {say(isFullscreen ? 'present.fullscreen.exit' : 'present.fullscreen')}
                    </Button>
                  )}
                  <Button
                    aria-label={say('present.close')}
                    title={say('present.close')}
                    onClick={close}
                  >
                    <Icon name="cross" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </dialog>
      {isLeaving && (
        <Dialog
          title={say('present.leave')}
          onClose={() => {
            setIsLeaving(false);
          }}
          actions={
            <>
              <Button
                onClick={() => {
                  setIsLeaving(false);
                }}
              >
                {say('present.leave.back')}
              </Button>
              <Button onClick={onClose}>{say('present.leave.close')}</Button>
              {applyButton}
            </>
          }
        >
          <p>{say(apply ? 'present.leave.body' : 'present.leave.superseded')}</p>
        </Dialog>
      )}
    </>
  );
}

interface PartProps {
  title: string;
  note?: string | undefined;
  noteId?: string;
  children: ReactNode;
}

function Part({ title, note, noteId, children }: PartProps) {
  return (
    <section className="mt-10">
      <h3 className="text-2xl font-bold">{title}</h3>
      {note !== undefined && (
        <p id={noteId} className="mt-1 text-base text-stone-600">
          {note}
        </p>
      )}
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex flex-wrap justify-between gap-x-6 font-semibold">
      <span className="min-w-0">{label}</span>
      <span className="ml-auto text-right tabular-nums">{value}</span>
    </p>
  );
}

function Text({ children }: { children: string }) {
  return (
    isFilled(children) && (
      <p className="mt-1 text-base whitespace-pre-wrap text-stone-700">{children.trimEnd()}</p>
    )
  );
}
