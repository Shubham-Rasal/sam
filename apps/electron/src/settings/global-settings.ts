import type { AgentMainContext } from '../services/agent-provider';
import type { AgentOptions } from '../shared/agent-chat';
import {
  CHAT_WIDTH_MAX,
  CHAT_WIDTH_MIN,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_SEARCH_DEBOUNCE_MS,
  DEFAULT_EDITOR_LAYOUT,
  GLOBAL_SETTINGS_STORAGE_KEY,
  LEFT_PANEL_WIDTH_MAX,
  LEFT_PANEL_WIDTH_MIN,
  LEGACY_EDITOR_LAYOUT_KEY,
  LEGACY_PERF_KEY,
  LEGACY_SEARCH_DEBOUNCE_KEY,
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

    const searchRaw = localStorage.getItem(LEGACY_SEARCH_DEBOUNCE_KEY);
    let searchDebounceMs = DEFAULT_SEARCH_DEBOUNCE_MS;
    if (searchRaw) {
      const delay = parseInt(searchRaw, 10);
      if (!Number.isNaN(delay) && delay >= 0 && delay <= 5000) searchDebounceMs = delay;
    }

    const layout =
      parseEditorLayoutFromJson(localStorage.getItem(LEGACY_EDITOR_LAYOUT_KEY)) ??
      { ...DEFAULT_EDITOR_LAYOUT };

    const perf = localStorage.getItem(LEGACY_PERF_KEY) === '1';

    const merged: GlobalSettings = {
      ...DEFAULT_GLOBAL_SETTINGS,
      searchDebounceMs,
      editorLayout: layout,
      performanceOverlayEnabled: perf,
    };
    localStorage.setItem(GLOBAL_SETTINGS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    /* quota / private mode */
  }
}

const KINDS: AgentProviderKind[] = ['claude', 'codex'];

function parseAgentProvider(value: unknown): AgentProviderKind {
  return KINDS.find((kind) => kind === value) ?? DEFAULT_GLOBAL_SETTINGS.agentProvider;
}

/** Reads one value per agent and leaves out what does not fit. */
function perAgent<T>(value: unknown, read: (v: unknown) => T | undefined): Partial<Record<AgentProviderKind, T>> {
  if (!value || typeof value !== 'object') return {};
  const out: Partial<Record<AgentProviderKind, T>> = {};
  for (const kind of KINDS) {
    const parsed = read((value as Record<string, unknown>)[kind]);
    if (parsed !== undefined) out[kind] = parsed;
  }
  return out;
}

function parseAgentOptions(value: unknown): AgentOptions | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { effort, fast, thinking } = value as Record<string, unknown>;
  return {
    ...(typeof effort === 'string' && effort ? { effort } : {}),
    ...(fast === true ? { fast: true } : {}),
    ...(thinking === false ? { thinking: false } : {}),
  };
}

const parseNames = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim() !== '') : undefined;

const parseText = (value: unknown, fallback: string): string =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;

function parseGlobalSettings(raw: string | null): GlobalSettings | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<GlobalSettings>;
    if (o.version !== 1) return null;
    return {
      version: 1,
      searchDebounceMs: readLayoutNumber(
        o.searchDebounceMs,
        DEFAULT_GLOBAL_SETTINGS.searchDebounceMs,
        0,
        5000
      ),
      itemsPerPage: readLayoutNumber(
        o.itemsPerPage,
        DEFAULT_GLOBAL_SETTINGS.itemsPerPage,
        10,
        500
      ),
      performanceOverlayEnabled: Boolean(o.performanceOverlayEnabled),
      handEditingEnabled: o.handEditingEnabled === true,
      editorLayout: clampEditorLayoutPrefs(o.editorLayout ?? DEFAULT_EDITOR_LAYOUT),
      agentProvider: parseAgentProvider(o.agentProvider),
      // Someone who used an agent SAM no longer has gets the first one that is ready.
      agentChosen: KINDS.some((kind) => kind === o.agentProvider) && (o.agentChosen ?? true),
      // Earlier model keys recorded chat picker choices, not explicit defaults.
      agentDefaultModels: perAgent(o.agentDefaultModels, (id) => typeof id === 'string' ? id.trim() : undefined),
      agentOptions: perAgent(o.agentOptions, parseAgentOptions),
      agentCustomModels: perAgent(o.agentCustomModels, parseNames),
      agentsHidden: KINDS.filter((kind) => Array.isArray(o.agentsHidden) && o.agentsHidden.includes(kind)),
      claudeBinaryPath:
        typeof o.claudeBinaryPath === 'string' && o.claudeBinaryPath.trim()
          ? o.claudeBinaryPath.trim()
          : DEFAULT_GLOBAL_SETTINGS.claudeBinaryPath,
      codexBinaryPath:
        typeof o.codexBinaryPath === 'string' && o.codexBinaryPath.trim()
          ? o.codexBinaryPath.trim()
          : DEFAULT_GLOBAL_SETTINGS.codexBinaryPath,
      codexHomePath: parseText(o.codexHomePath, ''),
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
    next.claudeBinaryPath =
      typeof partial.claudeBinaryPath === 'string' && partial.claudeBinaryPath.trim()
        ? partial.claudeBinaryPath.trim()
        : DEFAULT_GLOBAL_SETTINGS.claudeBinaryPath;
  }
  if (partial.codexBinaryPath !== undefined) {
    next.codexBinaryPath =
      typeof partial.codexBinaryPath === 'string' && partial.codexBinaryPath.trim()
        ? partial.codexBinaryPath.trim()
        : DEFAULT_GLOBAL_SETTINGS.codexBinaryPath;
  }
  next.codexHomePath = parseText(next.codexHomePath, '');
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
export function getAgentMainContext(g = readGlobalSettings()): AgentMainContext {
  return {
    providerKind: g.agentProvider,
    claudeBinaryPath: g.claudeBinaryPath,
    codexBinaryPath: g.codexBinaryPath,
    codexHomePath: g.codexHomePath,
    modelId: g.agentDefaultModels[g.agentProvider] ?? '',
    options: g.agentOptions[g.agentProvider] ?? {},
  };
}
