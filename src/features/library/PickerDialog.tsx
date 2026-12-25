import { useState } from 'react';
import { foldForSearch } from '../../domain/search';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { SearchField } from '../../ui/fields';

export interface PickerEntry {
  id: string;
  title: string;
  detail: string;
  aside?: string;
}

interface PickerDialogProps {
  title: string;
  searchLabel: string;
  /** Shown while there is nothing to choose from. */
  emptyText: string;
  /** Groups without a match are left out. */
  groups: { title?: string; entries: PickerEntry[] }[];
  onPick: (id: string) => void;
  onClose: () => void;
}

/** One click on an entry picks it. */
export function PickerDialog({
  title,
  searchLabel,
  emptyText,
  groups,
  onPick,
  onClose,
}: PickerDialogProps) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const needle = foldForSearch(search.trim());
  const visible = groups
    .map((group) => ({
      ...group,
      entries: group.entries.filter((entry) =>
        foldForSearch(`${entry.title} ${entry.detail}`).includes(needle),
      ),
    }))
    .filter((group) => group.entries.length > 0);
  const isEmpty = groups.every((group) => group.entries.length === 0);

  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={<Button onClick={onClose}>{t('common.cancel')}</Button>}
    >
      {isEmpty ? (
        <p>{emptyText}</p>
      ) : (
        <>
          <SearchField label={searchLabel} value={search} onChange={setSearch} autoFocus />
          {visible.length === 0 && <p className="mt-4">{t('library.noMatch')}</p>}
          {visible.map((group, index) => (
            <section key={index} className="mt-4">
              {group.title !== undefined && (
                <h3 className="mb-1.5 text-xs font-medium text-stone-700">{group.title}</h3>
              )}
              <ul className="divide-y divide-stone-200 rounded-md border border-stone-200">
                {group.entries.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      className="flex w-full items-baseline justify-between gap-4 px-3 py-2.5 text-left -outline-offset-2 hover:bg-brand-tint"
                      onClick={() => {
                        onPick(entry.id);
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block font-medium break-words text-stone-900">
                          {entry.title}
                        </span>
                        {entry.detail !== '' && (
                          <span className="line-clamp-2 text-xs break-words text-stone-600">
                            {entry.detail}
                          </span>
                        )}
                      </span>
                      {entry.aside !== undefined && (
                        <span className="shrink-0 text-stone-900 tabular-nums">{entry.aside}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </Dialog>
  );
}
