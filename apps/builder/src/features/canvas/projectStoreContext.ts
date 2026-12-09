import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ProjectStore } from './projectStore';

/**
 * React context providing the canvas project store to descendant components.
 */
export const ProjectStoreContext = createContext<ProjectStore | null>(null);

/**
 * Returns the project store from the nearest provider.
 *
 * @throws If called outside a {@link ProjectStoreContext} provider.
 */
export function useProjectStore() {
  const store = useContext(ProjectStoreContext);
  if (!store)
    throw new Error('useProjectStore must be used inside ProjectStoreProvider');
  return store;
}

/**
 * Subscribes a component to the store's latest project snapshot.
 *
 * @param store - Store whose changes should trigger a render.
 * @returns The latest project snapshot.
 */
export function useProjectSnapshot(store: ProjectStore) {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
}
