import { useEffect } from 'react';

/** Ctrl+K in a text field of a Mac deletes to the end of the line, so only Cmd+K counts there. */
export const isApple = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

export const isPaletteShortcut = (
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>,
  onApple: boolean,
) =>
  event.key.toLowerCase() === 'k' &&
  event.ctrlKey === !onApple &&
  event.metaKey === onApple &&
  !event.altKey &&
  !event.shiftKey;

/** Runs unless a dialog is open, the presentation included, or the page is being printed. */
export function usePaletteShortcut(open: () => void) {
  useEffect(() => {
    let isPrinting = false;
    const startPrinting = () => {
      isPrinting = true;
    };
    const stopPrinting = () => {
      isPrinting = false;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event, isApple())) return;
      // Even if there is nothing to open: the browser would go to its own search.
      event.preventDefault();
      if (event.repeat || isPrinting || document.querySelector('dialog[open]')) return;
      open();
    };
    window.addEventListener('beforeprint', startPrinting);
    window.addEventListener('afterprint', stopPrinting);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('beforeprint', startPrinting);
      window.removeEventListener('afterprint', stopPrinting);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);
}
