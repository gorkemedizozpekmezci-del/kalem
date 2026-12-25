import { clientName, type CatalogItem, type SavedClient } from '../../domain/library';
import type { Currency } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { useWorkspace } from '../workspace';
import { PickerDialog } from './PickerDialog';
import { sortCatalog, sortClients } from './sort';

export function ClientPicker({
  onPick,
  onClose,
}: {
  onPick: (client: SavedClient) => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const clients = useWorkspace((state) => state.clients);
  return (
    <PickerDialog
      title={t('library.pickClient')}
      searchLabel={t('library.clients.search')}
      emptyText={t('library.pickClient.empty')}
      groups={[
        {
          entries: sortClients(clients, language).map(({ id, party }) => {
            const title = clientName(party);
            const details = [party.name, party.email].filter((text) => text && text !== title);
            return { id, title, detail: details.join(' · ') };
          }),
        },
      ]}
      onPick={(id) => {
        const client = clients.find((candidate) => candidate.id === id);
        if (client) onPick(client);
      }}
      onClose={onClose}
    />
  );
}

/** Shows no costs: they are not needed to choose, and somebody may be watching. */
export function CatalogPicker({
  currency,
  onPick,
  onClose,
}: {
  currency: Currency;
  onPick: (item: CatalogItem) => void;
  onClose: () => void;
}) {
  const { t, language, formatMoney } = useI18n();
  const catalog = useWorkspace((state) => state.catalog);
  const sorted = sortCatalog(catalog, language);
  const toEntry = (item: CatalogItem) => ({
    id: item.id,
    title: item.title,
    detail: item.description,
    aside: formatMoney(item.unitPrice, item.currency),
  });
  const others = sorted.filter((item) => item.currency !== currency);
  return (
    <PickerDialog
      title={t('library.pickItem')}
      searchLabel={t('library.catalog.search')}
      emptyText={t('library.pickItem.empty')}
      groups={[
        {
          // The heading only helps when there is something to tell apart.
          ...(others.length > 0 && { title: t('library.pickItem.sameCurrency', { currency }) }),
          entries: sorted.filter((item) => item.currency === currency).map(toEntry),
        },
        { title: t('library.pickItem.otherCurrency'), entries: others.map(toEntry) },
      ]}
      onPick={(id) => {
        const item = catalog.find((candidate) => candidate.id === id);
        if (item) onPick(item);
      }}
      onClose={onClose}
    />
  );
}
