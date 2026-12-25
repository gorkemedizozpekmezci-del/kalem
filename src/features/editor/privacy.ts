import { create } from 'zustand';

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

export function toggleMargin() {
  const isMarginHidden = !usePrivacy.getState().isMarginHidden;
  usePrivacy.setState({ isMarginHidden });
  try {
    localStorage.setItem(STORAGE_KEY, String(isMarginHidden));
  } catch {
    // Without storage the choice still holds until the page is closed.
  }
}
