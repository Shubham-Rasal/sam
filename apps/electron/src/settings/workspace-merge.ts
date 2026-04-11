import { clampEditorLayoutPrefs, clampPartialEditorLayout } from './global-settings';
import type { EditorLayoutPrefs, WorkspaceSettingsFile } from './types';

export function mergeLayoutWithGlobal(
  global: EditorLayoutPrefs,
  override?: Partial<EditorLayoutPrefs> | null
): EditorLayoutPrefs {
  if (!override) return { ...global };
  return clampEditorLayoutPrefs({ ...global, ...override });
}

export function normalizeWorkspaceSettingsFile(raw: unknown): WorkspaceSettingsFile {
  if (!raw || typeof raw !== 'object') return { version: 1 };
  const o = raw as Record<string, unknown>;
  const rawAm = o.defaultAgentMode;
  const defaultAgentMode =
    rawAm === 'edit' || rawAm === 'explore'
      ? rawAm
      : rawAm === 'studio'
        ? 'explore'
        : undefined;
  const defaultActiveTab =
    o.defaultActiveTab === 'timeline' || o.defaultActiveTab === 'studio'
      ? o.defaultActiveTab
      : undefined;
  let layoutOverride: Partial<EditorLayoutPrefs> | undefined;
  if (o.layoutOverride && typeof o.layoutOverride === 'object') {
    layoutOverride = clampPartialEditorLayout(o.layoutOverride as Partial<EditorLayoutPrefs>);
    if (Object.keys(layoutOverride).length === 0) layoutOverride = undefined;
  }
  return {
    version: 1,
    defaultAgentMode,
    defaultActiveTab,
    layoutOverride,
  };
}
