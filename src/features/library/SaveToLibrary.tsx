import { useState } from 'react';
import {
  clientName,
  findSimilarClient,
  findSimilarItem,
  isSameContent,
  toCatalogValues,
  type CatalogItem,
  type SavedClient,
} from '../../domain/library';
import type { Currency, LineItem, Party } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { runAction, showNotice } from '../../ui/notice';
import { useWorkspace, workspace } from '../workspace';

/** Asks what to do when the library already has an entry of that name. */
function SimilarDialog({ name, onAdd, onUpdate, onClose }: SimilarDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog
      title={t('library.similar.title', { name })}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            onClick={() => {
              onAdd();
              onClose();
            }}
          >
            {t('library.similar.add')}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              onUpdate();
              onClose();
            }}
          >
            {t('library.similar.update')}
          </Button>
        </>
      }
    >
      <p>{t('library.similar.body')}</p>
    </Dialog>
  );
}
interface SimilarDialogProps {
  name: string;
  onAdd: () => void;
  onUpdate: () => void;
  onClose: () => void;
}

export function SaveClientButton({ party }: { party: Party }) {
  const { t } = useI18n();
  const clients = useWorkspace((state) => state.clients);
  const [similar, setSimilar] = useState<SavedClient | null>(null);
  const name = clientName(party);

  const save = (id?: string) => {
    runAction(
      t,
      () => workspace.saveClient(party, id),
      () => {
        showNotice('success', t('library.saved', { name }));
      },
    );
  };
  return (
    <>
      <Button
        disabled={name === ''}
        onClick={() => {
          const known = findSimilarClient(clients, party);
          if (!known) save();
          else if (isSameContent(party, known.party)) {
            showNotice('success', t('library.alreadySaved', { name }));
          } else setSimilar(known);
        }}
      >
        {t('library.saveClient')}
      </Button>
      {similar && (
        <SimilarDialog
          name={name}
          onAdd={save}
          onUpdate={() => {
            save(similar.id);
          }}
          onClose={() => {
            setSimilar(null);
          }}
        />
      )}
    </>
  );
}

export function SaveItemButton({ item, currency }: { item: LineItem; currency: Currency }) {
  const { t } = useI18n();
  const catalog = useWorkspace((state) => state.catalog);
  const [similar, setSimilar] = useState<CatalogItem | null>(null);
  const name = item.title.trim();

  const save = (replaced?: CatalogItem) => {
    runAction(
      t,
      () => workspace.saveCatalogItem(toCatalogValues(item, currency, replaced), replaced?.id),
      () => {
        showNotice('success', t('library.saved', { name }));
      },
    );
  };
  return (
    <>
      <Button
        variant="quiet"
        className="-ml-3"
        disabled={name === ''}
        aria-label={`${t('library.saveItem')}: ${name || t('margin.untitledItem')}`}
        onClick={() => {
          const known = findSimilarItem(catalog, { title: item.title, currency });
          if (!known) save();
          else if (isSameContent(toCatalogValues(item, currency, known), known)) {
            showNotice('success', t('library.alreadySaved', { name }));
          } else setSimilar(known);
        }}
      >
        {t('library.saveItem')}
      </Button>
      {similar && (
        <SimilarDialog
          name={name}
          onAdd={save}
          onUpdate={() => {
            save(similar);
          }}
          onClose={() => {
            setSimilar(null);
          }}
        />
      )}
    </>
  );
}
