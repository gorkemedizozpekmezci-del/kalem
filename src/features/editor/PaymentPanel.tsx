import { useState } from 'react';
import { addStage, moveStage, removeStage, updateStage } from '../../domain/editing';
import { computePaymentPlan } from '../../domain/payment-plan';
import { LIMITS, type PaymentStage, type Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { DateField, NumberField, SelectField, TextField } from '../../ui/fields';
import { Editable, Panel, RowActions } from './parts';
import type { Edit } from './session';

const MILESTONE_PREFIX = 'milestone:';

interface PaymentPanelProps {
  quote: Quote;
  payable: number;
  edit: Edit;
}

export function PaymentPanel({ quote, payable, edit }: PaymentPanelProps) {
  const { t, formatMoney, formatRate } = useI18n();
  const [addedId, setAddedId] = useState<string | null>(null);
  const plan = computePaymentPlan(quote.paymentStages, payable);
  const amounts = new Map(plan.stages.map((stage) => [stage.stageId, stage.amount]));

  const dueOptions: [string, string][] = [
    ['acceptance', t('editor.stage.due.acceptance')],
    ['date', t('editor.stage.due.date')],
    ...quote.schedule.milestones.map((milestone): [string, string] => [
      `${MILESTONE_PREFIX}${milestone.id}`,
      t('editor.stage.due.milestone', {
        title: milestone.title || t('editor.milestone.untitled'),
      }),
    ]),
  ];
  const toDue = (option: string): PaymentStage['due'] => {
    if (option.startsWith(MILESTONE_PREFIX)) {
      return { kind: 'milestone', milestoneId: option.slice(MILESTONE_PREFIX.length) };
    }
    return option === 'date' ? { kind: 'date', date: quote.validUntil } : { kind: 'acceptance' };
  };

  return (
    <Panel title={t('editor.payment')}>
      <Editable>
        {quote.paymentStages.length === 0 && (
          <p className="text-sm text-slate-700">{t('editor.payment.empty')}</p>
        )}
        <ul className="grid gap-3">
          {quote.paymentStages.map((stage, index) => {
            const update = (patch: Partial<PaymentStage>, coalesceKey?: string) => {
              edit(
                (q) => updateStage(q, stage.id, patch),
                coalesceKey && `${stage.id}.${coalesceKey}`,
              );
            };
            return (
              <li key={stage.id} className="rounded-md border border-slate-200 p-3">
                <div className="flex items-end gap-2">
                  <TextField
                    className="flex-1"
                    label={t('editor.stage.label')}
                    value={stage.label}
                    autoFocus={stage.id === addedId}
                    onChange={(label) => {
                      update({ label }, 'label');
                    }}
                  />
                  <RowActions
                    id={stage.id}
                    name={stage.label || t('editor.stage.label')}
                    canMoveUp={index > 0}
                    canMoveDown={index < quote.paymentStages.length - 1}
                    onMove={(direction) => {
                      edit((q) => moveStage(q, stage.id, direction));
                    }}
                    onRemove={() => {
                      edit((q) => removeStage(q, stage.id));
                    }}
                  />
                </div>
                <div className="mt-3 grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
                  <NumberField
                    label={t('editor.stage.share')}
                    value={stage.shareBps}
                    digits={2}
                    max={10_000}
                    onChange={(shareBps) => {
                      update({ shareBps }, 'share');
                    }}
                  />
                  <SelectField
                    label={t('editor.stage.due')}
                    value={
                      stage.due.kind === 'milestone'
                        ? `${MILESTONE_PREFIX}${stage.due.milestoneId}`
                        : stage.due.kind
                    }
                    options={dueOptions}
                    onChange={(option) => {
                      update({ due: toDue(option) });
                    }}
                  />
                  {stage.due.kind === 'date' && (
                    <DateField
                      label={t('editor.stage.date')}
                      value={stage.due.date}
                      onChange={(date) => {
                        if (date !== null) update({ due: { kind: 'date', date } }, 'date');
                      }}
                    />
                  )}
                  <p className="col-start-2 text-right text-sm text-slate-700 sm:col-start-4 sm:pt-7">
                    <span className="sr-only">{t('editor.stage.amount')}: </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatMoney(amounts.get(stage.id) ?? 0, quote.currency)}
                    </span>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <Button
            className="editor-only"
            disabled={quote.paymentStages.length >= LIMITS.paymentStages}
            onClick={() => {
              const id = crypto.randomUUID();
              edit((q) => addStage(q, id));
              setAddedId(id);
            }}
          >
            {t('editor.stage.add')}
          </Button>
          {quote.paymentStages.length > 0 && (
            <p
              className={`text-sm ${plan.unassignedBps === 0 ? 'text-slate-700' : 'font-medium text-amber-900'}`}
            >
              {plan.unassignedBps === 0
                ? t('editor.payment.balanced')
                : t(plan.unassignedBps > 0 ? 'editor.payment.missing' : 'editor.payment.excess', {
                    share: formatRate(Math.abs(plan.unassignedBps)),
                  })}
            </p>
          )}
        </div>
      </Editable>
    </Panel>
  );
}
