import {
  clientName,
  type CatalogItem,
  type SavedClient,
  type SavedTemplate,
} from '../../domain/library';
import type { Language } from '../../domain/quote';

export const sortClients = (clients: readonly SavedClient[], language: Language) =>
  clients.toSorted((a, b) => clientName(a.party).localeCompare(clientName(b.party), language));

export const sortCatalog = (catalog: readonly CatalogItem[], language: Language) =>
  catalog.toSorted(
    (a, b) => a.title.localeCompare(b.title, language) || a.currency.localeCompare(b.currency),
  );

export const sortTemplates = (templates: readonly SavedTemplate[], language: Language) =>
  templates.toSorted((a, b) => a.name.localeCompare(b.name, language));
