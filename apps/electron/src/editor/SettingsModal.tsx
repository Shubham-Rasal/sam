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
import { getAgentMainContext, readGlobalSettings, writeGlobalSettings } from '../settings/global-settings';
import { normalizeWorkspaceSettingsFile } from '../settings/workspace-merge';
import { THEMES, type Theme } from '../shared/theme';
import { useTheme } from '../shell/useTheme';
import { AgentSetup } from './AgentSetup';
import { IconClose } from './EditorIcons';
import { AGENT_NAMES, AGENT_SETTINGS_EVENT, useAgentModels, useAgentStatuses } from './useAgentChat';

type SettingsTab = 'agent' | 'keys' | 'editor' | 'project';

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  workspaceFolder: string | null;
  /** If null, resolved via getByPath(workspaceFolder) when saving context. */
  workspaceId: number | null;
  workspaceName?: string | null;
  /** Video editor: open spec/render overlay. */
  onOpenSpec?: () => void;
  onAfterSave?: () => void;
}

const API_KEY_FIELDS: { key: string; label: string; use: string }[] = [
  { key: 'GEMINI_API_KEY', label: 'Gemini', use: 'Understands your footage, and voiceovers' },
  { key: 'ELEVENLABS_API_KEY', label: 'ElevenLabs', use: 'Voiceovers' },
  { key: 'PEXELS_API_KEY', label: 'Pexels', use: 'Stock footage' },
  { key: 'TAVILY_API_KEY', label: 'Tavily', use: 'Web search' },
  { key: 'ANTHROPIC_API_KEY', label: 'Anthropic', use: 'Claude Code, only when it is not signed in' },
  { key: 'OPENAI_API_KEY', label: 'OpenAI', use: 'OpenCode with OpenAI models' },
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

const LAYOUT_KEYS = Object.keys(layoutFieldMeta) as LayoutFieldKey[];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="sam-field">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      {children}
    </label>
  );
}

/** Lets people type freely and settles on a valid number when they leave the field. */
function NumberInput({
  value,
  min,
  max,
  placeholder,
  onChange,
}: {
  value: number | undefined;
  min: number;
  max: number;
  placeholder?: string;
  onChange: (value: number | undefined) => void;
}) {
  const [text, setText] = useState(value?.toString() ?? '');
  useEffect(() => setText(value?.toString() ?? ''), [value]);
  return (
    <input
      type="number"
      min={min}
      max={max}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const n = parseInt(text, 10);
        const next = Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : placeholder ? undefined : value;
        setText(next?.toString() ?? '');
        onChange(next);
      }}
    />
  );
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  workspaceFolder,
  workspaceId: workspaceIdProp,
  workspaceName,
  onOpenSpec,
  onAfterSave,
}) => {
  const [tab, setTab] = useState<SettingsTab>('agent');
  const { theme, choose } = useTheme();
  const [globalDraft, setGlobalDraft] = useState<GlobalSettings>(() => readGlobalSettings());
  const [workspaceDraft, setWorkspaceDraft] = useState<WorkspaceSettingsFile>({ version: 1 });
  const [contextDraft, setContextDraft] = useState('');
  const [workspaceId, setWorkspaceId] = useState<number | null>(workspaceIdProp);
  const [error, setError] = useState<string | null>(null);
  const [apiKeysDraft, setApiKeysDraft] = useState<Record<string, string>>({});
  // Only what was read is written back, so a failed or unfinished read can't blank out what is saved.
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [projectLoaded, setProjectLoaded] = useState(false);
  const { statuses, checking, check } = useAgentStatuses(open, () => getAgentMainContext(globalDraft));
  const provider = globalDraft.agentProvider;
  const defaultModel = globalDraft.agentDefaultModels[provider] ?? '';
  const agentReady = statuses?.find((s) => s.kind === provider)?.state === 'ready';
  const models = useAgentModels(workspaceFolder, globalDraft, open && tab === 'agent' && agentReady);

  const patch = (change: Partial<GlobalSettings>) => setGlobalDraft((d) => ({ ...d, ...change }));

  useEffect(() => {
    if (!open) return;
    setTab('agent');
    setGlobalDraft(readGlobalSettings());
    setError(null);
    setKeysLoaded(false);
    void window.electronAPI?.apiKeys?.get().then(
      (keys): void => {
        setApiKeysDraft(keys ?? {});
        setKeysLoaded(true);
      },
      (): void => setError('Your saved keys could not be read.')
    );
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  useEffect(() => {
    setWorkspaceId(workspaceIdProp);
  }, [workspaceIdProp]);

  const loadWorkspaceData = useCallback(async () => {
    if (!workspaceFolder || !open) return;
    const api = window.electronAPI;
    setProjectLoaded(false);
    try {
      const [rawFile, ws] = await Promise.all([
        api.workspace.readSettings(workspaceFolder),
        api.workspace.getByPath(workspaceFolder),
      ]);
      setWorkspaceDraft(normalizeWorkspaceSettingsFile(rawFile));
      setContextDraft(ws?.context_prompt ?? '');
      if (ws?.id != null) setWorkspaceId(ws.id);
      setProjectLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The project settings could not be read.');
    }
  }, [workspaceFolder, open]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  if (!open) return null;

  const checkAgents = () => {
    void check(true);
  };

  const save = async () => {
    try {
      writeGlobalSettings(globalDraft);
      const keys = keysLoaded ? await window.electronAPI.apiKeys?.set(apiKeysDraft) : undefined;
      if (keys && !keys.success) throw new Error(keys.error ?? 'Your keys could not be saved.');
      if (workspaceFolder && projectLoaded) {
        const res = await window.electronAPI.workspace.writeSettings(workspaceFolder, workspaceDraft);
        if (!res.success) throw new Error(res.error ?? 'The project settings could not be saved.');
        const id = workspaceId ?? (await window.electronAPI.workspace.getByPath(workspaceFolder))?.id ?? null;
        if (id != null) {
          await window.electronAPI.workspace.updateContext(id, contextDraft.trim() ? contextDraft : null);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    window.dispatchEvent(new Event(AGENT_SETTINGS_EVENT));
    onAfterSave?.();
    onClose();
  };

  const projectName = workspaceName?.trim() || workspaceFolder?.split('/').filter(Boolean).pop();
  const tabs: Array<[SettingsTab, string]> = [
    ['agent', 'Agent'],
    ['keys', 'Keys'],
    ['editor', 'General'],
    ...(workspaceFolder ? ([['project', 'Project']] as Array<[SettingsTab, string]>) : []),
  ];

  return (
    <div
      className="preferences-modal active"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sam-settings-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="preferences-content sam-settings">
        <header>
          <h2 id="sam-settings-title">Settings</h2>
          <button type="button" className="sam-icon-btn" onClick={onClose} aria-label="Close">
            <IconClose />
          </button>
        </header>
        <div className="sam-settings-tabs" role="tablist" aria-label="Settings">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="sam-settings-body" role="tabpanel">
          {error && (
            <div className="sam-msg-error" role="alert">
              {error}
            </div>
          )}

          {tab === 'agent' && (
            <>
              <p className="sam-settings-intro">
                The chat in the editor uses an agent installed on this Mac, with your own account.
              </p>
              <AgentSetup
                statuses={statuses}
                current={globalDraft.agentProvider}
                checking={checking}
                onChoose={(kind) => patch({ agentProvider: kind, agentChosen: true })}
                onCheckAgain={checkAgents}
              />
              <Field label="Default model" hint="For new chats. A model picked in a chat is only for that chat.">
                <select
                  value={defaultModel}
                  onChange={(e) =>
                    patch({
                      agentDefaultModels: { ...globalDraft.agentDefaultModels, [provider]: e.target.value },
                      agentChosen: true,
                    })
                  }
                >
                  <option value="">{AGENT_NAMES[provider]} default</option>
                  {defaultModel && !models?.some((m) => m.id === defaultModel) && (
                    <option value={defaultModel}>{defaultModel}</option>
                  )}
                  {models?.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </Field>
              <details className="sam-settings-more">
                <summary>Installed somewhere unusual?</summary>
                <Field label="Claude Code command">
                  <input
                    type="text"
                    spellCheck={false}
                    value={globalDraft.claudeBinaryPath}
                    placeholder="claude"
                    onChange={(e) => patch({ claudeBinaryPath: e.target.value })}
                    onBlur={checkAgents}
                  />
                </Field>
                <Field label="Codex command">
                  <input
                    type="text"
                    spellCheck={false}
                    value={globalDraft.codexBinaryPath}
                    placeholder="codex"
                    onChange={(e) => patch({ codexBinaryPath: e.target.value })}
                    onBlur={checkAgents}
                  />
                </Field>
              </details>
            </>
          )}

          {tab === 'keys' && (
            <>
              <p className="sam-settings-intro">All optional. Keys stay on this Mac, in SAM’s app folder.</p>
              {API_KEY_FIELDS.map(({ key, label, use }) => (
                <Field key={key} label={label} hint={use}>
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder="Not set"
                    disabled={!keysLoaded}
                    value={apiKeysDraft[key] ?? ''}
                    onChange={(e) => setApiKeysDraft((d) => ({ ...d, [key]: e.target.value }))}
                  />
                </Field>
              ))}
            </>
          )}

          {tab === 'editor' && (
            <>
              <Field label="Look">
                <select value={theme} onChange={(e) => choose(e.target.value as Theme)}>
                  {THEMES.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <hr />
              {LAYOUT_KEYS.map((key) => (
                <Field key={key} label={layoutFieldMeta[key].label} hint="Pixels">
                  <NumberInput
                    min={layoutFieldMeta[key].min}
                    max={layoutFieldMeta[key].max}
                    value={globalDraft.editorLayout[key]}
                    onChange={(n) =>
                      n !== undefined && patch({ editorLayout: { ...globalDraft.editorLayout, [key]: n } })
                    }
                  />
                </Field>
              ))}
              <button
                type="button"
                className="sam-link"
                onClick={() => patch({ editorLayout: { ...DEFAULT_GLOBAL_SETTINGS.editorLayout } })}
              >
                Reset panel sizes
              </button>
              <hr />
              <Field label="Files per page" hint="In the media library">
                <NumberInput
                  min={10}
                  max={500}
                  value={globalDraft.itemsPerPage}
                  onChange={(n) => patch({ itemsPerPage: n ?? DEFAULT_ITEMS_PER_PAGE })}
                />
              </Field>
              <Field label="Search delay" hint="Milliseconds after you stop typing">
                <NumberInput
                  min={0}
                  max={5000}
                  value={globalDraft.searchDebounceMs}
                  onChange={(n) => patch({ searchDebounceMs: n ?? DEFAULT_GLOBAL_SETTINGS.searchDebounceMs })}
                />
              </Field>
              <Field label="Show frame rate" hint="For finding out why playback stutters">
                <input
                  type="checkbox"
                  checked={globalDraft.performanceOverlayEnabled}
                  onChange={(e) => patch({ performanceOverlayEnabled: e.target.checked })}
                />
              </Field>
            </>
          )}

          {tab === 'project' && workspaceFolder && (
            <fieldset className="sam-settings-group" disabled={!projectLoaded}>
              <p className="sam-settings-intro">
                Only for <strong>{projectName}</strong>, in <code>{workspaceFolder}</code>
              </p>
              <label className="sam-field sam-field--stacked">
                <span>
                  Notes for the agent
                  <small>It reads these before every message.</small>
                </span>
                <textarea
                  rows={5}
                  value={contextDraft}
                  placeholder="For example: vertical video for Instagram, fast cuts, never cut mid-sentence."
                  onChange={(e) => setContextDraft(e.target.value)}
                />
              </label>
              <Field label="Start the agent in">
                <select
                  value={workspaceDraft.defaultAgentMode ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    setWorkspaceDraft((d) => ({
                      ...d,
                      defaultAgentMode: v === 'explore' || v === 'edit' ? v : undefined,
                    }));
                  }}
                >
                  <option value="">Edit (default)</option>
                  <option value="explore">Plan</option>
                  <option value="edit">Edit</option>
                </select>
              </Field>
              <hr />
              {LAYOUT_KEYS.map((key) => (
                <Field key={key} label={layoutFieldMeta[key].label} hint="Pixels, in this project">
                  <NumberInput
                    min={layoutFieldMeta[key].min}
                    max={layoutFieldMeta[key].max}
                    placeholder={String(globalDraft.editorLayout[key])}
                    value={workspaceDraft.layoutOverride?.[key]}
                    onChange={(n) =>
                      setWorkspaceDraft((d) => {
                        const next: Partial<EditorLayoutPrefs> = { ...d.layoutOverride };
                        if (n === undefined) delete next[key];
                        else next[key] = n;
                        return { ...d, layoutOverride: Object.keys(next).length ? next : undefined };
                      })
                    }
                  />
                </Field>
              ))}
              {onOpenSpec && (
                <button type="button" className="sam-link" onClick={onOpenSpec}>
                  Open the project’s raw edit data
                </button>
              )}
            </fieldset>
          )}
        </div>

        <footer>
          <button type="button" className="sam-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="sam-button is-primary" onClick={() => void save()}>
            Save
          </button>
        </footer>
      </div>
    </div>
  );
};
