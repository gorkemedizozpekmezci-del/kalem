import { create } from 'zustand';
import type { I18n } from '../i18n';

export interface NoticeAction {
  label: string;
  run: () => void;
}

interface Notice {
  kind: 'success' | 'error';
  text: string;
  action?: NoticeAction;
}

const SUCCESS_VISIBLE_MS = 8_000;

export const useNotice = create<{ notice: Notice | null }>(() => ({ notice: null }));

let timer: ReturnType<typeof setTimeout> | undefined;

export function clearNotice() {
  clearTimeout(timer);
  useNotice.setState({ notice: null });
}

/** Errors stay until they are closed; everything else goes away by itself. */
export function showNotice(kind: Notice['kind'], text: string, action?: Notice['action']) {
  clearTimeout(timer);
  useNotice.setState({ notice: { kind, text, ...(action && { action }) } });
  if (kind === 'success') timer = setTimeout(clearNotice, SUCCESS_VISIBLE_MS);
}

/**
 * Runs a workspace action from an event handler. A failure becomes a visible notice; `onSuccess`
 * runs only when the change was really saved, so that is where a dialog may close: closing it any
 * earlier would throw away what was typed.
 */
export function runAction<T>(
  t: I18n['t'],
  action: () => Promise<T>,
  onSuccess: (result: T) => void = () => undefined,
  failure: 'common.saveFailed' | 'clientFile.failed' = 'common.saveFailed',
) {
  action().then(
    (result) => {
      clearNotice();
      onSuccess(result);
    },
    (error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      showNotice('error', t(failure, { reason }));
    },
  );
}
