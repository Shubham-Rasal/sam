import type { EditSpec } from './types';
import { normalizeSpec } from './spec-utils';

const MAX_HISTORY = 200;
/** Rapid changes with the same key (a slider, an on-canvas drag) become one undo step. */
const COALESCE_MS = 800;
const AGENT_UNDO_STACK_MAX = 40;

export interface CommitOptions {
  coalesceKey?: string;
}

export type EditStore = ReturnType<typeof createEditStore>;

/**
 * Centralized timeline edit state with user undo/redo and a separate agent undo stack.
 */
export function createEditStore(initialSpec: EditSpec) {
  let spec = normalizeSpec(initialSpec);
  let history: EditSpec[] = [spec];
  let historyIndex = 0;
  const listeners = new Set<() => void>();
  let agentUndoStack: EditSpec[] = [];
  let lastKey: string | null = null;
  let lastKeyAt = 0;

  const notify = () => {
    listeners.forEach((l) => l());
  };

  const commit = (
    updater: EditSpec | ((prev: EditSpec) => EditSpec),
    options: CommitOptions = {}
  ) => {
    const raw = typeof updater === 'function' ? updater(spec) : updater;
    if (raw === spec) return; // Nothing changed: no empty undo step.
    const next = normalizeSpec(raw);
    const now = Date.now();
    const key = options.coalesceKey ?? null;
    const merge =
      key != null &&
      key === lastKey &&
      now - lastKeyAt < COALESCE_MS &&
      historyIndex > 0 &&
      historyIndex === history.length - 1;
    lastKey = key;
    lastKeyAt = now;
    const keepTo = merge ? historyIndex : historyIndex + 1;
    const newHist = [...history.slice(0, keepTo), next].slice(-MAX_HISTORY);
    history = newHist;
    historyIndex = newHist.length - 1;
    spec = next;
    notify();
  };

  /** Replace spec without adding a history entry (e.g. agent undo restore). */
  const replace = (next: EditSpec) => {
    spec = normalizeSpec(next);
    history = [spec];
    historyIndex = 0;
    notify();
  };

  const loadProject = (loaded: EditSpec) => {
    lastKey = null;
    spec = normalizeSpec(loaded);
    history = [spec];
    historyIndex = 0;
    agentUndoStack = [];
    notify();
  };

  const undo = () => {
    if (historyIndex <= 0) return;
    lastKey = null;
    historyIndex--;
    spec = history[historyIndex];
    notify();
  };

  const redo = () => {
    if (historyIndex >= history.length - 1) return;
    lastKey = null;
    historyIndex++;
    spec = history[historyIndex];
    notify();
  };

  const getCanUndo = () => historyIndex > 0;
  const getCanRedo = () => historyIndex < history.length - 1;

  const cloneSpec = (s: EditSpec): EditSpec =>
    typeof structuredClone === 'function'
      ? structuredClone(s)
      : (JSON.parse(JSON.stringify(s)) as EditSpec);

  const pushAgentSnapshot = () => {
    agentUndoStack.push(cloneSpec(spec));
    if (agentUndoStack.length > AGENT_UNDO_STACK_MAX) {
      agentUndoStack.shift();
    }
  };

  const agentUndo = () => {
    const prev = agentUndoStack.pop();
    if (prev) {
      spec = normalizeSpec(prev);
      // Preserve user undo/redo history: append restore as a normal history entry (do not wipe).
      const newHist = [...history.slice(0, historyIndex + 1), spec].slice(-MAX_HISTORY);
      history = newHist;
      historyIndex = newHist.length - 1;
      notify();
    }
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const getSpec = () => spec;

  return {
    getSpec,
    subscribe,
    commit,
    replace,
    loadProject,
    undo,
    redo,
    getCanUndo,
    getCanRedo,
    pushAgentSnapshot,
    agentUndo,
  };
}
