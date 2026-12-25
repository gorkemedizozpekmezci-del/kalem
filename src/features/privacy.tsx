import { create } from 'zustand';
import { useI18n } from '../i18n/useI18n';
import { Button } from '../ui/Button';

const STORAGE_KEY = 'kalem-hide-margin';

function read(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

/**
 * Hides costs and margins while someone else can see the screen. Kept outside the workspace so
 * that it applies at once, and remembered so that a reload does not reveal anything.
 */
export const usePrivacy = create<{ isMarginHidden: boolean }>(() => ({ isMarginHidden: read() }));

function toggleMargin() {
  const isMarginHidden = !usePrivacy.getState().isMarginHidden;
  usePrivacy.setState({ isMarginHidden });
  try {
    localStorage.setItem(STORAGE_KEY, String(isMarginHidden));
  } catch {
    // Without storage the choice still holds until the page is closed.
  }
}

/** On every screen, so that it can be switched on before a page with costs is opened. */
export function MarginToggle() {
  const { t } = useI18n();
  const isMarginHidden = usePrivacy((state) => state.isMarginHidden);
  return (
    <Button variant="quiet" onClick={toggleMargin}>
      {t(isMarginHidden ? 'editor.showMargin' : 'editor.hideMargin')}
    </Button>
  );
}
