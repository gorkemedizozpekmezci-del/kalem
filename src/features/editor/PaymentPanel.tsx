import { use, useState } from 'react';
import { accountFor, formatIban, isSameAccount, isValidIban } from '../../domain/bank';
import { addStage, moveStage, removeStage, updateStage } from '../../domain/editing';
import { filledOptionalParts } from '../../domain/optional-parts';
import { computePaymentPlan } from '../../domain/payment-plan';
import { LIMITS, type PaymentStage, type Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { CheckboxField, DateField, NumberField, SelectField, TextField } from '../../ui/fields';
import { SettingsDialog } from '../settings/SettingsDialog';
import { useWorkspace } from '../workspace';
import { Editable, OptionalPanel, ReadOnlyContext, RowActions } from './parts';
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

  const add = () => {
    const id = crypto.randomUUID();
    edit((q) => addStage(q, id));
    setAddedId(id);
  };

  return (
    <OptionalPanel
      part="payment"
      title={t('editor.payment')}
      hint={t('editor.payment.hint')}
      isFilled={filledOptionalParts(quote).payment}
      onAdd={add}
    >
      <Editable>
        {quote.paymentStages.length === 0 && (
          <p className="text-sm text-stone-700">{t('editor.payment.hint')}</p>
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
              <li key={stage.id} className="rounded-md border border-stone-200 p-3">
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
                  <p className="col-start-2 text-right text-sm text-stone-700 sm:col-start-4 sm:pt-7">
                    <span className="sr-only">{t('editor.stage.amount')}: </span>
                    <span className="font-semibold text-stone-900 tabular-nums">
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
            onClick={add}
          >
            {t('editor.stage.add')}
          </Button>
          {quote.paymentStages.length > 0 && (
            <p
              className={`text-sm ${plan.unassignedBps === 0 ? 'text-stone-700' : 'font-medium text-amber-900'}`}
            >
              {plan.unassignedBps === 0
                ? t('editor.payment.balanced')
                : t(plan.unassignedBps > 0 ? 'editor.payment.missing' : 'editor.payment.excess', {
                    share: formatRate(Math.abs(plan.unassignedBps)),
                  })}
            </p>
          )}
        </div>
        <BankChoice quote={quote} edit={edit} />
      </Editable>
    </OptionalPanel>
  );
}

/** Copies the account from the profile, as the quote does with everything about the sender. */
function BankChoice({ quote, edit }: { quote: Quote; edit: Edit }) {
  const { t } = useI18n();
  const isReadOnly = use(ReadOnlyContext);
  const profile = useWorkspace((state) => state.settings.profile);
  const [isSettingUp, setIsSettingUp] = useState(false);
  const account = accountFor(profile, quote.currency);
  const { bank } = quote;
  const isOutdated = !isReadOnly && bank && account && !isSameAccount(bank, account);
  return (
    <div className="mt-4 border-t border-stone-200 pt-3 text-sm">
      {bank || account ? (
        <CheckboxField
          label={t('editor.bank')}
          checked={bank !== null}
          onChange={(isShown) => {
            edit((q) => ({ ...q, bank: isShown ? account : null }));
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 basis-56 text-stone-700">
            {t(isReadOnly ? 'editor.bank.none' : 'editor.bank.missing', {
              currency: quote.currency,
            })}
          </p>
          <Button
            icon="settings"
            className="editor-only"
            onClick={() => {
              setIsSettingUp(true);
            }}
          >
            {t('editor.sender.openSettings')}
          </Button>
        </div>
      )}
      {bank && (
        <p className="text-stone-700 tabular-nums">
          {[bank.bankName, formatIban(bank.iban)].filter(Boolean).join(' · ')}
        </p>
      )}
      {bank && !isValidIban(bank.iban) && (
        <p className="font-medium text-amber-900">{t('bank.iban.doubtful')}</p>
      )}
      {isOutdated && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium text-amber-900">{t('editor.bank.changed')}</p>
          <Button
            onClick={() => {
              edit((q) => ({ ...q, bank: account }));
            }}
          >
            {t('editor.bank.update')}
          </Button>
        </div>
      )}
      {isSettingUp && (
        <SettingsDialog
          initialCurrency={quote.currency}
          onClose={() => {
            setIsSettingUp(false);
          }}
        />
      )}
    </div>
  );
}
