import { useMemo, useState, type ReactNode } from 'react';
import { clientHistories } from '../../domain/client-history';
import {
  clientName,
  type CatalogItem,
  type LibraryKind,
  type SavedTemplate,
} from '../../domain/library';
import { packageName } from '../../document/text';
import { templateAmount } from '../../domain/saved-template';
import { foldForSearch } from '../../domain/search';
import { LANGUAGE_NAMES } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { SearchField } from '../../ui/fields';
import type { IconName } from '../../ui/Icon';
import { NavLink } from '../../ui/NavLink';
import { clientHref, libraryHref, LIBRARY_TABS, type LibraryTab } from '../../ui/route';
import { usePageTitle } from '../../ui/usePageTitle';
import { usePrivacy } from '../privacy';
import { useWorkspace } from '../workspace';
import { RateCalculator } from '../rate/RateCalculator';
import { CatalogDialog, ClientDialog } from './EntryDialogs';
import { sortCatalog, sortClients, sortTemplates } from './sort';
import { TemplateDialog } from './TemplateDialogs';

const ICONS = {
  clients: 'people',
  catalog: 'list',
  templates: 'template',
  rate: 'calculator',
} as const satisfies Record<LibraryTab, IconName>;

export function LibraryPage({ tab }: { tab: LibraryTab }) {
  const { t } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  usePageTitle(t(`library.${tab}`));
  return (
    <>
      <h1 tabIndex={-1} className="text-2xl font-semibold">
        {t('library.title')}
      </h1>
      <nav
        aria-label={t('library.title')}
        className="mt-3 flex flex-wrap gap-x-1 border-b border-stone-200"
      >
        {LIBRARY_TABS.filter((option) => option !== 'rate' || !isMarginHidden).map((option) => (
          <NavLink
            key={option}
            href={libraryHref(option)}
            isCurrent={option === tab}
            icon={ICONS[option]}
          >
            {t(`library.${option}`)}
          </NavLink>
        ))}
      </nav>
      {tab === 'clients' && <Clients />}
      {tab === 'catalog' && <Catalog />}
      {tab === 'templates' && <Templates />}
      {tab === 'rate' &&
        (isMarginHidden ? (
          <p className="mt-4 text-stone-700">{t('rate.hidden')}</p>
        ) : (
          <RateCalculator />
        ))}
    </>
  );
}

interface EntryListProps<T> {
  tab: LibraryKind;
  entries: T[];
  /** What the search looks at. */
  textOf: (entry: T) => string;
  /** Missing where entries can only be made from a quote. */
  action?: { label: string; run: () => void };
  children: (visible: T[]) => ReactNode;
}

function EntryList<T>({ tab, entries, textOf, action, children }: EntryListProps<T>) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const newButton = action && (
    <Button icon="plus" variant="main" onClick={action.run}>
      {action.label}
    </Button>
  );
  if (entries.length === 0) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h2 className="text-lg font-semibold">{t(`library.${tab}.empty`)}</h2>
        <p className="mt-2 mb-6 text-stone-700">{t(`library.${tab}.empty.body`)}</p>
        {newButton}
      </div>
    );
  }
  const needle = foldForSearch(search.trim());
  const visible = entries.filter((entry) => foldForSearch(textOf(entry)).includes(needle));
  return (
    <section className="mt-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SearchField
          className="min-w-48 flex-1 sm:max-w-md"
          label={t(`library.${tab}.search`)}
          value={search}
          onChange={setSearch}
        />
        {newButton}
      </div>
      <div className="mt-3 overflow-hidden rounded-lg border border-stone-200 bg-white">
        {visible.length > 0 ? (
          children(visible)
        ) : (
          <p className="px-4 py-10 text-center text-sm text-stone-700">{t('library.noMatch')}</p>
        )}
      </div>
    </section>
  );
}

const HEAD = 'px-4 py-2.5 font-medium';
const CELL = 'px-4 py-3';
const ROW = 'relative border-b border-stone-100 last:border-0 hover:bg-paper';

/** Covers the whole row, so the row is one click target. */
const ROW_TARGET = 'block text-left font-medium wrap-anywhere after:absolute after:inset-0';

function RowButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={ROW_TARGET}>
      {children}
    </button>
  );
}

function Clients() {
  const { t, language } = useI18n();
  const clients = useWorkspace((state) => state.clients);
  const quotes = useWorkspace((state) => state.quotes);
  const histories = useMemo(() => clientHistories(clients, quotes), [clients, quotes]);
  const [isAdding, setIsAdding] = useState(false);
  return (
    <>
      <EntryList
        action={{
          label: t('library.clients.new'),
          run: () => {
            setIsAdding(true);
          },
        }}
        tab="clients"
        entries={sortClients(clients, language)}
        textOf={({ party }) => Object.values(party).join(' ')}
      >
        {(visible) => (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-600">
                <th className={HEAD}>{t('editor.client')}</th>
                <th className={HEAD}>{t('party.email')}</th>
                <th className={`${HEAD} hidden md:table-cell`}>{t('party.phone')}</th>
                <th className={`${HEAD} hidden text-right sm:table-cell`}>{t('quotes.title')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((client) => {
                const { party } = client;
                const title = clientName(party);
                return (
                  <tr key={client.id} className={ROW}>
                    <td className={CELL}>
                      <a href={clientHref(client.id)} className={ROW_TARGET}>
                        {title}
                      </a>
                      {party.name.trim() !== '' && party.name.trim() !== title && (
                        <span className="mt-0.5 block text-xs wrap-anywhere text-stone-600">
                          {party.name}
                        </span>
                      )}
                    </td>
                    <td className={`${CELL} break-all text-stone-700`}>{party.email}</td>
                    <td className={`${CELL} hidden text-stone-700 md:table-cell`}>{party.phone}</td>
                    <td className={`${CELL} hidden text-right tabular-nums sm:table-cell`}>
                      {histories.get(client.id)?.families.length}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </EntryList>
      {isAdding && (
        <ClientDialog
          client={null}
          onClose={() => {
            setIsAdding(false);
          }}
        />
      )}
    </>
  );
}

function Catalog() {
  const { t, language, formatMoney, formatRate, formatQuantity } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const catalog = useWorkspace((state) => state.catalog);
  const [open, setOpen] = useState<CatalogItem | 'new' | null>(null);
  return (
    <>
      <EntryList
        action={{
          label: t('library.catalog.new'),
          run: () => {
            setOpen('new');
          },
        }}
        tab="catalog"
        entries={sortCatalog(catalog, language)}
        textOf={(item) => `${item.title} ${item.description} ${item.currency}`}
      >
        {(visible) => (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-600">
                <th className={HEAD}>{t('editor.item.title')}</th>
                <th className={`${HEAD} hidden text-right md:table-cell`}>
                  {t('library.catalog.quantity')}
                </th>
                <th className={`${HEAD} hidden text-right md:table-cell`}>
                  {t('editor.item.tax')}
                </th>
                <th className={`${HEAD} text-right`}>{t('library.catalog.price')}</th>
                {!isMarginHidden && (
                  <th className={`${HEAD} hidden text-right sm:table-cell`}>{t('margin.cost')}</th>
                )}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {visible.map((item) => (
                <tr key={item.id} className={ROW}>
                  <td className={CELL}>
                    <RowButton
                      onClick={() => {
                        setOpen(item);
                      }}
                    >
                      {item.title}
                    </RowButton>
                    {item.description.trim() !== '' && (
                      <span className="mt-0.5 line-clamp-1 text-xs break-all text-stone-600">
                        {item.description}
                      </span>
                    )}
                  </td>
                  <td className={`${CELL} hidden text-right whitespace-nowrap md:table-cell`}>
                    {formatQuantity(item.quantityMilli, item.unit)}
                  </td>
                  <td className={`${CELL} hidden text-right md:table-cell`}>
                    {formatRate(item.taxRateBps)}
                  </td>
                  <td className={`${CELL} text-right font-medium whitespace-nowrap`}>
                    {formatMoney(item.unitPrice, item.currency)}
                  </td>
                  {!isMarginHidden && (
                    <td
                      className={`${CELL} hidden text-right whitespace-nowrap text-stone-700 sm:table-cell`}
                    >
                      {item.unitCost === null ? '–' : formatMoney(item.unitCost, item.currency)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </EntryList>
      {open && (
        <CatalogDialog
          item={open === 'new' ? null : open}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

function Templates() {
  const i18n = useI18n();
  const { t, language, formatMoney } = i18n;
  const templates = useWorkspace((state) => state.templates);
  const [open, setOpen] = useState<SavedTemplate | null>(null);
  return (
    <>
      <EntryList
        tab="templates"
        entries={sortTemplates(templates, language)}
        textOf={({ name, title, sections }) =>
          [name, title, ...sections.flatMap(({ items }) => items.map((item) => item.title))].join(
            ' ',
          )
        }
      >
        {(visible) => (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs text-stone-600">
                <th className={HEAD}>{t('template')}</th>
                <th className={`${HEAD} hidden md:table-cell`}>{t('editor.language')}</th>
                <th className={`${HEAD} hidden md:table-cell`}>{t('design')}</th>
                <th className={`${HEAD} text-right`}>{t('template.net')}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {visible.map((template) => {
                const net = templateAmount(template);
                return (
                  <tr key={template.id} className={ROW}>
                    <td className={CELL}>
                      <RowButton
                        onClick={() => {
                          setOpen(template);
                        }}
                      >
                        {template.name}
                      </RowButton>
                      {template.title.trim() !== '' && template.title.trim() !== template.name && (
                        <span className="mt-0.5 block text-xs wrap-anywhere text-stone-600">
                          {template.title}
                        </span>
                      )}
                      {template.packages && (
                        <span className="mt-0.5 block text-xs wrap-anywhere text-stone-600">
                          {t('packages.title')}:{' '}
                          {template.packages.tiers
                            .map(({ name }, index) =>
                              packageName({ position: index + 1, name }, i18n),
                            )
                            .join(', ')}
                        </span>
                      )}
                    </td>
                    <td className={`${CELL} hidden md:table-cell`}>
                      {LANGUAGE_NAMES[template.language]}
                    </td>
                    <td className={`${CELL} hidden md:table-cell`}>
                      {t(`design.${template.design}`)}
                    </td>
                    <td className={`${CELL} text-right whitespace-nowrap`}>
                      {net === null
                        ? t('template.unpriced', { currency: template.currency })
                        : formatMoney(net, template.currency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </EntryList>
      {open && (
        <TemplateDialog
          template={open}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </>
  );
}
