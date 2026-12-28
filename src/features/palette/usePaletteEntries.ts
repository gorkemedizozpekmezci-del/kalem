import { useMemo } from 'react';
import { clientName, type CatalogItem, type SavedTemplate } from '../../domain/library';
import { agreedRevision, groupFamilies } from '../../domain/lifecycle';
import { formatQuoteNumber } from '../../domain/numbering';
import { LANGUAGE_NAMES } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';
import {
  clientHref,
  jobHref,
  libraryHref,
  LIST_HREF,
  navigate,
  OVERVIEW_HREF,
  paymentsHref,
  quoteHref,
} from '../../ui/route';
import { runAction } from '../../ui/notice';
import { setMarginHidden, usePrivacy } from '../privacy';
import { useWorkspace, workspace } from '../workspace';
import { usePageCommands } from './page-commands';
import type { Entry } from './search';

/** The dialogs of the app shell that the palette leads to. */
export interface PaletteTargets {
  createQuote: (template?: SavedTemplate) => void;
  readReply: () => void;
  report: (report?: 'profit') => void;
  exportBackup: () => void;
  importBackup: () => void;
  settings: () => void;
  catalogItem: (item: CatalogItem) => void;
}

/**
 * Everything the palette can find. While costs are hidden, what is internal is not in it at all, and
 * the internal cost of a price in the catalog never is.
 */
export function usePaletteEntries(targets: PaletteTargets): Entry[] {
  const { t, language, formatMoney } = useI18n();
  const quotes = useWorkspace((state) => state.quotes);
  const clients = useWorkspace((state) => state.clients);
  const catalog = useWorkspace((state) => state.catalog);
  const templates = useWorkspace((state) => state.templates);
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  const pageCommands = usePageCommands((state) => state.commands);

  return useMemo(() => {
    const families = groupFamilies(quotes);
    const action = (id: string, icon: Entry['icon'], label: string, run: Entry['run']): Entry => ({
      id,
      group: 'actions',
      icon,
      label,
      run,
    });
    const goTo = (href: string) => () => {
      navigate(href);
    };
    const other = language === 'tr' ? 'en' : 'tr';
    const hasQuotes = quotes.length > 0;

    return [
      ...pageCommands.map((command): Entry => ({ ...command, group: 'page' })),
      action('new', 'plus', t('quotes.new'), () => {
        targets.createQuote();
      }),
      ...(quotes.some(({ status }) => status !== 'draft')
        ? [action('reply', 'reply', t('reply.open'), targets.readReply)]
        : []),
      action('list', 'document', t('quotes.title'), goTo(LIST_HREF)),
      action('clients', 'people', t('library.clients'), goTo(libraryHref('clients'))),
      action('catalog', 'library', t('library.catalog'), goTo(libraryHref('catalog'))),
      action('templates', 'template', t('library.templates'), goTo(libraryHref('templates'))),
      ...(isMarginHidden
        ? []
        : [action('rate', 'calculator', t('library.rate'), goTo(libraryHref('rate')))]),
      action('overview', 'chart', t('overview.title'), goTo(OVERVIEW_HREF)),
      ...(hasQuotes
        ? [
            action('report', 'backup', t('report.open'), () => {
              targets.report();
            }),
          ]
        : []),
      ...(hasQuotes && !isMarginHidden
        ? [
            action('profit', 'backup', t('palette.report', { name: t('report.profit') }), () => {
              targets.report('profit');
            }),
          ]
        : []),
      ...(hasQuotes || clients.length + catalog.length + templates.length > 0
        ? [action('export', 'archive', t('backup.export'), targets.exportBackup)]
        : []),
      action('import', 'import', t('backup.import'), targets.importBackup),
      action('settings', 'settings', t('settings.title'), targets.settings),
      action(
        'privacy',
        isMarginHidden ? 'eye' : 'eyeOff',
        t(isMarginHidden ? 'editor.showMargin' : 'editor.hideMargin'),
        () => {
          setMarginHidden(!isMarginHidden);
        },
      ),
      action('language', 'globe', t('palette.language', { name: LANGUAGE_NAMES[other] }), () => {
        runAction(t, () => workspace.updateSettings({ uiLanguage: other }));
      }),
      ...families.map(({ number, current }): Entry => ({
        ...{ id: `quote:${number}`, group: 'quotes', icon: 'document' },
        label: current.title.trim() || t('quotes.untitled'),
        hint: [formatQuoteNumber(current), clientName(current.client)].filter(Boolean).join(' · '),
        run: goTo(quoteHref(current.id)),
      })),
      ...clients.map(({ id, party }): Entry => ({
        ...{ id: `client:${id}`, group: 'clients', icon: 'people' },
        label: clientName(party) || t('quotes.noClient'),
        ...(party.company.trim() !== '' && { hint: party.name }),
        run: goTo(clientHref(id)),
      })),
      ...families.flatMap((family): Entry[] => {
        const agreed = agreedRevision(family);
        if (!agreed) return [];
        const title = agreed.title.trim() || t('quotes.untitled');
        const hint = [formatQuoteNumber(agreed), clientName(agreed.client)]
          .filter(Boolean)
          .join(' · ');
        const entry = (page: string, icon: Entry['icon'], href: string): Entry => ({
          ...{ id: href, group: 'jobs', icon, hint },
          ...{ label: `${page}: ${title}`, run: goTo(href) },
        });
        return [
          entry(t('payments.title'), 'wallet', paymentsHref(family.number)),
          ...(isMarginHidden ? [] : [entry(t('job.title'), 'chart', jobHref(family.number))]),
        ];
      }),
      ...catalog.map((item): Entry => ({
        ...{ id: `catalog:${item.id}`, group: 'catalog', icon: 'library' },
        ...{ label: item.title, hint: formatMoney(item.unitPrice, item.currency) },
        run: () => {
          targets.catalogItem(item);
        },
      })),
      ...templates.map((template): Entry => ({
        ...{ id: `template:${template.id}`, group: 'templates', icon: 'template' },
        ...{ label: template.name, hint: t('palette.template') },
        run: () => {
          targets.createQuote(template);
        },
      })),
    ];
  }, [
    t,
    language,
    formatMoney,
    quotes,
    clients,
    catalog,
    templates,
    isMarginHidden,
    pageCommands,
    targets,
  ]);
}
