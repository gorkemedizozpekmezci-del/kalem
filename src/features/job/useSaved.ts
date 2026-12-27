import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { runAction } from '../../ui/notice';

/**
 * A stored value that is saved with every change. Shows what was typed while that is still being
 * saved, as the field would otherwise jump back for a moment, and the stored value if it failed.
 */
export function useSaved<T>(stored: T, save: (value: T) => Promise<void>) {
  const { t } = useI18n();
  const [pending, setPending] = useState<{ value: T } | null>(null);
  const change = (value: T) => {
    const mine = { value };
    setPending(mine);
    runAction(t, () =>
      save(value).finally(() => {
        // Something newer may have been typed by now.
        setPending((current) => (current === mine ? null : current));
      }),
    );
  };
  return [pending ? pending.value : stored, change] as const;
}
