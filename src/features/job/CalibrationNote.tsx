/** INTERNAL. What the finished jobs say about the estimates. Changes nothing by itself. */
import { useMemo } from 'react';
import { computeCalibration, MIN_JOBS, type Calibration } from '../../domain/scorecard';
import type { I18n } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Icon } from '../../ui/Icon';
import { useWorkspace } from '../workspace';

/** Only for components that are not rendered while costs are hidden. */
export function useCalibration(): Calibration {
  const quotes = useWorkspace((state) => state.quotes);
  const jobs = useWorkspace((state) => state.jobs);
  const workdayMilli = useWorkspace((state) => state.settings.workdayMilli);
  return useMemo(
    () => computeCalibration(quotes, jobs, workdayMilli),
    [quotes, jobs, workdayMilli],
  );
}

/** `null` as long as no job was completed. */
export function calibrationText(
  { jobs: { length: count }, medianBps, isNotable }: Calibration,
  { t, formatRate }: I18n,
): string | null {
  if (count === 0) return null;
  if (medianBps === null) return t('calibration.progress', { count, min: MIN_JOBS });
  const rate = formatRate(Math.abs(medianBps));
  if (!isNotable) return t('calibration.fine', { count, rate });
  return t(medianBps > 0 ? 'calibration.longer' : 'calibration.shorter', { count, rate });
}

/** For new quotes. Says nothing when the estimates are good. */
export function CalibrationNote() {
  const i18n = useI18n();
  const calibration = useCalibration();
  if (calibration.medianBps !== null && !calibration.isNotable) return null;
  const text = calibrationText(calibration, i18n);
  if (text === null) return null;
  return (
    <p className="mb-4 flex items-start gap-1.5 text-xs text-amber-950">
      <Icon name="chart" className="size-3.5" />
      {text}
    </p>
  );
}
