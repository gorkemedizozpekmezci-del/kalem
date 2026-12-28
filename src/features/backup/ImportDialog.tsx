import { useRef, useState } from 'react';
import {
  parseBackup,
  planImport,
  resolveImport,
  type Backup,
  type BackupError,
  type ConflictDecision,
} from '../../domain/backup';
import { countEntries, planLibraryImport } from '../../domain/library';
import type { QuoteFamily } from '../../domain/lifecycle';
import { hasNoOwnData } from '../../domain/samples';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { CheckboxField } from '../../ui/fields';
import { runAction, showNotice } from '../../ui/notice';
import { useWorkspace, workspace } from '../workspace';

const DECISIONS: ConflictDecision[] = ['skip', 'copy', 'replace'];
const MAX_LISTED_ISSUES = 8;

type Step =
  | { kind: 'choose' }
  | { kind: 'error'; error: BackupError | { code: 'unreadable' } }
  | { kind: 'review'; backup: Backup };

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const [decisions, setDecisions] = useState<ReadonlyMap<string, ConflictDecision>>(new Map());
  const [replacesLibrary, setReplacesLibrary] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const readFile = async (file: File) => {
    setDecisions(new Map());
    setReplacesLibrary(false);
    try {
      const parsed = parseBackup(await file.text());
      setStep(
        parsed.ok
          ? { kind: 'review', backup: parsed.backup }
          : { kind: 'error', error: parsed.error },
      );
    } catch {
      setStep({ kind: 'error', error: { code: 'unreadable' } });
    }
  };

  const confirm = (backup: Backup) => {
    setIsSaving(true);
    runAction(
      t,
      () =>
        workspace.importBackup(backup, decisions, replacesLibrary).finally(() => {
          setIsSaving(false);
        }),
      ({ library, added, copied, replaced, skipped, unchanged }) => {
        onClose();
        const texts = [t('notice.imported', { added, copied, replaced, skipped, unchanged })];
        if (Object.values(library).some((count) => count > 0)) {
          texts.push(t('notice.importedLibrary', library));
        }
        showNotice('success', texts.join(' '));
      },
    );
  };

  return (
    <Dialog
      title={t('import.title')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant={step.kind === 'review' ? 'secondary' : 'primary'}
            onClick={() => fileInput.current?.click()}
          >
            {t(step.kind === 'choose' ? 'import.choose' : 'import.chooseOther')}
          </Button>
          {step.kind === 'review' && (
            <Button
              variant="primary"
              disabled={isSaving}
              onClick={() => {
                confirm(step.backup);
              }}
            >
              {t('import.confirm')}
            </Button>
          )}
        </>
      }
    >
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        aria-label={t('import.choose')}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ''; // Lets the same file be chosen again after fixing it.
          if (file) void readFile(file);
        }}
      />
      {step.kind === 'choose' && <p>{t('import.intro')}</p>}
      {step.kind === 'error' && <ImportError error={step.error} />}
      {step.kind === 'review' && (
        <ImportReview
          backup={step.backup}
          decisions={decisions}
          onDecide={setDecisions}
          replacesLibrary={replacesLibrary}
          onReplaceLibrary={setReplacesLibrary}
        />
      )}
    </Dialog>
  );
}

function ImportError({ error }: { error: BackupError | { code: 'unreadable' } }) {
  const { t } = useI18n();
  const issues = error.code === 'invalid' ? error.issues : [];
  return (
    <div role="alert" className="rounded-md bg-red-50 px-3 py-2.5 text-red-900">
      <p className="font-medium">{t(`import.error.${error.code}`)}</p>
      {issues.length > 0 && (
        <ul className="mt-2 list-disc pl-5">
          {issues.slice(0, MAX_LISTED_ISSUES).map((issue, index) => (
            <li key={index} className="break-all">
              {issue.quote ?? t('import.error.outside')}: <code>{issue.field}</code>
            </li>
          ))}
        </ul>
      )}
      {issues.length > MAX_LISTED_ISSUES && (
        <p className="mt-2">
          {t('import.error.more', { count: issues.length - MAX_LISTED_ISSUES })}
        </p>
      )}
    </div>
  );
}

interface ImportReviewProps {
  backup: Backup;
  decisions: ReadonlyMap<string, ConflictDecision>;
  onDecide: (decisions: ReadonlyMap<string, ConflictDecision>) => void;
  replacesLibrary: boolean;
  onReplaceLibrary: (replaces: boolean) => void;
}

function ImportReview({
  backup,
  decisions,
  onDecide,
  replacesLibrary,
  onReplaceLibrary,
}: ImportReviewProps) {
  const { t } = useI18n();
  const existing = useWorkspace((state) => state);
  const plan = planImport(existing, backup);
  const library = backup.kind === 'workspace' ? planLibraryImport(existing, backup) : null;
  const newEntries = library ? countEntries(library.added) : 0;
  const differentEntries = library ? countEntries(library.different) : 0;
  // Depends on the decisions, because a quote that is not taken cannot be linked either.
  const { linked } = resolveImport(existing, backup, decisions, {
    newId: () => 'preview',
    year: new Date().getFullYear(),
    replaceLibrary: replacesLibrary,
  }).summary;
  const decisionFor = (number: string) => decisions.get(number) ?? 'skip';
  const numbers = plan.conflicts.map(({ incoming }) => incoming.number);
  const counts = [
    ['added', plan.added.length],
    ['conflicts', plan.conflicts.length],
    ['unchanged', plan.unchanged.length],
  ] as const;

  return (
    <>
      <dl className="grid grid-cols-3 gap-3">
        {counts.map(([key, count]) => (
          <div key={key} className="rounded-md bg-stone-100 px-3 py-2">
            <dt className="text-xs text-stone-700">{t(`import.count.${key}`)}</dt>
            <dd className="text-xl font-semibold text-stone-900 tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
      {newEntries + differentEntries > 0 && (
        <p className="mt-3">
          {t('import.library', { added: newEntries, different: differentEntries })}
        </p>
      )}
      {differentEntries > 0 && (
        <CheckboxField
          label={t('import.library.replace')}
          checked={replacesLibrary}
          onChange={onReplaceLibrary}
        />
      )}
      {linked > 0 && <p className="mt-3">{t('import.links', { count: linked })}</p>}
      {plan.added.length + plan.conflicts.length + newEntries + differentEntries + linked === 0 && (
        <p className="mt-3">{t('import.nothing')}</p>
      )}
      {backup.kind === 'workspace' && hasNoOwnData(existing) && (
        <p className="mt-3">{t('import.settingsRestored')}</p>
      )}

      {plan.conflicts.length > 0 && (
        <section className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-stone-900">{t('import.conflicts')}</h3>
            {plan.conflicts.length > 1 && (
              <div
                role="group"
                aria-label={t('import.applyToAll')}
                className="flex flex-wrap items-center gap-1"
              >
                <span className="mr-1 text-xs text-stone-600">{t('import.applyToAll')}:</span>
                {DECISIONS.map((decision) => (
                  <Button
                    key={decision}
                    aria-pressed={numbers.every((number) => decisionFor(number) === decision)}
                    className="aria-pressed:border-brand aria-pressed:bg-brand-tint"
                    onClick={() => {
                      onDecide(new Map(numbers.map((number) => [number, decision])));
                    }}
                  >
                    {t(`import.decision.${decision}`)}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <ul className="mt-2 divide-y divide-stone-200 border-y border-stone-200">
            {plan.conflicts.map(({ incoming, local }) => (
              <li
                key={incoming.number}
                className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center"
              >
                <div>
                  <p className="font-medium text-stone-900 tabular-nums">{incoming.number}</p>
                  <FamilySummary label={t('import.inFile')} family={incoming} />
                  {local.map((family) => (
                    <FamilySummary key={family.number} label={t('import.here')} family={family} />
                  ))}
                </div>
                <select
                  value={decisionFor(incoming.number)}
                  aria-label={t('import.decisionFor', { number: incoming.number })}
                  onChange={(event) => {
                    const decision = event.target.value as ConflictDecision;
                    onDecide(new Map(decisions).set(incoming.number, decision));
                  }}
                  className="min-h-9 rounded-md border border-field bg-white px-2"
                >
                  {DECISIONS.map((decision) => (
                    <option key={decision} value={decision}>
                      {t(`import.decision.${decision}`)}
                    </option>
                  ))}
                </select>
              </li>
            ))}
          </ul>
          {numbers.some((number) => decisionFor(number) === 'replace') && (
            <p className="mt-3 rounded-md bg-red-50 px-3 py-2.5 font-medium text-red-900">
              {t('import.replaceWarning')}
            </p>
          )}
        </section>
      )}
    </>
  );
}

function FamilySummary({ label, family }: { label: string; family: QuoteFamily }) {
  const { t, formatDateTime } = useI18n();
  return (
    <p className="text-xs text-stone-700">
      <span className="font-medium">{label}:</span>{' '}
      {t('import.version', {
        title: family.current.title || t('quotes.untitled'),
        date: formatDateTime(family.current.updatedAt),
        count: family.previous.length + 1,
      })}
    </p>
  );
}
