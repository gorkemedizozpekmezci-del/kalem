import type { QuoteStatus } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import type { IconName } from '../../ui/Icon';

/** For the buttons that move a quote to a status. */
export const STATUS_ICONS: Record<QuoteStatus, IconName> = {
  draft: 'pencil',
  sent: 'lock',
  approved: 'check',
  rejected: 'cross',
};

const COLORS: Record<QuoteStatus | 'expired', string> = {
  draft: 'bg-stone-200 text-stone-800',
  sent: 'bg-sky-100 text-sky-900',
  approved: 'bg-emerald-100 text-emerald-900',
  rejected: 'bg-red-100 text-red-900',
  expired: 'bg-amber-100 text-amber-900',
};

function Badge({ kind }: { kind: QuoteStatus | 'expired' }) {
  const { t } = useI18n();
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${COLORS[kind]}`}
    >
      {t(`status.${kind}`)}
    </span>
  );
}

export function StatusBadge({ status, expired }: { status: QuoteStatus; expired: boolean }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge kind={status} />
      {expired && <Badge kind="expired" />}
    </span>
  );
}
