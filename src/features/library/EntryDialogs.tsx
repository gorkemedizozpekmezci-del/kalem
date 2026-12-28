import { useId, useState, type ReactNode } from 'react';
import {
  clientName,
  type CatalogItem,
  type CatalogValues,
  type SavedClient,
} from '../../domain/library';
import { EMPTY_PARTY } from '../../domain/profile';
import { currencySchema, maxQuantityMilli, maxUnitAmount, unitSchema } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { DecimalField, NumberField, SelectField, TextAreaField, TextField } from '../../ui/fields';
import { runAction, showNotice } from '../../ui/notice';
import { usePrivacy } from '../privacy';
import { PartyFields } from '../profile/PartyFields';
import { useWorkspace, workspace } from '../workspace';

interface EntryDialogProps {
  title: string;
  canSave: boolean;
  onSave: () => void;
  /** Missing while a new entry is being filled in. */
  onRemove: (() => void) | undefined;
  onClose: () => void;
  children: ReactNode;
}

export function EntryDialog({
  title,
  canSave,
  onSave,
  onRemove,
  onClose,
  children,
}: EntryDialogProps) {
  const { t } = useI18n();
  const formId = useId();
  return (
    <Dialog
      title={title}
      size="wide"
      onClose={onClose}
      actions={
        <>
          {onRemove && (
            <Button icon="trash" variant="quietDanger" className="mr-auto -ml-3" onClick={onRemove}>
              {t('library.remove')}
            </Button>
          )}
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" disabled={!canSave}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) onSave();
        }}
      >
        {children}
      </form>
    </Dialog>
  );
}

interface ClientDialogProps {
  client: SavedClient | null;
  onClose: () => void;
  onRemoved?: () => void;
}

export function ClientDialog({ client, onClose, onRemoved }: ClientDialogProps) {
  const { t } = useI18n();
  const [party, setParty] = useState(client?.party ?? EMPTY_PARTY);
  // Chosen once: saving again after a failure or a double click must not add a second entry.
  const [entryId] = useState(() => client?.id ?? crypto.randomUUID());

  const remove = (removed: SavedClient) => {
    runAction(
      t,
      () => workspace.removeClient(removed.id),
      () => {
        onClose();
        onRemoved?.();
        showNotice('success', t('library.removed', { name: clientName(removed.party) }), {
          label: t('common.undo'),
          run: () => {
            runAction(t, () => workspace.restoreClient(removed));
          },
        });
      },
    );
  };
  return (
    <EntryDialog
      title={t(client ? 'library.clients.edit' : 'library.clients.new')}
      canSave={clientName(party) !== ''}
      onSave={() => {
        runAction(t, () => workspace.saveClient(party, entryId), onClose);
      }}
      onRemove={
        client
          ? () => {
              remove(client);
            }
          : undefined
      }
      onClose={onClose}
    >
      <p className="mb-3">{t('library.clients.hint')}</p>
      <PartyFields
        value={party}
        onChange={(field, value) => {
          setParty((current) => ({ ...current, [field]: value }));
        }}
      />
    </EntryDialog>
  );
}

function toValues({
  title,
  description,
  unit,
  quantityMilli,
  currency,
  unitPrice,
  taxRateBps,
  unitCost,
}: CatalogItem): CatalogValues {
  return {
    title,
    description,
    unit,
    quantityMilli,
    currency,
    unitPrice,
    taxRateBps,
    unitCost,
  };
}

interface CatalogDialogProps {
  item: CatalogItem | null;
  /** What a new entry starts with. */
  initial?: Partial<CatalogValues>;
  onClose: () => void;
}

export function CatalogDialog({ item, initial, onClose }: CatalogDialogProps) {
  const { t } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const profile = useWorkspace((state) => state.settings.profile);
  const [values, setValues] = useState<CatalogValues>(() =>
    item
      ? toValues(item)
      : {
          title: '',
          description: '',
          unit: 'hour',
          quantityMilli: 1_000,
          currency: profile.currency,
          unitPrice: 0,
          taxRateBps: profile.taxRateBps,
          unitCost: null,
          ...initial,
        },
  );
  const update = (patch: Partial<CatalogValues>) => {
    setValues((current) => ({ ...current, ...patch }));
  };
  const [entryId] = useState(() => item?.id ?? crypto.randomUUID());
  const { currency } = values;

  const remove = (removed: CatalogItem) => {
    runAction(
      t,
      () => workspace.removeCatalogItem(removed.id),
      () => {
        onClose();
        showNotice('success', t('library.removed', { name: removed.title }), {
          label: t('common.undo'),
          run: () => {
            runAction(t, () => workspace.saveCatalogItem(toValues(removed), removed.id));
          },
        });
      },
    );
  };
  return (
    <EntryDialog
      title={t(item ? 'library.catalog.edit' : 'library.catalog.new')}
      canSave={values.title.trim() !== ''}
      onSave={() => {
        // While costs are hidden the field is missing, but a stored cost is kept.
        runAction(t, () => workspace.saveCatalogItem(values, entryId), onClose);
      }}
      onRemove={
        item
          ? () => {
              remove(item);
            }
          : undefined
      }
      onClose={onClose}
    >
      <p className="mb-3">{t('library.catalog.hint')}</p>
      <div className="grid items-start gap-3 sm:grid-cols-3">
        <TextField
          className="sm:col-span-3"
          label={t('editor.item.title')}
          value={values.title}
          onChange={(title) => {
            update({ title });
          }}
        />
        <TextAreaField
          className="sm:col-span-3"
          label={t('editor.item.description')}
          value={values.description}
          onChange={(description) => {
            update({ description });
          }}
        />
        <SelectField
          label={t('editor.item.unit')}
          value={values.unit}
          options={unitSchema.options.map((unit) => [unit, t(`editor.item.unit.${unit}`)])}
          onChange={(unit) => {
            update({ unit });
          }}
        />
        <NumberField
          label={t('library.catalog.quantity')}
          value={values.quantityMilli}
          digits={3}
          max={maxQuantityMilli(values.unitPrice, values.unitCost ?? 0)}
          onChange={(quantityMilli) => {
            update({ quantityMilli });
          }}
        />
        <NumberField
          label={t('editor.item.tax')}
          value={values.taxRateBps}
          digits={2}
          max={10_000}
          onChange={(taxRateBps) => {
            update({ taxRateBps });
          }}
        />
        <SelectField
          label={t('editor.currency')}
          value={currency}
          options={currencySchema.options.map((code) => [code, code])}
          onChange={(next) => {
            update({ currency: next });
          }}
        />
        <NumberField
          label={t('editor.item.price', { currency })}
          value={values.unitPrice}
          digits={2}
          minDigits={2}
          max={maxUnitAmount(values.quantityMilli)}
          onChange={(unitPrice) => {
            update({ unitPrice });
          }}
        />
        {!isMarginHidden && (
          <DecimalField
            label={t('editor.item.cost', { currency })}
            hint={t('margin.private')}
            value={values.unitCost}
            digits={2}
            minDigits={2}
            max={maxUnitAmount(values.quantityMilli)}
            onChange={(unitCost) => {
              update({ unitCost });
            }}
          />
        )}
      </div>
    </EntryDialog>
  );
}
