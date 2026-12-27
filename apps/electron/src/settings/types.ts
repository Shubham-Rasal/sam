/** Shared settings types (global localStorage + per-workspace file). */

import type { AgentOptions, AgentProviderKind } from '../shared/agent-chat';

export type { AgentProviderKind };

export const GLOBAL_SETTINGS_STORAGE_KEY = 'sam.settings.v1';

/** Legacy keys migrated into {@link GLOBAL_SETTINGS_STORAGE_KEY} once. */
export const LEGACY_SEARCH_DEBOUNCE_KEY = 'searchDebounceDelay';
export const LEGACY_EDITOR_LAYOUT_KEY = 'sam.editorLayout.v1';
export const LEGACY_PERF_KEY = 'perf';

export const TIMELINE_HEIGHT_MIN = 120;
export const TIMELINE_HEIGHT_MAX = 480;
export const CHAT_WIDTH_MIN = 240;
export const CHAT_WIDTH_MAX = 600;
export const LEFT_PANEL_WIDTH_MIN = 180;
export const LEFT_PANEL_WIDTH_MAX = 420;

export const DEFAULT_ITEMS_PER_PAGE = 50;
export const DEFAULT_SEARCH_DEBOUNCE_MS = 500;

export interface EditorLayoutPrefs {
  timelineHeight: number;
  chatWidth: number;
  leftPanelWidth: number;
}

export const DEFAULT_EDITOR_LAYOUT: EditorLayoutPrefs = {
  timelineHeight: 340,
  chatWidth: 540,
  leftPanelWidth: 260,
};

export interface GlobalSettings {
  version: 1;
  searchDebounceMs: number;
  itemsPerPage: number;
  performanceOverlayEnabled: boolean;
  /** Experimental: shows Edit by hand, which opens the full timeline. */
  handEditingEnabled: boolean;
  editorLayout: EditorLayoutPrefs;
  agentProvider: AgentProviderKind;
  /** False until the person picks an agent; until then SAM uses the first one that is ready. */
  agentChosen: boolean;
  /** Each agent's own model. Missing or empty means the agent's default. */
  agentDefaultModels: Partial<Record<AgentProviderKind, string>>;
  /** Thinking, speed and so on, for each agent. */
  agentOptions: Partial<Record<AgentProviderKind, AgentOptions>>;
  /** Models typed in by name, for each agent: new ones the agent does not list yet. */
  agentCustomModels: Partial<Record<AgentProviderKind, string[]>>;
  /** Agents left out of the chat's menu. */
  agentsHidden: AgentProviderKind[];
  /** Path to `claude` executable (default name resolves via PATH). */
  claudeBinaryPath: string;
  /** Path to `codex` executable (default name resolves via PATH). */
  codexBinaryPath: string;
  /** `CODEX_HOME`, for a second Codex account. Empty means the usual one. */
  codexHomePath: string;
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  version: 1,
  searchDebounceMs: DEFAULT_SEARCH_DEBOUNCE_MS,
  itemsPerPage: DEFAULT_ITEMS_PER_PAGE,
  performanceOverlayEnabled: false,
  handEditingEnabled: false,
  editorLayout: { ...DEFAULT_EDITOR_LAYOUT },
  agentProvider: 'claude',
  agentChosen: false,
  agentDefaultModels: {},
  agentOptions: {},
  agentCustomModels: {},
  agentsHidden: [],
  claudeBinaryPath: 'claude',
  codexBinaryPath: 'codex',
  codexHomePath: '',
};

export interface WorkspaceSettingsFile {
  version: 1;
  defaultAgentMode?: 'explore' | 'edit';
  defaultActiveTab?: 'timeline' | 'studio';
  layoutOverride?: Partial<EditorLayoutPrefs>;
}

export const DEFAULT_WORKSPACE_SETTINGS_FILE = (): WorkspaceSettingsFile => ({
  version: 1,
});
