import type { ReactNode } from 'react';
import type {
  Comparison,
  EntryChange,
  Field,
  FieldChange,
  TotalChange,
  Value,
} from '../../domain/comparison';
import { formatDue, formatPeriod, packageName } from '../../document/text';
import { LANGUAGE_NAMES, type I18n, type MessageKey } from '../../i18n';
import { useI18n } from '../../i18n/useI18n';

const LABELS: Record<Field, MessageKey> = {
  title: 'compare.field.title',
  issueDate: 'editor.issueDate',
  validUntil: 'editor.validUntil',
  language: 'editor.language',
  currency: 'editor.currency',
  discount: 'editor.discount',
  withholding: 'detail.withholding',
  signature: 'doc.signature',
  senderSignature: 'doc.signature.image',
  bank: 'doc.bank',
  package: 'packages.default',
  packages: 'packages.title',
  recommended: 'packages.recommended',
  netTotal: 'doc.netTotal',
  payable: 'detail.payable',
  description: 'editor.item.description',
  section: 'compare.field.section',
  inclusion: 'editor.item.inclusion',
  quantity: 'doc.column.quantity',
  unitPrice: 'doc.column.unitPrice',
  tax: 'doc.column.tax',
  net: 'doc.column.amount',
  share: 'doc.column.share',
  amount: 'doc.column.amountDue',
  due: 'doc.column.due',
  period: 'compare.field.period',
  deliverables: 'compare.field.deliverables',
  skipWeekends: 'editor.schedule.skipWeekends',
  notes: 'doc.notes',
  terms: 'doc.terms',
  company: 'party.company',
  name: 'party.name',
  email: 'party.email',
  phone: 'party.phone',
  website: 'party.website',
  address: 'party.address',
  taxOffice: 'party.taxOffice',
  taxNumber: 'party.taxNumber',
};

const EMPTY = '–';

function formatValue(value: Value | null, i18n: I18n): string {
  const { t } = i18n;
  switch (value?.kind) {
    case undefined:
      return EMPTY;
    case 'text':
      return value.text;
    case 'date':
      return i18n.formatDate(value.date);
    case 'money':
      return i18n.formatMoney(value.amount, value.currency);
    case 'rate':
      return i18n.formatRate(value.rateBps);
    case 'quantity':
      return i18n.formatQuantity(value.quantityMilli, value.unit);
    case 'inclusion':
      return t(`editor.item.inclusion.${value.inclusion}`);
    case 'section':
      return value.title || t('compare.untitledSection');
    case 'package':
      return packageName(value, i18n);
    case 'packages':
      return value.isAll
        ? t('packages.all')
        : value.packages.map((tier) => packageName(tier, i18n)).join(', ');
    case 'due':
      return formatDue(value.due, i18n);
    case 'period':
      return formatPeriod(value.period, i18n);
    case 'language':
      return LANGUAGE_NAMES[value.language];
    case 'currency':
      return value.currency;
    case 'switch':
      return t(value.isOn ? 'compare.yes' : 'compare.no');
  }
}

/** The numbers of the two revisions, older first. */
type Names = [before: string, after: string];

interface RowProps {
  label: string;
  names: Names;
  before: string;
  after: string;
  /** Given for amounts, which are then aligned to the right. */
  difference?: string;
  strong?: boolean;
}

/** On narrow screens the label moves above the values. */
function Row({ label, names, before, after, difference, strong = false }: RowProps) {
  const isAmount = difference !== undefined;
  const value = `min-w-0 break-words whitespace-pre-line ${isAmount ? 'text-right tabular-nums' : ''}`;
  return (
    <div
      className={`grid gap-x-4 gap-y-0.5 py-2 ${isAmount ? 'grid-cols-3 sm:grid-cols-[minmax(0,1fr)_8.5rem_8.5rem_8.5rem]' : 'grid-cols-2 sm:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)]'} ${strong ? 'font-semibold' : ''}`}
    >
      <dt
        className={`sm:col-span-1 ${isAmount ? 'col-span-3' : 'col-span-2'} ${strong ? '' : 'text-stone-600'}`}
      >
        {label}
      </dt>
      <dd className={value}>
        <span className="sr-only">{names[0]}: </span>
        {before}
      </dd>
      <dd className={value}>
        <span className="sr-only">{names[1]}: </span>
        {after}
      </dd>
      {isAmount && <dd className={value}>{difference}</dd>}
    </div>
  );
}

/** Says which column is which. Each value repeats it for screen readers. */
function ColumnNames({ names, difference }: { names: Names; difference?: string }) {
  const isAmount = difference !== undefined;
  return (
    <div
      aria-hidden="true"
      className={`grid gap-x-4 border-b border-stone-200 pb-1.5 text-xs font-medium text-stone-600 tabular-nums ${isAmount ? 'grid-cols-3 text-right sm:grid-cols-[minmax(0,1fr)_8.5rem_8.5rem_8.5rem]' : 'grid-cols-2 sm:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)]'}`}
    >
      <span className="sm:col-start-2">{names[0]}</span>
      <span>{names[1]}</span>
      {isAmount && <span>{difference}</span>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-4 text-sm sm:p-5">
      <h2 className="mb-3 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function FieldRows({ changes, names }: { changes: FieldChange[]; names: Names }) {
  const i18n = useI18n();
  return (
    <dl className="divide-y divide-stone-100">
      {changes.map(({ field, before, after }) => (
        <Row
          key={field}
          label={i18n.t(LABELS[field])}
          names={names}
          before={formatValue(before, i18n)}
          after={formatValue(after, i18n)}
        />
      ))}
    </dl>
  );
}

const KIND_COLORS: Record<EntryChange['kind'], string> = {
  added: 'bg-emerald-100 text-emerald-900',
  removed: 'bg-red-100 text-red-900',
  changed: 'bg-sky-100 text-sky-900',
};

function Entries({
  entries,
  names,
  untitled,
}: {
  entries: EntryChange[];
  names: Names;
  untitled: string;
}) {
  const { t } = useI18n();
  return entries.map(({ id, kind, title, fields }) => (
    <div key={id} className="mt-4 first-of-type:mt-3">
      <h3 className="flex flex-wrap items-center gap-2 font-semibold">
        <span className="min-w-0 break-words">{title.trim() || untitled}</span>
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${KIND_COLORS[kind]}`}>
          {t(`compare.${kind}`)}
        </span>
      </h3>
      {/* The heading already gives the title of an added or removed entry. */}
      <FieldRows
        changes={kind === 'changed' ? fields : fields.filter(({ field }) => field !== 'title')}
        names={names}
      />
    </div>
  ));
}

function Totals({ comparison, names }: { comparison: Comparison; names: Names }) {
  const { t, formatMoney, formatRate } = useI18n();
  const { before: oldCurrency, after: newCurrency } = comparison.currencies;
  const isComparable = oldCurrency === newCurrency;
  const label = ({ kind, rateBps }: TotalChange) =>
    kind === 'tax'
      ? t('doc.tax', { rate: formatRate(rateBps ?? 0) })
      : t(kind === 'withholding' ? 'detail.withholding' : `doc.${kind}`);
  const difference = ({ before, after }: TotalChange) => {
    if (!isComparable) return EMPTY;
    const amount = after - before;
    return `${amount > 0 ? '+' : ''}${formatMoney(amount, newCurrency)}`;
  };
  return (
    <Group title={t('totals.title')}>
      {!isComparable && <p className="mb-3 text-stone-700">{t('compare.currencyChanged')}</p>}
      <ColumnNames names={names} difference={t('compare.difference')} />
      <dl className="divide-y divide-stone-100">
        {comparison.totals.map((total) => (
          <Row
            key={`${total.kind}-${total.rateBps ?? ''}`}
            label={label(total)}
            names={names}
            before={formatMoney(total.before, oldCurrency)}
            after={formatMoney(total.after, newCurrency)}
            difference={difference(total)}
            strong={total.kind === 'payable'}
          />
        ))}
      </dl>
    </Group>
  );
}

/** Safe to show to a client: a `Comparison` contains no costs, whether they are hidden or not. */
export function ComparisonView({ comparison, names }: { comparison: Comparison; names: Names }) {
  const { t } = useI18n();
  const {
    details,
    client,
    sender,
    sections,
    packages,
    items,
    schedule,
    milestones,
    stages,
    texts,
  } = comparison;
  const columnNames = <ColumnNames names={names} />;
  const fieldGroup = (title: string, changes: FieldChange[]) =>
    changes.length > 0 && (
      <Group title={title}>
        {columnNames}
        <FieldRows changes={changes} names={names} />
      </Group>
    );
  return (
    <div className="space-y-4">
      {!comparison.hasChanges && (
        <p className="rounded-lg bg-sky-100 px-4 py-3 text-sm font-medium text-sky-950">
          {t('compare.same')}
        </p>
      )}
      <Totals comparison={comparison} names={names} />
      {fieldGroup(t('editor.general'), details)}
      {fieldGroup(t('editor.client'), client)}
      {fieldGroup(t('editor.sender'), sender)}
      {packages.length > 0 && (
        <Group title={t('packages.title')}>
          {columnNames}
          <Entries entries={packages} names={names} untitled={t('packages.untitled')} />
        </Group>
      )}
      {(sections.length > 0 || items.length > 0) && (
        <Group title={t('editor.items')}>
          {columnNames}
          {sections.length > 0 && (
            <dl className="divide-y divide-stone-100">
              {sections.map(({ id, before, after }) => (
                <Row
                  key={id}
                  label={t('editor.section.title')}
                  names={names}
                  before={before || EMPTY}
                  after={after || EMPTY}
                />
              ))}
            </dl>
          )}
          <Entries entries={items} names={names} untitled={t('doc.untitledItem')} />
        </Group>
      )}
      {(schedule.length > 0 || milestones.length > 0) && (
        <Group title={t('editor.schedule')}>
          {columnNames}
          <FieldRows changes={schedule} names={names} />
          <Entries entries={milestones} names={names} untitled={t('doc.untitledMilestone')} />
        </Group>
      )}
      {stages.length > 0 && (
        <Group title={t('editor.payment')}>
          {columnNames}
          <Entries entries={stages} names={names} untitled={t('compare.untitledStage')} />
        </Group>
      )}
      {fieldGroup(t('editor.texts'), texts)}
    </div>
  );
}
