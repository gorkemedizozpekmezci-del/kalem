import { partOfTip, type CoachRule } from '../../domain/coach';
import type { Quote } from '../../domain/quote';
import type { QuotePart } from '../../domain/send-check';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { clearNotice, runAction, showNotice } from '../../ui/notice';
import { Popover } from '../../ui/Popover';
import { useWorkspace, workspace } from '../workspace';
import { useCoach, useTipText, withRule } from './useCoach';

interface CoachPopoverProps {
  quote: Quote;
  today: string;
  onGoTo: (part: QuotePart) => void;
}

/** Quieter than what has to be checked, and gone when there is nothing to say. */
export function CoachPopover({ quote, today, onGoTo }: CoachPopoverProps) {
  const { t } = useI18n();
  const coach = useWorkspace((state) => state.settings.coach);
  const describe = useTipText();
  const tips = useCoach(quote, today);
  if (tips.length === 0) return null;

  const mute = (rule: CoachRule) => {
    runAction(
      t,
      () => workspace.updateSettings({ coach: withRule(coach, rule, false) }),
      () => {
        showNotice('success', t('coach.muted', { rule: t(`coach.rule.${rule}`) }), {
          label: t('common.undo'),
          run: () => {
            clearNotice();
            runAction(t, () => workspace.updateSettings({ coach }));
          },
        });
        // With the last tip, the button that has the focus goes, too.
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) {
            document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
          }
        });
      },
    );
  };

  const name = tips.length === 1 ? t('coach.open.one') : t('coach.open', { count: tips.length });
  return (
    <Popover
      className="text-stone-700 max-sm:px-2!"
      title={t('coach.title')}
      label={
        <>
          <Icon name="bulb" />
          <span className="max-sm:sr-only">{name}</span>
          <span aria-hidden="true" className="sm:hidden">
            {tips.length}
          </span>
        </>
      }
    >
      <p className="px-2.5 pt-1.5 pb-1 text-xs text-stone-600">{t('coach.hint')}</p>
      <ul>
        {tips.map((tip) => (
          <li key={tip.rule} className="flex items-start gap-1">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-start gap-2 rounded-md px-2.5 py-2 text-left wrap-anywhere text-stone-800 hover:bg-paper"
              onClick={() => {
                onGoTo(partOfTip(tip));
              }}
            >
              <Icon name="bulb" className="mt-0.5 text-brand" />
              <span>{describe(tip, quote)}</span>
            </button>
            <Button
              variant="quiet"
              className="px-2!"
              aria-label={t('coach.mute', { rule: t(`coach.rule.${tip.rule}`) })}
              title={t('coach.mute', { rule: t(`coach.rule.${tip.rule}`) })}
              onClick={() => {
                mute(tip.rule);
              }}
            >
              <Icon name="cross" />
            </Button>
          </li>
        ))}
      </ul>
    </Popover>
  );
}
