import React, { useCallback, useEffect, useState } from 'react';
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
import { readGlobalSettings, writeGlobalSettings } from '../settings/global-settings';
import { mergeLayoutWithGlobal, normalizeWorkspaceSettingsFile } from '../settings/workspace-merge';

export type SettingsScope = 'global' | 'workspace';

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  workspaceFolder: string | null;
  /** If null, resolved via getByPath(workspaceFolder) when saving context. */
  workspaceId: number | null;
  workspaceName?: string | null;
  initialScope?: SettingsScope;
  /** Video editor: open spec/render overlay. */
  onOpenSpec?: () => void;
  onAfterSave?: () => void;
}

export const SETTINGS_OPEN_EVENT = 'sam:open-settings';

export function dispatchOpenSettings(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SETTINGS_OPEN_EVENT));
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  workspaceFolder,
  workspaceId: workspaceIdProp,
  workspaceName,
  initialScope = 'global',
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

  useEffect(() => {
    if (open) {
      setScope(initialScope);
      setGlobalDraft(readGlobalSettings());
      setLoadError(null);
    }
  }, [open, initialScope]);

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
    void agent.getModels().then(setModels).catch(() => setModels([]));
  }, [open]);

  if (!open) return null;

  const hasWorkspace = Boolean(workspaceFolder);

  const handleSave = async () => {
    writeGlobalSettings(globalDraft);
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
        await window.electronAPI.agent.setModel(modelId);
      }
    } else {
      const modelId = globalDraft.defaultModelId.trim();
      if (modelId && window.electronAPI.agent?.setModel) {
        await window.electronAPI.agent.setModel(modelId);
      }
    }
    onAfterSave?.();
    onClose();
  };

  const mergedLayoutPreview =
    hasWorkspace && workspaceDraft.layoutOverride
      ? mergeLayoutWithGlobal(globalDraft.editorLayout, workspaceDraft.layoutOverride)
      : null;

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
      <div className="preferences-content" style={{ maxWidth: 640 }}>
        <div className="preferences-header">
          <h2 id="sam-settings-title">Settings</h2>
          <button type="button" className="preferences-close" onClick={onClose} aria-label="Close">
            &times;
          </button>
        </div>

        <div className="preferences-body" style={{ paddingTop: 0 }}>
          <div
            style={{
              display: 'flex',
              gap: 8,
              marginBottom: 16,
              borderBottom: '1px solid #2a2a2a',
              paddingBottom: 12,
            }}
          >
            <button
              type="button"
              className={`view-btn ${scope === 'global' ? 'active' : ''}`}
              onClick={() => setScope('global')}
            >
              Global
            </button>
            <button
              type="button"
              className={`view-btn ${!hasWorkspace ? '' : scope === 'workspace' ? 'active' : ''}`}
              disabled={!hasWorkspace}
              title={!hasWorkspace ? 'Open a workspace to edit workspace settings' : undefined}
              onClick={() => hasWorkspace && setScope('workspace')}
            >
              This workspace
            </button>
          </div>

          {loadError && (
            <p style={{ color: '#f87171', fontSize: 13, marginBottom: 12 }}>{loadError}</p>
          )}

          {scope === 'global' && (
            <>
              <div className="preference-item">
                <label htmlFor="sam-s-debounce">
                  <strong>Search debounce</strong>
                  <span className="preference-description">Delay (ms) after typing before search runs in Asset Manager.</span>
                </label>
                <div className="preference-input-group">
                  <input
                    id="sam-s-debounce"
                    type="number"
                    min={0}
                    max={5000}
                    className="preference-input"
                    value={globalDraft.searchDebounceMs}
                    onChange={(e) =>
                      setGlobalDraft((d) => ({
                        ...d,
                        searchDebounceMs: Math.max(0, Math.min(5000, parseInt(e.target.value, 10) || 0)),
                      }))
                    }
                  />
                  <span className="preference-unit">ms</span>
                </div>
              </div>

              <div className="preference-item">
                <label htmlFor="sam-s-items">
                  <strong>Assets per page</strong>
                  <span className="preference-description">Grid and table pagination in Asset Manager.</span>
                </label>
                <div className="preference-input-group">
                  <input
                    id="sam-s-items"
                    type="number"
                    min={10}
                    max={500}
                    className="preference-input"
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

              <div className="preference-item">
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={globalDraft.performanceOverlayEnabled}
                    onChange={(e) =>
                      setGlobalDraft((d) => ({ ...d, performanceOverlayEnabled: e.target.checked }))
                    }
                  />
                  <strong>Show performance overlay</strong>
                </label>
                <span className="preference-description">FPS and frame time in the editor (debug).</span>
              </div>

              <div className="preference-item">
                <strong>Default panel layout</strong>
                <span className="preference-description">Default sizes for timeline height and side panels (pixels).</span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 8 }}>
                  <label>
                    Timeline height
                    <input
                      type="number"
                      className="preference-input"
                      style={{ width: '100%' }}
                      min={TIMELINE_HEIGHT_MIN}
                      max={TIMELINE_HEIGHT_MAX}
                      value={globalDraft.editorLayout.timelineHeight}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          editorLayout: {
                            ...d.editorLayout,
                            timelineHeight: Math.max(
                              TIMELINE_HEIGHT_MIN,
                              Math.min(TIMELINE_HEIGHT_MAX, parseInt(e.target.value, 10) || d.editorLayout.timelineHeight)
                            ),
                          },
                        }))
                      }
                    />
                  </label>
                  <label>
                    Chat width
                    <input
                      type="number"
                      className="preference-input"
                      style={{ width: '100%' }}
                      min={CHAT_WIDTH_MIN}
                      max={CHAT_WIDTH_MAX}
                      value={globalDraft.editorLayout.chatWidth}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          editorLayout: {
                            ...d.editorLayout,
                            chatWidth: Math.max(
                              CHAT_WIDTH_MIN,
                              Math.min(CHAT_WIDTH_MAX, parseInt(e.target.value, 10) || d.editorLayout.chatWidth)
                            ),
                          },
                        }))
                      }
                    />
                  </label>
                  <label style={{ gridColumn: '1 / -1' }}>
                    Left panel width
                    <input
                      type="number"
                      className="preference-input"
                      style={{ width: '100%' }}
                      min={LEFT_PANEL_WIDTH_MIN}
                      max={LEFT_PANEL_WIDTH_MAX}
                      value={globalDraft.editorLayout.leftPanelWidth}
                      onChange={(e) =>
                        setGlobalDraft((d) => ({
                          ...d,
                          editorLayout: {
                            ...d.editorLayout,
                            leftPanelWidth: Math.max(
                              LEFT_PANEL_WIDTH_MIN,
                              Math.min(LEFT_PANEL_WIDTH_MAX, parseInt(e.target.value, 10) || d.editorLayout.leftPanelWidth)
                            ),
                          },
                        }))
                      }
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ marginTop: 8 }}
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

              <div className="preference-item">
                <label htmlFor="sam-s-model">
                  <strong>Default AI model</strong>
                  <span className="preference-description">OpenCode default model (saved to app config).</span>
                </label>
                {models.length > 0 ? (
                  <select
                    id="sam-s-model"
                    className="preference-input"
                    style={{ width: '100%', maxWidth: '100%' }}
                    value={
                      globalDraft.defaultModelId && models.includes(globalDraft.defaultModelId)
                        ? globalDraft.defaultModelId
                        : ''
                    }
                    onChange={(e) =>
                      setGlobalDraft((d) => ({ ...d, defaultModelId: e.target.value }))
                    }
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

              <div className="preference-item">
                <strong>API keys</strong>
                <span className="preference-description">
                  Keys such as GEMINI_API_KEY and PEXELS_API_KEY are read from your environment or a{' '}
                  <code style={{ fontSize: 12 }}>.env</code> file in the project — not stored in Settings.
                </span>
              </div>
            </>
          )}

          {scope === 'workspace' && hasWorkspace && (
            <>
              <p style={{ color: '#999', fontSize: 13, marginBottom: 12 }}>
                Workspace: <strong style={{ color: '#e0e0e0' }}>{workspaceName ?? workspaceFolder}</strong>
              </p>

              <div className="preference-item">
                <label htmlFor="sam-w-context">
                  <strong>Context prompt</strong>
                  <span className="preference-description">Extra instructions for the agent for this workspace.</span>
                </label>
                <textarea
                  id="sam-w-context"
                  className="preference-input"
                  rows={5}
                  style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit' }}
                  value={contextDraft}
                  onChange={(e) => setContextDraft(e.target.value)}
                />
              </div>

              <div className="preference-item">
                <label htmlFor="sam-w-agent">
                  <strong>Default agent mode</strong>
                </label>
                <select
                  id="sam-w-agent"
                  className="preference-input"
                  style={{ width: '100%' }}
                  value={workspaceDraft.defaultAgentMode ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    setWorkspaceDraft((d) => ({
                      ...d,
                      defaultAgentMode: v === 'explore' || v === 'edit' ? v : undefined,
                    }));
                  }}
                >
                  <option value="">(use app default)</option>
                  <option value="explore">Explore</option>
                  <option value="edit">Edit</option>
                </select>
              </div>

              <div className="preference-item">
                <label htmlFor="sam-w-tab">
                  <strong>Default editor tab</strong>
                  <span className="preference-description">When no saved project tab exists.</span>
                </label>
                <select
                  id="sam-w-tab"
                  className="preference-input"
                  style={{ width: '100%' }}
                  value={workspaceDraft.defaultActiveTab ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    setWorkspaceDraft((d) => ({
                      ...d,
                      defaultActiveTab: v === 'timeline' || v === 'storyboard' ? v : undefined,
                    }));
                  }}
                >
                  <option value="">(timeline)</option>
                  <option value="timeline">Timeline</option>
                  <option value="storyboard">Storyboard</option>
                </select>
              </div>

              <div className="preference-item">
                <strong>Layout override</strong>
                <span className="preference-description">
                  Optional sizes for this workspace only (leave empty to use global defaults).
                  {mergedLayoutPreview && (
                    <span>
                      {' '}
                      Effective: timeline {mergedLayoutPreview.timelineHeight}, chat {mergedLayoutPreview.chatWidth},
                      left {mergedLayoutPreview.leftPanelWidth}
                    </span>
                  )}
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 8 }}>
                  {(['timelineHeight', 'chatWidth', 'leftPanelWidth'] as const).map((key) => (
                    <label key={key}>
                      {key === 'timelineHeight' ? 'Timeline height' : key === 'chatWidth' ? 'Chat width' : 'Left panel'}
                      <input
                        type="number"
                        className="preference-input"
                        style={{ width: '100%' }}
                        placeholder="(default)"
                        value={workspaceDraft.layoutOverride?.[key] ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          setWorkspaceDraft((d) => {
                            const nextOverride: Partial<EditorLayoutPrefs> = { ...(d.layoutOverride ?? {}) };
                            if (raw === '') {
                              delete nextOverride[key];
                            } else {
                              const n = parseInt(raw, 10);
                              if (Number.isFinite(n)) nextOverride[key] = n;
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
              </div>

              {onOpenSpec && (
                <div className="preference-item">
                  <button type="button" className="btn btn-secondary" onClick={onOpenSpec}>
                    Open spec &amp; render
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="preferences-footer">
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
