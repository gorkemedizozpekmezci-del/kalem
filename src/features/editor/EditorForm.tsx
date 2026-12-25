import { useState } from 'react';
import { applyProfile, countLinkedStages, removeMilestone } from '../../domain/editing';
import { clientName } from '../../domain/library';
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
import { ClientPicker } from '../library/pickers';
import { SaveClientButton } from '../library/SaveToLibrary';
import { SaveTemplateDialog } from '../library/TemplateDialogs';
import { BrandFields } from '../profile/BrandFields';
import { PartyFields } from '../profile/PartyFields';
import { useWorkspace } from '../workspace';
import { ItemsPanel } from './ItemsPanel';
import { DiscountFields, Editable, Panel, ReadOnlyContext } from './parts';
import { PaymentPanel } from './PaymentPanel';
import { usePrivacy } from '../privacy';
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
  const [isPicking, setIsPicking] = useState(false);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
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
    <ReadOnlyContext value={!editDraft}>
      <div className="grid min-w-0 gap-5">
        <Panel
          title={t('editor.general')}
          actions={
            <Button
              onClick={() => {
                setIsSavingTemplate(true);
              }}
            >
              {t('template.save')}
            </Button>
          }
        >
          <Editable>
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
          </Editable>
        </Panel>

        <Panel
          title={t('editor.client')}
          actions={
            <>
              {editDraft && (
                <Button
                  onClick={() => {
                    setIsPicking(true);
                  }}
                >
                  {t('library.pickClient')}
                </Button>
              )}
              <SaveClientButton party={quote.client} />
            </>
          }
        >
          <Editable>
            <PartyFields value={quote.client} onChange={setParty('client')} />
          </Editable>
        </Panel>

        <ItemsPanel quote={quote} pricing={pricing} margin={margin} edit={edit} />

        <Panel title={t('editor.discountTax')}>
          <Editable>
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
          </Editable>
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
          <Editable>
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
          </Editable>
        </Panel>

        {/* Last, because the profile usually fills it in. */}
        <Panel title={t('editor.sender')}>
          <Editable>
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
          </Editable>
        </Panel>
      </div>
      {isSavingTemplate && (
        <SaveTemplateDialog
          quote={quote}
          onClose={() => {
            setIsSavingTemplate(false);
          }}
        />
      )}
      {isPicking && (
        <ClientPicker
          onPick={({ party }) => {
            set({ client: party });
            setIsPicking(false);
            showNotice(
              'success',
              t('library.clientPicked', { name: clientName(party) }),
              undoAction,
            );
          }}
          onClose={() => {
            setIsPicking(false);
          }}
        />
      )}
    </ReadOnlyContext>
  );
}
