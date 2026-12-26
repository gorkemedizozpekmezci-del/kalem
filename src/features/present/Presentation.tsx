/** What the author shows a client on a shared screen. Drawn from a `ClientQuote` and nothing else. */
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { calculate, totalRows } from '../../client-html/choice';
import { optionsOf, toFileData } from '../../client-html/file';
import { readableAccent } from '../../document/color';
import { formatDue, formatPeriod, isFilled } from '../../document/text';
import type { ClientLine, ClientQuote } from '../../domain/client-quote';
import { createI18n } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog, DialogFailure, useModal } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { useFullscreen } from './useFullscreen';

interface PresentationProps {
  quote: ClientQuote;
  /** What to do with another choice of optional lines; `null` if it cannot be used. */
  apply: { label: string; run: (chosenIds: string[]) => void } | null;
  onClose: () => void;
}

/** Speaks the language of the quote; only the controls are in the language of the app. */
export function Presentation({ quote, apply, onClose }: PresentationProps) {
  const { t: say, language } = useI18n();
  const i18n = useMemo(() => createI18n(quote.language), [quote.language]);
  const { t, formatDate, formatMoney, formatQuantity, formatRate } = i18n;
  const { sender, client, brand, timeline } = quote;
  const { props, failure } = useModal(onClose);
  // After the dialog, which has to be open by then.
  const { ref: screen, isFullscreen, toggle: toggleFullscreen } = useFullscreen<HTMLDivElement>();
  const titleId = useId();
  const optionsNoteId = useId();

  const data = useMemo(() => toFileData(quote, i18n), [quote, i18n]);
  const options = optionsOf(quote);
  const initialIds = options.filter(({ isSelected }) => isSelected).map(({ line }) => line.id);
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(() => new Set(initialIds));
  const [isLeaving, setIsLeaving] = useState(false);
  const isChanged = options.some(({ line, isSelected }) => chosenIds.has(line.id) !== isSelected);
  const outcome = calculate(
    data,
    new Set(options.filter(({ line }) => chosenIds.has(line.id)).map(({ index }) => index)),
  );
  const rows = totalRows(data, outcome);
  const payable = rows.at(-1);

  const optionIds = new Set(options.map(({ line }) => line.id));
  const sections = quote.sections
    .map(({ lines, ...section }) => ({
      ...section,
      lines: lines.filter(({ id }) => !optionIds.has(id)),
    }))
    .filter(({ lines }) => lines.length > 0);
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
        apply.run([...chosenIds]);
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
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-white p-0 text-left text-stone-900"
        style={{ '--accent': readableAccent(brand.accentColor) } as CSSProperties}
      >
        <div ref={screen} className="flex h-full flex-col bg-white">
          {/* Reachable by keyboard, because there may be nothing else in it to focus. */}
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={titleId}
            lang={quote.language}
            className="min-h-0 flex-1 overflow-y-auto px-5 py-6 -outline-offset-2 sm:px-10 sm:py-10"
          >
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

              {sections.length > 0 && (
                <Part title={t('doc.items')} note={t('file.exclTax')}>
                  {sections.map((section) => (
                    <div key={section.id} className="mt-5">
                      {isFilled(section.title) && (
                        <h4 className="font-semibold text-stone-700">{section.title}</h4>
                      )}
                      <ul className="divide-y divide-stone-200">
                        {section.lines.map((line) => (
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
                            className="mt-0.5 size-6 shrink-0 accent-(--accent)"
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
                            isFilled(milestone.title) ? milestone.title : t('doc.untitledMilestone')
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

          <DialogFailure text={failure} />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-stone-300 bg-white px-5 py-3 sm:px-10">
            {payable && (
              <p
                role="status"
                lang={quote.language}
                className="flex flex-wrap items-baseline gap-x-3"
              >
                <span>{payable.label}</span>{' '}
                <strong className="text-2xl text-(--accent) tabular-nums sm:text-3xl">
                  {payable.value}
                </strong>
              </p>
            )}
            <div lang={language} className="ml-auto flex flex-wrap justify-end gap-2">
              {isChanged && (
                <Button
                  variant="quiet"
                  onClick={() => {
                    setChosenIds(new Set(initialIds));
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
