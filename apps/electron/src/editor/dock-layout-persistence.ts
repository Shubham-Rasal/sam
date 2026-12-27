import type { SerializedDockview } from 'dockview';

/** localStorage key for Dockview panel arrangement (split sizes, tab order, etc.). */
export const EDITOR_DOCK_LAYOUT_STORAGE_KEY = 'sam.editorDockLayout.v1';
const APPLIED_SIZES_STORAGE_KEY = 'sam.editorDockLayout.appliedSizes';

/**
 * The sizes from Settings that the saved arrangement already has. A size is applied again only when it differs
 * from this, so dividers moved by hand stay where they are.
 */
export type AppliedSizes = { mediaWidth?: number; timelineHeight?: number };

const REQUIRED_PANEL_IDS = ['properties', 'clipbin', 'player', 'timeline'] as const;

function hasPanelsRecord(data: unknown): data is { panels: Record<string, unknown> } {
  return (
    typeof data === 'object' &&
    data !== null &&
    'panels' in data &&
    typeof (data as { panels: unknown }).panels === 'object' &&
    (data as { panels: unknown }).panels !== null
  );
}

/** True if JSON looks like a full SAM editor dock (all required panels present). */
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

export function saveDockLayout(data: SerializedDockview, sizes: AppliedSizes): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(EDITOR_DOCK_LAYOUT_STORAGE_KEY, JSON.stringify(data));
    localStorage.setItem(APPLIED_SIZES_STORAGE_KEY, JSON.stringify(sizes));
  } catch {
    /* quota / private mode */
  }
}

export function loadAppliedSizes(): AppliedSizes {
  try {
    const sizes: unknown = JSON.parse(localStorage.getItem(APPLIED_SIZES_STORAGE_KEY) ?? 'null');
    return sizes && typeof sizes === 'object' ? (sizes as AppliedSizes) : {};
  } catch {
    return {};
  }
}

/** Makes the sizes from Settings count again, over dividers moved by hand. */
export function forgetAppliedSizes(): void {
  localStorage.removeItem(APPLIED_SIZES_STORAGE_KEY);
}

export function clearSavedDockLayout(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(EDITOR_DOCK_LAYOUT_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
