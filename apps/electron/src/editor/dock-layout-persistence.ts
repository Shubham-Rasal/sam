import type { SerializedDockview } from 'dockview';

/** localStorage key for Dockview panel arrangement (split sizes, tab order, etc.). */
export const EDITOR_DOCK_LAYOUT_STORAGE_KEY = 'sam.editorDockLayout.v1';

const REQUIRED_PANEL_IDS = ['agent', 'properties', 'clipbin', 'player', 'timeline'] as const;

function hasPanelsRecord(data: unknown): data is { panels: Record<string, unknown> } {
  return (
    typeof data === 'object' &&
    data !== null &&
    'panels' in data &&
    typeof (data as { panels: unknown }).panels === 'object' &&
    (data as { panels: unknown }).panels !== null
  );
}

/** True if JSON looks like a full SAM editor dock (all five panels present). */
export function isValidSavedDockLayout(data: unknown): data is SerializedDockview {
  if (!hasPanelsRecord(data)) return false;
  const { panels } = data;
  for (const id of REQUIRED_PANEL_IDS) {
    const p = panels[id];
    if (p === null || typeof p !== 'object') return false;
  }
  return true;
}

export function loadSavedDockLayout(): SerializedDockview | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(EDITOR_DOCK_LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidSavedDockLayout(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveDockLayout(data: SerializedDockview): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(EDITOR_DOCK_LAYOUT_STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* quota / private mode */
  }
}

export function clearSavedDockLayout(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(EDITOR_DOCK_LAYOUT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
