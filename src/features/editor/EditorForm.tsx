import { applyProfile, countLinkedStages, removeMilestone } from '../../domain/editing';
import { computeMargin } from '../../domain/margin';
import { computePricing, isDiscountCapped } from '../../domain/pricing';
import { filledParts } from '../../domain/profile';
import { currencySchema, languageSchema, type Party, type Quote } from '../../domain/quote';
import { LANGUAGE_NAMES } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import {
  CheckboxField,
  DateField,
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
} from '../../ui/fields';
import { showNotice } from '../../ui/notice';
import { BrandFields } from '../profile/BrandFields';
import { PartyFields } from '../profile/PartyFields';
import { useWorkspace } from '../workspace';
import { ItemsPanel } from './ItemsPanel';
import { DiscountFields, Panel } from './parts';
import { PaymentPanel } from './PaymentPanel';
import { usePrivacy } from './privacy';
import { SchedulePanel } from './SchedulePanel';
import type { Edit } from './session';

interface EditorFormProps {
  quote: Quote;
  /** `null` shows the quote read-only. */
  edit: Edit | null;
  undo?: () => void;
}

export function EditorForm({ quote, edit: editDraft, undo }: EditorFormProps) {
  const { t } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const profile = useWorkspace((state) => state.settings.profile);
  const pricing = computePricing(quote);
  const margin = isMarginHidden ? null : computeMargin(quote, pricing);
  const edit: Edit = editDraft ?? (() => undefined);
  const hasProfile = Object.values(filledParts(profile)).includes(true);

  const set = (patch: Partial<Quote>, coalesceKey?: string) => {
    edit((q) => ({ ...q, ...patch }), coalesceKey);
  };
  const setParty = (side: 'sender' | 'client') => (field: keyof Party, value: string) => {
    edit((q) => ({ ...q, [side]: { ...q[side], [field]: value } }), `${side}.${field}`);
  };
  const undoAction = undo && { label: t('common.undo'), run: undo };

  return (
    // A disabled fieldset turns the whole form read-only; see `.editor-only` in index.css.
    <fieldset disabled={!editDraft} className="grid min-w-0 gap-5">
      <Panel title={t('editor.general')}>
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <TextField
            className="sm:col-span-2"
            label={t('editor.title')}
            value={quote.title}
            onChange={(title) => {
              set({ title }, 'title');
            }}
          />
          <DateField
            label={t('editor.issueDate')}
            value={quote.issueDate}
            onChange={(issueDate) => {
              if (issueDate !== null) set({ issueDate }, 'issueDate');
            }}
          />
          <DateField
            label={t('editor.validUntil')}
            value={quote.validUntil}
            onChange={(validUntil) => {
              if (validUntil !== null) set({ validUntil }, 'validUntil');
            }}
          />
          <SelectField
            label={t('editor.currency')}
            hint={t('editor.currency.hint')}
            value={quote.currency}
            options={currencySchema.options.map((currency) => [currency, currency])}
            onChange={(currency) => {
              set({ currency });
            }}
          />
          <SelectField
            label={t('editor.language')}
            value={quote.language}
            options={languageSchema.options.map((code) => [code, LANGUAGE_NAMES[code]])}
            onChange={(language) => {
              set({ language });
            }}
          />
        </div>
      </Panel>

      <Panel title={t('editor.client')}>
        <PartyFields value={quote.client} onChange={setParty('client')} />
      </Panel>

      <ItemsPanel quote={quote} pricing={pricing} margin={margin} edit={edit} />

      <Panel title={t('editor.discountTax')}>
        <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
          <DiscountFields
            label={t('editor.quoteDiscount')}
            value={quote.discount}
            currency={quote.currency}
            isCapped={isDiscountCapped(pricing.subtotal, quote.discount)}
            onChange={(discount, isTyping) => {
              set({ discount }, isTyping ? 'discount' : undefined);
            }}
          />
        </div>
        <div className="mt-3 grid grid-cols-2 items-end gap-3 sm:grid-cols-4">
          <CheckboxField
            label={t('editor.withholding')}
            checked={quote.withholding.enabled}
            onChange={(enabled) => {
              set({ withholding: { ...quote.withholding, enabled } });
            }}
          />
          {quote.withholding.enabled && (
            <NumberField
              label={t('editor.withholding.rate')}
              value={quote.withholding.rateBps}
              digits={2}
              max={10_000}
              onChange={(rateBps) => {
                set({ withholding: { enabled: true, rateBps } }, 'withholding');
              }}
            />
          )}
        </div>
      </Panel>

      <SchedulePanel
        quote={quote}
        edit={edit}
        onRemoveMilestone={(id) => {
          const count = countLinkedStages(quote, id);
          edit((q) => removeMilestone(q, id));
          showNotice(
            'success',
            count > 0
              ? t('editor.milestone.removedLinked', { count })
              : t('editor.milestone.removed'),
            undoAction,
          );
        }}
      />

      <PaymentPanel quote={quote} payable={pricing.payable} edit={edit} />

      <Panel title={t('editor.texts')}>
        <div className="grid gap-3">
          <TextAreaField
            label={t('editor.notes')}
            value={quote.notes}
            onChange={(notes) => {
              set({ notes }, 'notes');
            }}
          />
          <TextAreaField
            label={t('editor.terms')}
            rows={4}
            value={quote.terms}
            onChange={(terms) => {
              set({ terms }, 'terms');
            }}
          />
          <CheckboxField
            label={t('editor.signature')}
            checked={quote.showSignatureBlock}
            onChange={(showSignatureBlock) => {
              set({ showSignatureBlock });
            }}
          />
        </div>
      </Panel>

      {/* Last, because the profile usually fills it in. */}
      <Panel title={t('editor.sender')}>
        <div className="editor-only mb-4">
          <Button
            disabled={!hasProfile}
            onClick={() => {
              edit((q) => applyProfile(q, profile));
              showNotice('success', t('editor.applyProfile.done'), undoAction);
            }}
          >
            {t('editor.applyProfile')}
          </Button>
          {!hasProfile && (
            <p className="mt-1 text-xs text-slate-600">{t('editor.applyProfile.empty')}</p>
          )}
        </div>
        <PartyFields value={quote.sender} onChange={setParty('sender')} />
        <h3 className="mt-5 mb-3 text-sm font-semibold">{t('editor.brand')}</h3>
        <BrandFields
          value={quote.brand}
          onChange={(patch) => {
            edit((q) => ({ ...q, brand: { ...q.brand, ...patch } }), Object.keys(patch).join());
          }}
        />
      </Panel>
    </fieldset>
  );
}
