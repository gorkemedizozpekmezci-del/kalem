import { useEffect, useMemo, useRef, useState } from 'react';
import { packageName } from '../../document/text';
import { toClientQuote } from '../../domain/client-quote';
import { compareQuotes } from '../../domain/comparison';
import { toLocalIsoDate } from '../../domain/dates';
import { isExpired, type QuoteFamily } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import {
  applyReply,
  familyOf,
  matchReply,
  MAX_MESSAGE_LENGTH,
  nextStep,
  readReply,
  type MatchedReply,
  type ReadProblem,
} from '../../domain/reply';
import { isInPackage } from '../../domain/packages';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { TextAreaField } from '../../ui/fields';
import { runAction, showNotice } from '../../ui/notice';
import { ComparisonView } from '../compare/ComparisonView';
import { useWorkspace, workspace } from '../workspace';

interface ReplyDialogProps {
  /** The quote that is open behind the dialog, if any. */
  openQuote?: Quote | undefined;
  onClose: () => void;
  /** The approved quote, or the new draft. */
  onApplied: (quote: Quote) => void;
}

/** Takes the message of a client, says what it means and applies it once the author agrees. */
export function ReplyDialog({ openQuote, onClose, onApplied }: ReplyDialogProps) {
  const { t } = useI18n();
  const quotes = useWorkspace((state) => state.quotes);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState<ReadProblem | 'unknown' | null>(null);
  const [reply, setReply] = useState<MatchedReply | null>(null);
  const family = reply && familyOf(quotes, reply.quoteId);

  const read = () => {
    const found = readReply(message);
    if (typeof found === 'string') {
      setProblem(found);
      return;
    }
    runAction(
      t,
      () => matchReply(found, quotes),
      (matched) => {
        setProblem(matched ? null : 'unknown');
        setReply(matched);
      },
    );
  };

  if (reply && family) {
    return (
      <Result
        reply={reply}
        family={family}
        openQuote={openQuote}
        onBack={() => {
          setReply(null);
        }}
        onClose={onClose}
        onApplied={onApplied}
      />
    );
  }
  return (
    <Dialog
      key="message"
      title={t('reply.title')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={message.trim() === ''} onClick={read}>
            {t('reply.read')}
          </Button>
        </>
      }
    >
      <TextAreaField
        label={t('reply.message')}
        hint={t('reply.message.hint')}
        rows={6}
        // One more than allowed: a text that was cut off without a word would miss its code.
        maxLength={MAX_MESSAGE_LENGTH + 1}
        value={message}
        onChange={(value) => {
          setMessage(value);
          setProblem(null);
        }}
      />
      {problem && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2.5 text-red-900">
          {t(`reply.problem.${problem}`)}
        </p>
      )}
    </Dialog>
  );
}

interface ResultProps extends ReplyDialogProps {
  reply: MatchedReply;
  family: QuoteFamily;
  onBack: () => void;
}

function Result({ reply, family, openQuote, onBack, onClose, onApplied }: ResultProps) {
  const i18n = useI18n();
  const { t, formatDate } = i18n;
  const { current, previous } = family;
  const answered = [current, ...previous].find(({ id }) => id === reply.quoteId) ?? current;
  const number = formatQuoteNumber(answered);
  const step = nextStep(reply, family);
  const now = new Date();
  const today = toLocalIsoDate(now);

  // What will be stored, so that nothing about the new revision comes as a surprise.
  const draft = useMemo(() => {
    if (step !== 'revise') return null;
    const date = new Date();
    const stamp = { id: 'preview', now: date.toISOString(), today: toLocalIsoDate(date) };
    return applyReply(reply, family, stamp);
  }, [reply, family, step]);
  const comparison = useMemo(
    () => draft && compareQuotes(toClientQuote(answered), toClientQuote(draft)),
    [answered, draft],
  );

  const optionTitles = (isWanted: (id: string, isSelected: boolean) => boolean) =>
    answered.sections
      .flatMap((section) => section.items)
      .filter(
        (item) =>
          item.inclusion !== 'included' &&
          isInPackage(item, reply.packageId) &&
          isWanted(item.id, item.inclusion === 'optional-selected'),
      )
      .map(({ title }) => title.trim() || t('doc.untitledItem'))
      .join(', ');
  const added = optionTitles((id, isSelected) => !isSelected && reply.optionIds.includes(id));
  const removed = optionTitles((id, isSelected) => isSelected && !reply.optionIds.includes(id));

  const meaning = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    meaning.current?.focus();
  }, []);

  const canApply = step === 'approve' || step === 'revise';
  const apply = () => {
    runAction(
      t,
      () => workspace.applyReply(reply),
      (quote) => {
        const applied = { number: formatQuoteNumber(quote) };
        onClose();
        showNotice(
          'success',
          t(quote.status === 'approved' ? 'reply.approved' : 'notice.created', applied),
        );
        onApplied(quote);
      },
    );
  };
  const nameOf = (id: string | null) => {
    const index = answered.packages?.tiers.findIndex((tier) => tier.id === id) ?? -1;
    const tier = answered.packages?.tiers[index];
    return tier ? packageName({ position: index + 1, name: tier.name }, i18n) : null;
  };
  const chosenName = nameOf(reply.packageId);
  const meaningOf = () => {
    if (reply.decision === 'change') return t('reply.change');
    if (chosenName === null) {
      return t(reply.isSameChoice ? 'reply.accept' : 'reply.accept.changed');
    }
    return t(reply.isSameChoice ? 'reply.accept.package' : 'reply.accept.package.changed', {
      name: chosenName,
    });
  };
  // By id, as names may be the same.
  const agreedName =
    answered.status === 'approved' && answered.acceptedPackageId !== reply.packageId
      ? nameOf(answered.acceptedPackageId)
      : null;
  const superseded = current.status === 'draft' ? 'reply.superseded.draft' : 'reply.superseded';
  const warnings = [
    ...(openQuote && openQuote.id !== answered.id ? [t('reply.other', { number })] : []),
    ...(step === 'superseded'
      ? [t(superseded, { number, current: formatQuoteNumber(current) })]
      : []),
    ...(canApply && agreedName !== null ? [t('reply.package.other', { name: agreedName })] : []),
    ...(canApply && isExpired(current, today)
      ? [t('reply.late', { date: formatDate(current.validUntil) })]
      : []),
  ];

  return (
    <Dialog
      key="result"
      title={t('reply.title')}
      size={comparison ? 'wide' : 'normal'}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onBack}>{t('reply.back')}</Button>
          {canApply ? (
            <Button
              icon={step === 'approve' ? 'check' : 'revision'}
              variant="primary"
              onClick={apply}
            >
              {step === 'approve'
                ? t('detail.markAs.approved')
                : t('reply.revise', { number: draft ? formatQuoteNumber(draft) : '' })}
            </Button>
          ) : (
            <Button variant="primary" onClick={onClose}>
              {t('common.close')}
            </Button>
          )}
        </>
      }
    >
      <p className="font-medium break-words text-stone-900">
        <span className="tabular-nums">{number}</span> · {answered.title || t('quotes.untitled')}
      </p>
      <p
        ref={meaning}
        tabIndex={-1}
        className="mt-1 text-base font-semibold break-words text-stone-900 outline-none"
      >
        {meaningOf()}
      </p>
      {reply.decision === 'change' && chosenName !== null && (
        <p className="mt-1 break-words">{t('reply.package', { name: chosenName })}</p>
      )}
      {added && <p className="mt-1 break-words">{t('reply.added', { titles: added })}</p>}
      {removed && <p className="mt-1 break-words">{t('reply.removed', { titles: removed })}</p>}
      {warnings.map((warning) => (
        <p key={warning} className="mt-3 rounded-md bg-amber-100 px-3 py-2.5 text-amber-950">
          {warning}
        </p>
      ))}
      {step === 'done' && <p className="mt-3">{t('reply.done')}</p>}
      {canApply && <p className="mt-3">{t('reply.identity')}</p>}
      {draft && comparison && (
        <>
          <p className="mt-1">{t('reply.revise.body')}</p>
          <div className="mt-4 text-stone-900">
            <ComparisonView comparison={comparison} names={[number, formatQuoteNumber(draft)]} />
          </div>
        </>
      )}
    </Dialog>
  );
}
