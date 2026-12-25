import { useStore } from 'zustand';
import { createIndexedDbRepository } from '../../storage/repository';
import { createWorkspace, type WorkspaceState } from './store';

/** The app-wide workspace. */
export const workspace = createWorkspace({
  repository: createIndexedDbRepository(),
  now: () => new Date(),
  newId: () => crypto.randomUUID(),
});

export function useWorkspace<T>(selector: (state: WorkspaceState) => T): T {
  return useStore(workspace.store, selector);
}
