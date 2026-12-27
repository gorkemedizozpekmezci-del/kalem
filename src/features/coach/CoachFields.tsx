import { coachRules } from '../../domain/coach';
import type { Settings } from '../../domain/workspace';
import { useI18n } from '../../i18n/useI18n';
import { CheckboxField } from '../../ui/fields';
import { usePrivacy } from '../privacy';
import { withRule } from './useCoach';

interface CoachFieldsProps {
  value: Settings['coach'];
  onChange: (value: Settings['coach']) => void;
}

/** Every rule there is, so that nobody has to wonder where the tips come from. */
export function CoachFields({ value, onChange }: CoachFieldsProps) {
  const { t } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  return (
    <>
      <CheckboxField
        label={t('coach.enabled')}
        checked={value.isEnabled}
        onChange={(isEnabled) => {
          onChange({ ...value, isEnabled });
        }}
      />
      {value.isEnabled && (
        <fieldset className="mt-1">
          <legend className="text-xs font-medium text-stone-700">{t('coach.rules')}</legend>
          <div className="grid gap-x-3 sm:grid-cols-2">
            {coachRules(!isMarginHidden).map((rule) => (
              <CheckboxField
                key={rule}
                label={t(`coach.rule.${rule}`)}
                checked={!value.mutedRules.includes(rule)}
                onChange={(isShown) => {
                  onChange(withRule(value, rule, isShown));
                }}
              />
            ))}
          </div>
        </fieldset>
      )}
    </>
  );
}
