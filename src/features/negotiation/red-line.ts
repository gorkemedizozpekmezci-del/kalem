/** The lowest margin the author wants, remembered in this browser only. Not part of any quote. */
import { create } from 'zustand';
import { DEFAULT_RED_LINE_BPS, MAX_RED_LINE_BPS } from '../../domain/negotiation';

const STORAGE_KEY = 'kalem-red-line';

function read(): number {
  try {
    const stored = localStorage.getItem(STORAGE_KEY) ?? '';
    const value = Number(stored);
    return /^\d{1,4}$/.test(stored) && value <= MAX_RED_LINE_BPS ? value : DEFAULT_RED_LINE_BPS;
  } catch {
    return DEFAULT_RED_LINE_BPS;
  }
}

/** Shared, so that everything that depends on it follows at once. */
const useStore = create<{ redLineBps: number }>(() => ({ redLineBps: read() }));

function setRedLine(redLineBps: number) {
  useStore.setState({ redLineBps });
  try {
    localStorage.setItem(STORAGE_KEY, String(redLineBps));
  } catch {
    // Without storage it still holds until the page is closed.
  }
}

export const useRedLine = () => [useStore((state) => state.redLineBps), setRedLine] as const;
