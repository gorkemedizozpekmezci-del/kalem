import { useEffect } from 'react';
import { create } from 'zustand';
import type { Entry } from './search';

export type PageCommand = Omit<Entry, 'group'>;

/** What can be done with what is open, such as the quote in the editor. */
export const usePageCommands = create<{ commands: readonly PageCommand[] }>(() => ({
  commands: [],
}));

/** Offers these in the palette for as long as the page is shown. */
export function useOfferedCommands(commands: readonly PageCommand[]) {
  // After every render, so that they always act on what is on the screen.
  useEffect(() => {
    usePageCommands.setState({ commands });
    return () => {
      usePageCommands.setState({ commands: [] });
    };
  });
}
