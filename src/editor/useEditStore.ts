import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { EditSpec } from './types';
import { createEditStore, type EditStore } from './edit-store';

/**
 * React binding for {@link createEditStore}. One store instance per VideoEditor mount.
 */
export function useEditStore(initialSpec: EditSpec) {
  const storeRef = useRef<EditStore | null>(null);
  if (!storeRef.current) {
    storeRef.current = createEditStore(initialSpec);
  }
  const store = storeRef.current;

  const spec = useSyncExternalStore(store.subscribe, store.getSpec, store.getSpec);

  const commit = useCallback(
    (updater: EditSpec | ((prev: EditSpec) => EditSpec)) => {
      store.commit(updater);
    },
    [store]
  );

  const undo = useCallback(() => store.undo(), [store]);
  const redo = useCallback(() => store.redo(), [store]);
  const loadProject = useCallback((s: EditSpec) => store.loadProject(s), [store]);
  const replace = useCallback((s: EditSpec) => store.replace(s), [store]);

  const canUndo = store.getCanUndo();
  const canRedo = store.getCanRedo();

  return {
    store,
    spec,
    commit,
    undo,
    redo,
    loadProject,
    replace,
    canUndo,
    canRedo,
    pushAgentSnapshot: store.pushAgentSnapshot,
    agentUndo: store.agentUndo,
  };
}
