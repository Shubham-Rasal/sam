import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { EditSpec } from './types';
import { createEditStore, type CommitOptions, type EditStore } from './edit-store';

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
    (updater: EditSpec | ((prev: EditSpec) => EditSpec), options?: CommitOptions) => {
      store.commit(updater, options);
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
    /** Direct access for agent edit ack (getSpec after commit). */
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

/**
 * Subscribe to a derived slice of the edit spec so unrelated edits re-render fewer consumers.
 * Pass the same `store` instance from `useEditStore().store`.
 */
export function useEditStoreSelector<T>(
  store: EditStore,
  selector: (spec: EditSpec) => T,
  isEqual: (a: T, b: T) => boolean = Object.is
): T {
  const selRef = useRef(selector);
  selRef.current = selector;
  const eqRef = useRef(isEqual);
  eqRef.current = isEqual;
  const lastRef = useRef<T | undefined>(undefined);

  const getSnapshot = useCallback(() => {
    const next = selRef.current(store.getSpec());
    const prev = lastRef.current;
    if (prev !== undefined && eqRef.current(prev, next)) return prev;
    lastRef.current = next;
    return next;
  }, [store]);

  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
