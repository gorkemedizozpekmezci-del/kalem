import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { useModal } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { findEntries, indexEntries, type Entry } from './search';
import { usePaletteEntries, type PaletteTargets } from './usePaletteEntries';

interface CommandPaletteProps {
  targets: PaletteTargets;
  onClose: () => void;
}

/**
 * One field to find quotes, clients, prices and actions. The focus stays in the field; the arrow
 * keys move through the list, as in any combobox.
 */
export function CommandPalette({ targets, onClose }: CommandPaletteProps) {
  const { t } = useI18n();
  const { props } = useModal(onClose);
  const entries = usePaletteEntries(targets);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const indexed = useMemo(() => indexEntries(entries), [entries]);
  const groups = useMemo(() => findEntries(indexed, query), [indexed, query]);
  const found = groups.flatMap((group) => group.entries);
  const active = Math.min(chosen, found.length - 1);
  const optionId = (index: number) => `${listId}-${index}`;

  useLayoutEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: active === 0 ? 'end' : 'nearest' });
  }, [active, groups]);

  /** Closed first, so that the focus is back on the page when the choice opens a dialog. */
  const run = (entry: Entry | undefined) => {
    if (!entry) return;
    flushSync(onClose);
    entry.run();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step !== undefined && found.length > 0) {
      event.preventDefault();
      setChosen((active + step + found.length) % found.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(found[active]);
    }
  };

  return (
    <dialog
      {...props}
      aria-label={t('palette.title')}
      className="mx-auto mt-[max(1rem,10dvh)] mb-auto w-[min(40rem,calc(100vw-2rem))] rounded-lg bg-white p-0 text-left text-sm text-stone-900 shadow-xl backdrop:bg-stone-900/40 print:hidden"
      onClick={(event) => {
        // The dialog itself has no padding, so this can only be the area around it.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[min(32rem,80dvh)] flex-col">
        <div className="flex items-center gap-2 border-b border-stone-200 py-2 pr-2 pl-4">
          <Icon name="search" className="shrink-0 text-stone-600" />
          <input
            type="text"
            role="combobox"
            aria-label={t('palette.title')}
            aria-expanded={found.length > 0}
            aria-controls={found.length > 0 ? listId : undefined}
            aria-activedescendant={found.length > 0 ? optionId(active) : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            placeholder={t('palette.placeholder')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setChosen(0);
            }}
            onKeyDown={onKeyDown}
            className="min-h-10 min-w-0 flex-1 rounded-sm text-base placeholder:text-stone-500"
          />
          <Button
            variant="quiet"
            className="px-2!"
            aria-label={t('common.close')}
            onClick={onClose}
          >
            <Icon name="cross" />
          </Button>
        </div>
        {found.length > 0 && (
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={t('palette.results')}
            className="min-h-0 overflow-y-auto overscroll-contain p-2"
          >
            {groups.map(({ group, entries: members }) => (
              <div key={group} role="group" aria-labelledby={`${listId}-${group}`}>
                <p
                  id={`${listId}-${group}`}
                  className="px-2.5 pt-2 pb-1 text-xs font-medium text-stone-600"
                >
                  {t(`palette.group.${group}`)}
                </p>
                {members.map((entry) => {
                  const position = found.indexOf(entry);
                  return (
                    <div
                      key={entry.id}
                      id={optionId(position)}
                      role="option"
                      aria-selected={position === active}
                      className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 aria-selected:bg-brand aria-selected:text-white"
                      // The focus stays in the field.
                      onMouseDown={(event) => {
                        event.preventDefault();
                      }}
                      // Not on "enter", which also happens when the list moves under the pointer.
                      onMouseMove={() => {
                        if (position !== active) setChosen(position);
                      }}
                      onClick={() => {
                        run(entry);
                      }}
                    >
                      <Icon name={entry.icon} className="shrink-0" />
                      <span className="min-w-0 truncate font-medium">{entry.label}</span>{' '}
                      {entry.hint && (
                        <span className="ml-auto max-w-1/2 shrink-0 truncate text-xs opacity-85">
                          {entry.hint}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        <p role="status" className={found.length > 0 ? 'sr-only' : 'px-4 py-8 text-center'}>
          {found.length > 0 ? t('palette.count', { count: found.length }) : t('palette.empty')}
        </p>
        <p
          aria-hidden="true"
          className="border-t border-stone-200 px-4 py-2 text-xs text-stone-600 pointer-coarse:hidden"
        >
          {t('palette.keys')}
        </p>
      </div>
    </dialog>
  );
}
