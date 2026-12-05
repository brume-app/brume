import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ProjectStore } from './projectStore';

export const ProjectStoreContext = createContext<ProjectStore | null>(null);

export function useProjectStore() {
  const store = useContext(ProjectStoreContext);
  if (!store)
    throw new Error('useProjectStore must be used inside ProjectStoreProvider');
  return store;
}

export function useProjectSnapshot(store: ProjectStore) {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
}
