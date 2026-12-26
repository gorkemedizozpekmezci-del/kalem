/** The lowest margin the author wants, remembered in this browser only. Not part of any quote. */
import { useState } from 'react';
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

export function useRedLine(): [redLineBps: number, setRedLine: (basisPoints: number) => void] {
  const [redLineBps, setValue] = useState(read);
  const setRedLine = (basisPoints: number) => {
    setValue(basisPoints);
    try {
      localStorage.setItem(STORAGE_KEY, String(basisPoints));
    } catch {
      // Without storage it still holds until the desk is closed.
    }
  };
  return [redLineBps, setRedLine];
}
