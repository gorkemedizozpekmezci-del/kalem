import { useState } from 'react';
import { changeCurrency } from '../../domain/bank';
import { linksOfNumber } from '../../domain/client-links';
import { countLinkedStages, removeMilestone } from '../../domain/editing';
import { clientName } from '../../domain/library';
import { computeMargin } from '../../domain/margin';
import { filledOptionalParts } from '../../domain/optional-parts';
import { computePricing, isQuoteDiscountCapped } from '../../domain/pricing';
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
import { runAction, showNotice } from '../../ui/notice';
import { ClientPicker } from '../library/pickers';
import { SaveClientButton } from '../library/SaveToLibrary';
import { PartyFields } from '../profile/PartyFields';
import { useWorkspace, workspace } from '../workspace';
import { ItemsPanel } from './ItemsPanel';
import { PackagesPanel } from './PackagesPanel';
import { DiscountFields, Editable, OptionalPanel, Panel, ReadOnlyContext } from './parts';
import { PaymentPanel } from './PaymentPanel';
import { usePrivacy } from '../privacy';
import { QuoteSignature } from './QuoteSignature';
import { SchedulePanel } from './SchedulePanel';
import { SenderPanel } from './SenderPanel';
import type { Edit } from './session';

interface EditorFormProps {
  quote: Quote;
  /** `null` shows the quote read-only. */
  edit: Edit | null;
  undo?: () => void;
}

export function EditorForm({ quote, edit: editDraft, undo }: EditorFormProps) {
  const { t } = useI18n();
  const profile = useWorkspace((state) => state.settings.profile);
  const clients = useWorkspace((state) => state.clients);
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const [isPicking, setIsPicking] = useState(false);
  const pricing = computePricing(quote);
  const margin = isMarginHidden ? null : computeMargin(quote, pricing);
  const edit: Edit = editDraft ?? (() => undefined);
  const isFilled = filledOptionalParts(quote);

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
        <Panel part="general" title={t('editor.general')}>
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
                  edit((q) => changeCurrency(q, currency, profile));
                }}
              />
              <SelectField
                label={t('editor.language')}
                hint={t('editor.language.hint')}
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
          part="client"
          title={t('editor.client')}
          actions={
            <>
              {editDraft && (
                <Button
                  icon="library"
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

        <PackagesPanel
          quote={quote}
          showCost={margin !== null}
          undoAction={undoAction}
          edit={edit}
        />

        <OptionalPanel
          part="discountTax"
          title={t('editor.discountTax')}
          hint={t('editor.discountTax.hint')}
          isFilled={isFilled.discountTax}
        >
          <Editable>
            <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
              <DiscountFields
                label={t('editor.quoteDiscount')}
                value={quote.discount}
                currency={quote.currency}
                isCapped={isQuoteDiscountCapped(quote)}
                onChange={(discount, isTyping) => {
                  set({ discount }, isTyping ? 'discount' : undefined);
                }}
              />
            </div>
            <div className="mt-3 grid items-start gap-3 sm:grid-cols-2">
              <CheckboxField
                label={t('editor.withholding')}
                hint={t('editor.withholding.hint')}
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
        </OptionalPanel>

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

        <OptionalPanel
          part="texts"
          title={t('editor.texts')}
          hint={t(quote.showSignatureBlock ? 'editor.texts.hint.signature' : 'editor.texts.hint')}
          isFilled={isFilled.texts}
        >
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
                  // Without the block there is no place for a signature, and none stays behind.
                  set(
                    showSignatureBlock
                      ? { showSignatureBlock }
                      : { showSignatureBlock, signatureDataUrl: null },
                  );
                }}
              />
              {quote.showSignatureBlock && (
                <QuoteSignature
                  value={quote.signatureDataUrl}
                  onChange={(signatureDataUrl) => {
                    set({ signatureDataUrl });
                  }}
                />
              )}
            </div>
          </Editable>
        </OptionalPanel>

        {/* Last, because the profile usually fills it in. */}
        <SenderPanel
          quote={quote}
          edit={edit}
          onChange={setParty('sender')}
          undoAction={undoAction}
        />
      </div>
      {isPicking && (
        <ClientPicker
          onPick={({ id, party }) => {
            set({ client: party });
            setIsPicking(false);
            const showPicked = (action = undoAction) => {
              showNotice('success', t('library.clientPicked', { name: clientName(party) }), action);
            };
            const { linkedTo, excludedFrom } = linksOfNumber(clients, quote.number);
            if ((linkedTo ?? id) === id && !excludedFrom.includes(id)) {
              showPicked();
              return;
            }
            // What was decided about the quote before contradicts this choice. Without it, the
            // quote counts by what it says, also when the choice is undone with the keyboard.
            const links = {
              linkedTo: null,
              excludedFrom: excludedFrom.filter((not) => not !== id),
            };
            runAction(
              t,
              () => workspace.setLinks(quote.number, links),
              (before) => {
                showPicked(
                  undoAction && {
                    label: undoAction.label,
                    run: () => {
                      undoAction.run();
                      runAction(t, () => workspace.setLinks(quote.number, before));
                    },
                  },
                );
              },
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
