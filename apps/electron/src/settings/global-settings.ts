import type { AgentMainContext } from '../services/agent-provider';
import {
  CHAT_WIDTH_MAX,
  CHAT_WIDTH_MIN,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_EDITOR_LAYOUT,
  GLOBAL_SETTINGS_STORAGE_KEY,
  LEFT_PANEL_WIDTH_MAX,
  LEFT_PANEL_WIDTH_MIN,
  LEGACY_EDITOR_LAYOUT_KEY,
  LEGACY_PERF_KEY,
  TIMELINE_HEIGHT_MAX,
  TIMELINE_HEIGHT_MIN,
  type AgentProviderKind,
  type EditorLayoutPrefs,
  type GlobalSettings,
} from './types';

function readLayoutNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function clampEditorLayoutPrefs(partial: Partial<EditorLayoutPrefs>): EditorLayoutPrefs {
  return {
    timelineHeight: readLayoutNumber(
      partial.timelineHeight,
      DEFAULT_EDITOR_LAYOUT.timelineHeight,
      TIMELINE_HEIGHT_MIN,
      TIMELINE_HEIGHT_MAX
    ),
    chatWidth: readLayoutNumber(
      partial.chatWidth,
      DEFAULT_EDITOR_LAYOUT.chatWidth,
      CHAT_WIDTH_MIN,
      CHAT_WIDTH_MAX
    ),
    leftPanelWidth: readLayoutNumber(
      partial.leftPanelWidth,
      DEFAULT_EDITOR_LAYOUT.leftPanelWidth,
      LEFT_PANEL_WIDTH_MIN,
      LEFT_PANEL_WIDTH_MAX
    ),
  };
}

/** Clamp only keys that are present (for workspace layoutOverride). */
export function clampPartialEditorLayout(partial: Partial<EditorLayoutPrefs>): Partial<EditorLayoutPrefs> {
  const out: Partial<EditorLayoutPrefs> = {};
  if (partial.timelineHeight != null) {
    out.timelineHeight = readLayoutNumber(
      partial.timelineHeight,
      DEFAULT_EDITOR_LAYOUT.timelineHeight,
      TIMELINE_HEIGHT_MIN,
      TIMELINE_HEIGHT_MAX
    );
  }
  if (partial.chatWidth != null) {
    out.chatWidth = readLayoutNumber(
      partial.chatWidth,
      DEFAULT_EDITOR_LAYOUT.chatWidth,
      CHAT_WIDTH_MIN,
      CHAT_WIDTH_MAX
    );
  }
  if (partial.leftPanelWidth != null) {
    out.leftPanelWidth = readLayoutNumber(
      partial.leftPanelWidth,
      DEFAULT_EDITOR_LAYOUT.leftPanelWidth,
      LEFT_PANEL_WIDTH_MIN,
      LEFT_PANEL_WIDTH_MAX
    );
  }
  return out;
}

function parseEditorLayoutFromJson(raw: string | null): EditorLayoutPrefs | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<EditorLayoutPrefs>;
    return clampEditorLayoutPrefs(parsed);
  } catch {
    return null;
  }
}

let migrationRan = false;

/** One-time migration from legacy localStorage keys into the unified blob. */
export function migrateLegacyGlobalSettings(): void {
  if (typeof window === 'undefined' || migrationRan) return;
  migrationRan = true;
  try {
    if (localStorage.getItem(GLOBAL_SETTINGS_STORAGE_KEY)) return;

    const layout =
      parseEditorLayoutFromJson(localStorage.getItem(LEGACY_EDITOR_LAYOUT_KEY)) ??
      { ...DEFAULT_EDITOR_LAYOUT };

    const perf = localStorage.getItem(LEGACY_PERF_KEY) === '1';

    const merged: GlobalSettings = {
      ...DEFAULT_GLOBAL_SETTINGS,
      editorLayout: layout,
      performanceOverlayEnabled: perf,
    };
    localStorage.setItem(GLOBAL_SETTINGS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    /* quota / private mode */
  }
}

function readBinaryPath(value: unknown, fallback: string): string {
  return (typeof value === 'string' && value.trim()) || fallback;
}

function parseAgentProvider(value: unknown): AgentProviderKind {
  if (value === 'opencode' || value === 'codex' || value === 'claude') return value;
  return DEFAULT_GLOBAL_SETTINGS.agentProvider;
}

function parseAgentDefaultModels(value: unknown): GlobalSettings['agentDefaultModels'] {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(Object.entries(value).filter(([, id]) => typeof id === 'string'));
}

function parseGlobalSettings(raw: string | null): GlobalSettings | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<GlobalSettings>;
    if (o.version !== 1) return null;
    return {
      version: 1,
      performanceOverlayEnabled: Boolean(o.performanceOverlayEnabled),
      handEditingEnabled: o.handEditingEnabled === true,
      editorLayout: clampEditorLayoutPrefs(o.editorLayout ?? DEFAULT_EDITOR_LAYOUT),
      agentProvider: parseAgentProvider(o.agentProvider),
      // OpenCode was the default, so only another agent was certainly picked by hand.
      agentChosen: o.agentChosen ?? (o.agentProvider === 'codex' || o.agentProvider === 'claude'),
      // The older `agentModels` and `defaultModelId` held whatever was last picked in the chat, not a default.
      agentDefaultModels: parseAgentDefaultModels(o.agentDefaultModels),
      claudeBinaryPath: readBinaryPath(o.claudeBinaryPath, DEFAULT_GLOBAL_SETTINGS.claudeBinaryPath),
      codexBinaryPath: readBinaryPath(o.codexBinaryPath, DEFAULT_GLOBAL_SETTINGS.codexBinaryPath),
    };
  } catch {
    return null;
  }
}

export function readGlobalSettings(): GlobalSettings {
  migrateLegacyGlobalSettings();
  if (typeof window === 'undefined') return { ...DEFAULT_GLOBAL_SETTINGS };
  try {
    const parsed = parseGlobalSettings(localStorage.getItem(GLOBAL_SETTINGS_STORAGE_KEY));
    return parsed ?? { ...DEFAULT_GLOBAL_SETTINGS };
  } catch {
    return { ...DEFAULT_GLOBAL_SETTINGS };
  }
}

export function writeGlobalSettings(settings: GlobalSettings): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const normalized: GlobalSettings = {
      ...settings,
      editorLayout: clampEditorLayoutPrefs(settings.editorLayout),
    };
    localStorage.setItem(GLOBAL_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
    syncLegacyPerfKey(normalized.performanceOverlayEnabled);
    return true;
  } catch {
    return false;
  }
}

/** Keep URL/local `perf` in sync so PerformanceOverlay and devtools still work. */
function syncLegacyPerfKey(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(LEGACY_PERF_KEY, '1');
    else localStorage.removeItem(LEGACY_PERF_KEY);
  } catch {
    /* ignore */
  }
}

export function patchGlobalSettings(partial: Partial<GlobalSettings>): GlobalSettings {
  const cur = readGlobalSettings();
  const next: GlobalSettings = {
    ...cur,
    ...partial,
    version: 1,
    editorLayout: partial.editorLayout
      ? clampEditorLayoutPrefs({ ...cur.editorLayout, ...partial.editorLayout })
      : cur.editorLayout,
  };
  if (partial.agentProvider !== undefined) {
    next.agentProvider = parseAgentProvider(partial.agentProvider);
  }
  if (partial.claudeBinaryPath !== undefined) {
    next.claudeBinaryPath = readBinaryPath(partial.claudeBinaryPath, DEFAULT_GLOBAL_SETTINGS.claudeBinaryPath);
  }
  if (partial.codexBinaryPath !== undefined) {
    next.codexBinaryPath = readBinaryPath(partial.codexBinaryPath, DEFAULT_GLOBAL_SETTINGS.codexBinaryPath);
  }
  writeGlobalSettings(next);
  return next;
}

export function loadEditorLayoutFromGlobal(): EditorLayoutPrefs {
  return { ...readGlobalSettings().editorLayout };
}

export function isPerformanceOverlayEnabled(): boolean {
  return readGlobalSettings().performanceOverlayEnabled;
}

/** The agent settings the main process needs with every request. */
export function getAgentMainContext(g: GlobalSettings = readGlobalSettings()): AgentMainContext {
  return {
    providerKind: g.agentProvider,
    claudeBinaryPath: g.claudeBinaryPath,
    codexBinaryPath: g.codexBinaryPath,
    modelId: g.agentDefaultModels[g.agentProvider] ?? '',
  };
}
