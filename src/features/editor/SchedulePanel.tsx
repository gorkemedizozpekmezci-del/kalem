import { useState } from 'react';
import { addMilestone, moveMilestone, updateMilestone, type Direction } from '../../domain/editing';
import { filledOptionalParts } from '../../domain/optional-parts';
import { LIMITS, type Milestone, type Quote } from '../../domain/quote';
import { computeTimeline } from '../../domain/schedule';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { CheckboxField, DateField, NumberField, TextAreaField, TextField } from '../../ui/fields';
import { Editable, OptionalPanel, RowActions } from './parts';
import type { Edit } from './session';

interface SchedulePanelProps {
  quote: Quote;
  edit: Edit;
  onRemoveMilestone: (id: string) => void;
}

export function SchedulePanel({ quote, edit, onRemoveMilestone }: SchedulePanelProps) {
  const { t, formatDate } = useI18n();
  const [addedId, setAddedId] = useState<string | null>(null);
  const { schedule } = quote;
  const timeline = new Map(computeTimeline(schedule).milestones.map((m) => [m.milestoneId, m]));

  const updateSchedule = (patch: Partial<Quote['schedule']>) => {
    edit((q) => ({ ...q, schedule: { ...q.schedule, ...patch } }));
  };
  const describe = (id: string): string => {
    const placed = timeline.get(id);
    if (!placed) return '';
    const days = t('editor.milestone.days', { start: placed.startDay, end: placed.endDay });
    return placed.startDate === null || placed.endDate === null
      ? days
      : `${days} · ${formatDate(placed.startDate)} – ${formatDate(placed.endDate)}`;
  };

  const add = () => {
    const id = crypto.randomUUID();
    edit((q) => addMilestone(q, id));
    setAddedId(id);
  };

  return (
    <OptionalPanel
      part="schedule"
      title={t('editor.schedule')}
      hint={t('editor.schedule.hint')}
      isFilled={filledOptionalParts(quote).schedule}
      onAdd={add}
    >
      <Editable>
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <DateField
            label={t('editor.schedule.start')}
            hint={schedule.startDate === null ? t('editor.schedule.start.hint') : undefined}
            value={schedule.startDate}
            clearable
            onChange={(startDate) => {
              updateSchedule({ startDate });
            }}
          />
          <div className="sm:pt-5">
            <CheckboxField
              label={t('editor.schedule.skipWeekends')}
              checked={schedule.skipWeekends}
              onChange={(skipWeekends) => {
                updateSchedule({ skipWeekends });
              }}
            />
          </div>
        </div>
        <ul className="mt-4 grid gap-3">
          {schedule.milestones.map((milestone, index) => {
            const update = (patch: Partial<Milestone>, coalesceKey: string) => {
              edit(
                (q) => updateMilestone(q, milestone.id, patch),
                `${milestone.id}.${coalesceKey}`,
              );
            };
            return (
              <li key={milestone.id} className="rounded-md border border-stone-200 p-3">
                <div className="flex items-end gap-2">
                  <TextField
                    className="flex-1"
                    label={t('editor.milestone.title')}
                    value={milestone.title}
                    autoFocus={milestone.id === addedId}
                    onChange={(title) => {
                      update({ title }, 'title');
                    }}
                  />
                  <RowActions
                    id={milestone.id}
                    name={milestone.title || t('editor.milestone.untitled')}
                    canMoveUp={index > 0}
                    canMoveDown={index < schedule.milestones.length - 1}
                    onMove={(direction: Direction) => {
                      edit((q) => moveMilestone(q, milestone.id, direction));
                    }}
                    onRemove={() => {
                      onRemoveMilestone(milestone.id);
                    }}
                  />
                </div>
                <div className="mt-3 grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
                  <NumberField
                    label={t('editor.milestone.start')}
                    value={milestone.startOffsetDays + 1}
                    digits={0}
                    min={1}
                    max={LIMITS.scheduleDays + 1}
                    onChange={(day) => {
                      update({ startOffsetDays: day - 1 }, 'start');
                    }}
                  />
                  <NumberField
                    label={t('editor.milestone.duration')}
                    value={milestone.durationDays}
                    digits={0}
                    min={1}
                    max={LIMITS.scheduleDays}
                    onChange={(durationDays) => {
                      update({ durationDays }, 'duration');
                    }}
                  />
                  <p className="col-span-2 text-sm text-stone-700 sm:pt-7">
                    {describe(milestone.id)}
                  </p>
                </div>
                <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
                  <TextAreaField
                    label={t('editor.item.description')}
                    value={milestone.description}
                    onChange={(description) => {
                      update({ description }, 'description');
                    }}
                  />
                  <TextAreaField
                    label={t('editor.milestone.deliverables')}
                    value={milestone.deliverables.join('\n')}
                    onChange={(text) => {
                      const deliverables = text
                        .split('\n')
                        .slice(0, LIMITS.deliverables)
                        .map((line) => line.slice(0, LIMITS.shortText));
                      update({ deliverables: text === '' ? [] : deliverables }, 'deliverables');
                    }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        <Button
          className="editor-only mt-4"
          disabled={schedule.milestones.length >= LIMITS.milestones}
          onClick={add}
        >
          {t('editor.milestone.add')}
        </Button>
      </Editable>
    </OptionalPanel>
  );
}
