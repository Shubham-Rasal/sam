import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CHAT_WIDTH_MAX,
  CHAT_WIDTH_MIN,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_ITEMS_PER_PAGE,
  LEFT_PANEL_WIDTH_MAX,
  LEFT_PANEL_WIDTH_MIN,
  TIMELINE_HEIGHT_MAX,
  TIMELINE_HEIGHT_MIN,
  type EditorLayoutPrefs,
  type GlobalSettings,
  type WorkspaceSettingsFile,
} from '../settings/types';
import { getAgentMainContext, readGlobalSettings, writeGlobalSettings } from '../settings/global-settings';
import { mergeLayoutWithGlobal, normalizeWorkspaceSettingsFile } from '../settings/workspace-merge';
import { IconClose, IconLayers, IconLock, IconSettings } from './EditorIcons';

export type SettingsScope = 'global' | 'workspace';

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  workspaceFolder: string | null;
  /** If null, resolved via getByPath(workspaceFolder) when saving context. */
  workspaceId: number | null;
  workspaceName?: string | null;
  initialScope?: SettingsScope;
  /** If set, scroll to this tab section on open ('api-keys', etc.) */
  initialTab?: string;
  /** Video editor: open spec/render overlay. */
  onOpenSpec?: () => void;
  onAfterSave?: () => void;
}

const API_KEY_FIELDS: { key: string; label: string; placeholder: string }[] = [
  { key: 'GEMINI_API_KEY', label: 'Gemini API Key', placeholder: 'AIza...' },
  { key: 'ANTHROPIC_API_KEY', label: 'Anthropic API Key', placeholder: 'sk-ant-...' },
  { key: 'OPENAI_API_KEY', label: 'OpenAI API Key', placeholder: 'sk-...' },
  { key: 'ELEVENLABS_API_KEY', label: 'ElevenLabs API Key', placeholder: 'Voiceover (optional)' },
  { key: 'TAVILY_API_KEY', label: 'Tavily API Key', placeholder: 'Web search (optional)' },
  { key: 'PEXELS_API_KEY', label: 'Pexels API Key', placeholder: 'Stock footage (optional)' },
];

export const SETTINGS_OPEN_EVENT = 'sam:open-settings';

export function dispatchOpenSettings(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SETTINGS_OPEN_EVENT));
}

type LayoutFieldKey = keyof EditorLayoutPrefs;

const layoutFieldMeta: Record<LayoutFieldKey, { label: string; min: number; max: number }> = {
  timelineHeight: {
    label: 'Timeline height',
    min: TIMELINE_HEIGHT_MIN,
    max: TIMELINE_HEIGHT_MAX,
  },
  chatWidth: {
    label: 'Chat width',
    min: CHAT_WIDTH_MIN,
    max: CHAT_WIDTH_MAX,
  },
  leftPanelWidth: {
    label: 'Left panel width',
    min: LEFT_PANEL_WIDTH_MIN,
    max: LEFT_PANEL_WIDTH_MAX,
  },
};

interface SettingsSectionProps {
  kicker: string;
  title: string;
  description: string;
  children: React.ReactNode;
}

const SettingsSection: React.FC<SettingsSectionProps> = ({ kicker, title, description, children }) => (
  <section className="settings-section">
    <div className="settings-section-header">
      <span className="settings-section-kicker">{kicker}</span>
      <h3 className="settings-section-title">{title}</h3>
      <p className="settings-section-description">{description}</p>
    </div>
    <div className="settings-section-body">{children}</div>
  </section>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  workspaceFolder,
  workspaceId: workspaceIdProp,
  workspaceName,
  initialScope = 'global',
  initialTab,
  onOpenSpec,
  onAfterSave,
}) => {
  const [scope, setScope] = useState<SettingsScope>(initialScope);
  const [globalDraft, setGlobalDraft] = useState<GlobalSettings>(() => readGlobalSettings());
  const [workspaceDraft, setWorkspaceDraft] = useState<WorkspaceSettingsFile>({ version: 1 });
  const [contextDraft, setContextDraft] = useState('');
  const [workspaceId, setWorkspaceId] = useState<number | null>(workspaceIdProp);
  const [models, setModels] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [apiKeysDraft, setApiKeysDraft] = useState<Record<string, string>>({});
  const apiKeysSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setScope(initialScope);
      setGlobalDraft(readGlobalSettings());
      setLoadError(null);
      // Load API keys from main process
      void window.electronAPI?.apiKeys?.get().then((keys) => setApiKeysDraft(keys ?? {})).catch(() => {});
      // Scroll to the requested tab section
      if (initialTab === 'api-keys') {
        setTimeout(() => {
          apiKeysSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 150);
      }
    }
  }, [open, initialScope, initialTab]);

  useEffect(() => {
    setWorkspaceId(workspaceIdProp);
  }, [workspaceIdProp]);

  const loadWorkspaceData = useCallback(async () => {
    if (!workspaceFolder || !open) return;
    const api = window.electronAPI;
    try {
      const [rawFile, ws] = await Promise.all([
        api.workspace.readSettings(workspaceFolder),
        api.workspace.getByPath(workspaceFolder),
      ]);
      setWorkspaceDraft(normalizeWorkspaceSettingsFile(rawFile));
      setContextDraft(ws?.context_prompt ?? '');
      if (ws?.id != null) setWorkspaceId(ws.id);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Failed to load workspace settings');
    }
  }, [workspaceFolder, open]);

  useEffect(() => {
    if (open && workspaceFolder) void loadWorkspaceData();
  }, [open, workspaceFolder, loadWorkspaceData]);

  useEffect(() => {
    if (!open) return;
    const agent = window.electronAPI?.agent;
    if (!agent?.getModels) return;
    void agent.getModels(getAgentMainContext()).then(setModels).catch(() => setModels([]));
  }, [open]);

  if (!open) return null;

  const hasWorkspace = Boolean(workspaceFolder);

  const handleSave = async () => {
    writeGlobalSettings(globalDraft);
    // Save API keys
    if (window.electronAPI?.apiKeys?.set) {
      await window.electronAPI.apiKeys.set(apiKeysDraft);
    }
    if (workspaceFolder) {
      const res = await window.electronAPI.workspace.writeSettings(workspaceFolder, workspaceDraft);
      if (!res.success) {
        setLoadError(res.error ?? 'Failed to save workspace settings');
        return;
      }
      let id = workspaceId;
      if (id == null) {
        const ws = await window.electronAPI.workspace.getByPath(workspaceFolder);
        id = ws?.id ?? null;
      }
      if (id != null) {
        await window.electronAPI.workspace.updateContext(id, contextDraft.trim() ? contextDraft : null);
      }
      const modelId = globalDraft.defaultModelId.trim();
      if (modelId && window.electronAPI.agent?.setModel) {
        await window.electronAPI.agent.setModel(modelId, getAgentMainContext());
      }
    } else {
      const modelId = globalDraft.defaultModelId.trim();
      if (modelId && window.electronAPI.agent?.setModel) {
        await window.electronAPI.agent.setModel(modelId, getAgentMainContext());
      }
    }
    onAfterSave?.();
    onClose();
  };

  const mergedLayoutPreview =
    hasWorkspace && workspaceDraft.layoutOverride
      ? mergeLayoutWithGlobal(globalDraft.editorLayout, workspaceDraft.layoutOverride)
      : null;

  const scopeLabel = scope === 'global' ? 'Global defaults' : 'Workspace overrides';

  return (
    <div
      className="preferences-modal active"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sam-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="preferences-content sam-settings-modal" style={{ maxWidth: 720 }}>
        <div className="preferences-header">
          <div className="settings-header-copy">
            <div className="settings-title-row">
              <div className="settings-title-icon" aria-hidden="true">
                <IconSettings />
              </div>
              <div>
                <span className="settings-header-eyebrow">{scopeLabel}</span>
                <h2 id="sam-settings-title">Settings</h2>
              </div>
            </div>
            <p className="settings-header-subtitle">
              Tune editor defaults, assistant behavior, and workspace-specific preferences.
            </p>
          </div>
          <button type="button" className="preferences-close" onClick={onClose} aria-label="Close">
            <IconClose />
          </button>
        </div>

        <div className="preferences-body sam-settings-body">
          <div className="settings-scope-bar">
            <div className="settings-scope-tabs" role="tablist" aria-label="Settings scope">
              <button
                type="button"
                role="tab"
                aria-selected={scope === 'global'}
                className={`settings-scope-btn ${scope === 'global' ? 'active' : ''}`}
                onClick={() => setScope('global')}
              >
                Global
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scope === 'workspace'}
                className={`settings-scope-btn ${!hasWorkspace ? 'disabled' : scope === 'workspace' ? 'active' : ''}`}
                disabled={!hasWorkspace}
                title={!hasWorkspace ? 'Open a workspace to edit workspace settings' : undefined}
                onClick={() => hasWorkspace && setScope('workspace')}
              >
                This workspace
              </button>
            </div>
            {hasWorkspace && (
              <div className="settings-scope-meta">
                <span className="workspace-name-badge">
                  {workspaceName?.trim() || workspaceFolder?.split('/').filter(Boolean).pop() || 'Workspace'}
                </span>
              </div>
            )}
          </div>

          {loadError && (
            <div className="settings-error-banner" role="alert">
              {loadError}
            </div>
          )}

          {scope === 'global' && (
            <div className="settings-panel-stack">
              <SettingsSection
                kicker="Performance"
                title="Editor responsiveness"
                description="Keep browsing and playback responsive without digging through raw values."
              >
                <div className="settings-field">
                  <div className="settings-field-copy">
                    <label className="settings-field-title" htmlFor="sam-s-debounce">
                      Search debounce
                    </label>
                    <p className="settings-field-description">
                      Delay after typing before search runs in Asset Manager.
                    </p>
                  </div>
                  <div className="settings-field-control">
                    <div className="preference-input-group settings-inline-input">
                      <input
                        id="sam-s-debounce"
                        type="number"
                        min={0}
                        max={5000}
                        className="preference-input settings-number-input"
                        value={globalDraft.searchDebounceMs}
                        onChange={(e) =>
                          setGlobalDraft((d) => ({
                            ...d,
                            searchDebounceMs: Math.max(0, Math.min(5000, parseInt(e.target.value, 10) || 0)),
                          }))
                        }
                      />
                      <span className="settings-unit-badge">ms</span>
                    </div>
                  </div>
                </div>

                <div className="settings-field">
                  <div className="settings-field-copy">
                    <label className="settings-field-title" htmlFor="sam-s-items">
                      Assets per page
                    </label>
                    <p className="settings-field-description">Pagination for the asset grid in Asset Manager.</p>
                  </div>
                  <div className="settings-field-control">
                    <input
                      id="sam-s-items"
                      type="number"
                      min={10}
                      max={500}
                      className="preference-input settings-number-input"
                      value={globalDraft.itemsPerPage}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          itemsPerPage: Math.max(10, Math.min(500, parseInt(e.target.value, 10) || DEFAULT_ITEMS_PER_PAGE)),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="settings-field settings-field-toggle">
                  <div className="settings-field-copy">
                    <span className="settings-field-title">Performance overlay</span>
                    <p className="settings-field-description">Show FPS and frame-time diagnostics in the editor.</p>
                  </div>
                  <label className="settings-toggle">
                    <input
                      type="checkbox"
                      className="settings-toggle-input"
                      checked={globalDraft.performanceOverlayEnabled}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({ ...d, performanceOverlayEnabled: e.target.checked }))
                      }
                    />
                    <span className="settings-toggle-indicator" aria-hidden="true" />
                    <span className="settings-toggle-label">
                      {globalDraft.performanceOverlayEnabled ? 'On' : 'Off'}
                    </span>
                  </label>
                </div>
              </SettingsSection>

              <SettingsSection
                kicker="Layout"
                title="Default panel sizes"
                description="Set the starting layout for the timeline and editor sidebars."
              >
                <div className="settings-grid settings-grid-3">
                  {(Object.keys(layoutFieldMeta) as LayoutFieldKey[]).map((key) => (
                    <label
                      key={key}
                      className={`settings-mini-field ${key === 'leftPanelWidth' ? 'settings-mini-field-wide' : ''}`}
                    >
                      <span className="settings-mini-field-label">{layoutFieldMeta[key].label}</span>
                      <input
                        type="number"
                        className="preference-input"
                        min={layoutFieldMeta[key].min}
                        max={layoutFieldMeta[key].max}
                        value={globalDraft.editorLayout[key]}
                        onChange={(e) =>
                          setGlobalDraft((d) => ({
                            ...d,
                            editorLayout: {
                              ...d.editorLayout,
                              [key]: Math.max(
                                layoutFieldMeta[key].min,
                                Math.min(
                                  layoutFieldMeta[key].max,
                                  parseInt(e.target.value, 10) || d.editorLayout[key]
                                )
                              ),
                            },
                          }))
                        }
                      />
                    </label>
                  ))}
                </div>
                <div className="settings-action-row">
                  <button
                    type="button"
                    className="btn btn-secondary settings-reset-button"
                    onClick={() =>
                      setGlobalDraft((d) => ({
                        ...d,
                        editorLayout: { ...DEFAULT_GLOBAL_SETTINGS.editorLayout },
                      }))
                    }
                  >
                    Reset layout to defaults
                  </button>
                </div>
              </SettingsSection>

              <SettingsSection
                kicker="Assistant"
                title="Model defaults"
                description="Choose which model new assistant sessions should prefer by default."
              >
                <div className="settings-field settings-field-stacked">
                  <div className="settings-field-copy">
                    <label className="settings-field-title" htmlFor="sam-s-model">
                      Default AI model
                    </label>
                    <p className="settings-field-description">Saved to app config and reused for future sessions.</p>
                  </div>
                  <div className="settings-field-control settings-field-control-full">
                    {models.length > 0 ? (
                      <select
                        id="sam-s-model"
                        className="preference-input"
                        value={
                          globalDraft.defaultModelId && models.includes(globalDraft.defaultModelId)
                            ? globalDraft.defaultModelId
                            : ''
                        }
                        onChange={(e) => setGlobalDraft((d) => ({ ...d, defaultModelId: e.target.value }))}
                      >
                        <option value="">(unchanged)</option>
                        {models.map((m) => (
                          <option key={m} value={m}>
                            {m.includes('/') ? m.split('/').pop() : m}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id="sam-s-model"
                        type="text"
                        className="preference-input"
                        placeholder="model id"
                        value={globalDraft.defaultModelId}
                        onChange={(e) => setGlobalDraft((d) => ({ ...d, defaultModelId: e.target.value }))}
                      />
                    )}
                  </div>
                </div>
              </SettingsSection>

              <div ref={apiKeysSectionRef}>
                <SettingsSection
                  kicker="Secrets"
                  title="API Keys"
                  description="Stored securely in your app data folder. These override any .env file values."
                >
                  <div className="settings-panel-stack">
                    {API_KEY_FIELDS.map(({ key, label, placeholder }) => (
                      <div className="settings-field" key={key}>
                        <div className="settings-field-copy">
                          <label className="settings-field-title" htmlFor={`sam-key-${key}`}>
                            {label}
                          </label>
                        </div>
                        <div className="settings-field-control settings-field-control-full">
                          <input
                            id={`sam-key-${key}`}
                            type="password"
                            autoComplete="off"
                            className="preference-input"
                            placeholder={placeholder}
                            value={apiKeysDraft[key] ?? ''}
                            onChange={(e) =>
                              setApiKeysDraft((d) => ({ ...d, [key]: e.target.value }))
                            }
                          />
                        </div>
                      </div>
                    ))}
                    <div className="settings-info-card" style={{ marginTop: 8 }}>
                      <IconLock className="settings-info-icon" />
                      <p className="settings-info-copy">
                        Values are saved to <code>userData/api-keys.json</code> and applied immediately.
                        A <code>.env</code> file in the project takes precedence if present.
                      </p>
                    </div>
                  </div>
                </SettingsSection>
              </div>
            </div>
          )}

          {scope === 'workspace' && hasWorkspace && (
            <div className="settings-panel-stack">
              <SettingsSection
                kicker="Workspace"
                title="Project-specific guidance"
                description="These settings only affect the currently open workspace."
              >
                <div className="settings-field settings-field-stacked">
                  <div className="settings-field-copy">
                    <span className="settings-field-title">Workspace source</span>
                    <p className="settings-field-description">The folder below receives the saved workspace overrides.</p>
                  </div>
                  <div className="settings-info-card settings-info-card-inline">
                    <IconLayers className="settings-info-icon" />
                    <div className="settings-workspace-meta">
                      <span className="settings-workspace-name">{workspaceName ?? workspaceFolder}</span>
                      <span className="settings-workspace-path">{workspaceFolder}</span>
                    </div>
                  </div>
                </div>

                <div className="settings-field settings-field-stacked">
                  <div className="settings-field-copy">
                    <label className="settings-field-title" htmlFor="sam-w-context">
                      Context prompt
                    </label>
                    <p className="settings-field-description">
                      Extra instructions for the agent when working inside this workspace.
                    </p>
                  </div>
                  <div className="settings-field-control settings-field-control-full">
                    <textarea
                      id="sam-w-context"
                      className="preference-input settings-textarea"
                      rows={5}
                      value={contextDraft}
                      onChange={(e) => setContextDraft(e.target.value)}
                    />
                  </div>
                </div>
              </SettingsSection>

              <SettingsSection
                kicker="Workflow"
                title="Workspace defaults"
                description="Pick how this workspace should open when a new editing session starts."
              >
                <div className="settings-grid settings-grid-2">
                  <div className="settings-field settings-field-stacked">
                    <div className="settings-field-copy">
                      <label className="settings-field-title" htmlFor="sam-w-agent">
                        Default agent mode
                      </label>
                    </div>
                    <div className="settings-field-control settings-field-control-full">
                      <select
                        id="sam-w-agent"
                        className="preference-input"
                        value={workspaceDraft.defaultAgentMode ?? ''}
                        onChange={(e) => {
                          const v = e.target.value;
                          setWorkspaceDraft((d) => ({
                            ...d,
                            defaultAgentMode:
                              v === 'explore' || v === 'edit' || v === 'studio' ? v : undefined,
                          }));
                        }}
                      >
                        <option value="">(use app default)</option>
                        <option value="explore">Explore</option>
                        <option value="edit">Edit</option>
                        <option value="studio">Studio</option>
                      </select>
                    </div>
                  </div>

                  <div className="settings-field settings-field-stacked">
                    <div className="settings-field-copy">
                      <label className="settings-field-title" htmlFor="sam-w-tab">
                        Default editor tab
                      </label>
                      <p className="settings-field-description">Used when there is no saved project tab yet.</p>
                    </div>
                    <div className="settings-field-control settings-field-control-full">
                      <select
                        id="sam-w-tab"
                        className="preference-input"
                        value={workspaceDraft.defaultActiveTab ?? ''}
                        onChange={(e) => {
                          const v = e.target.value;
                          setWorkspaceDraft((d) => ({
                            ...d,
                            defaultActiveTab:
                              v === 'timeline' || v === 'studio' ? v : undefined,
                          }));
                        }}
                      >
                        <option value="">(timeline)</option>
                        <option value="timeline">Timeline</option>
                        <option value="studio">Studio</option>
                      </select>
                    </div>
                  </div>
                </div>
              </SettingsSection>

              <SettingsSection
                kicker="Overrides"
                title="Layout overrides"
                description="Leave a field empty to inherit the global default for this workspace."
              >
                {mergedLayoutPreview && (
                  <div className="settings-effective-preview">
                    Effective layout: timeline {mergedLayoutPreview.timelineHeight}, chat {mergedLayoutPreview.chatWidth},
                    left panel {mergedLayoutPreview.leftPanelWidth}
                  </div>
                )}
                <div className="settings-grid settings-grid-3">
                  {(Object.keys(layoutFieldMeta) as LayoutFieldKey[]).map((key) => (
                    <label
                      key={key}
                      className={`settings-mini-field ${key === 'leftPanelWidth' ? 'settings-mini-field-wide' : ''}`}
                    >
                      <span className="settings-mini-field-label">{layoutFieldMeta[key].label}</span>
                      <input
                        type="number"
                        className="preference-input"
                        placeholder="Use global"
                        min={layoutFieldMeta[key].min}
                        max={layoutFieldMeta[key].max}
                        value={workspaceDraft.layoutOverride?.[key] ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          setWorkspaceDraft((d) => {
                            const nextOverride: Partial<EditorLayoutPrefs> = { ...(d.layoutOverride ?? {}) };
                            if (raw === '') {
                              delete nextOverride[key];
                            } else {
                              const n = parseInt(raw, 10);
                              if (Number.isFinite(n)) {
                                nextOverride[key] = Math.max(
                                  layoutFieldMeta[key].min,
                                  Math.min(layoutFieldMeta[key].max, n)
                                );
                              }
                            }
                            return {
                              ...d,
                              layoutOverride: Object.keys(nextOverride).length ? nextOverride : undefined,
                            };
                          });
                        }}
                      />
                    </label>
                  ))}
                </div>
              </SettingsSection>

              {onOpenSpec && (
                <SettingsSection
                  kicker="Rendering"
                  title="Spec tooling"
                  description="Open the spec and render workspace for deeper inspection and export work."
                >
                  <div className="settings-action-row">
                    <button type="button" className="btn btn-secondary settings-reset-button" onClick={onOpenSpec}>
                      Open spec &amp; render
                    </button>
                  </div>
                </SettingsSection>
              )}
            </div>
          )}
        </div>

        <div className="preferences-footer sam-settings-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void handleSave()}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
};
