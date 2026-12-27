import React, { useRef, useEffect, useState } from 'react';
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
  type AgentProviderKind,
} from '../settings/types';
import { getAgentMainContext, readGlobalSettings, writeGlobalSettings } from '../settings/global-settings';
import { normalizeWorkspaceSettingsFile } from '../settings/workspace-merge';
import { THEMES, type Theme } from '../shared/theme';
import { useTheme } from '../shell/useTheme';
import { AgentSetup } from './AgentSetup';
import { IconClose, IconSparkles, IconLock, IconFolder, IconLayoutGrid, IconEye, IconEyeOff } from './EditorIcons';
import { AGENT_NAMES, AGENT_SETTINGS_EVENT, useAgentModels, useAgentStatuses } from './useAgentChat';

const AGENT_KINDS: AgentProviderKind[] = ['claude', 'codex'];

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
  { key: 'GEMINI_API_KEY', label: 'Gemini', use: 'Footage analysis and voiceovers' },
  { key: 'ELEVENLABS_API_KEY', label: 'ElevenLabs', use: 'Voiceovers' },
  { key: 'PEXELS_API_KEY', label: 'Pexels', use: 'Stock footage' },
  { key: 'TAVILY_API_KEY', label: 'Tavily', use: 'Web search' },
  { key: 'ANTHROPIC_API_KEY', label: 'Anthropic', use: 'Claude Code when signed out' },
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
        if (next !== value) onChange(next);
      }}
    />
  );
}

export function SettingsModal(props: SettingsModalProps) {
  return props.open ? <SettingsDialog key={props.workspaceFolder} {...props} /> : null;
}

const SettingsDialog: React.FC<SettingsModalProps> = ({
  onClose,
  workspaceFolder,
  workspaceId: workspaceIdProp,
  workspaceName,
  onOpenSpec,
  onAfterSave,
}) => {
  const [tab, setTab] = useState<SettingsTab>('agent');
  const { theme, choose } = useTheme();
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [themeDraft, setThemeDraft] = useState<Theme>();
  const [visibleKey, setVisibleKey] = useState<string>();
  const [initial] = useState(readGlobalSettings);
  const [globalDraft, setGlobalDraft] = useState(initial);
  const original = useRef<{ keys?: Record<string, string>; project?: WorkspaceSettingsFile; context?: string }>({});
  const [workspaceDraft, setWorkspaceDraft] = useState<WorkspaceSettingsFile>({ version: 1 });
  const [contextDraft, setContextDraft] = useState('');
  const [workspaceId, setWorkspaceId] = useState<number | null>(workspaceIdProp);
  const [error, setError] = useState<string | null>(null);
  const [apiKeysDraft, setApiKeysDraft] = useState<Record<string, string>>({});
  // Only what was read is written back, so a failed or unfinished read can't blank out what is saved.
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [projectLoaded, setProjectLoaded] = useState(false);
  const { statuses, checking, check } = useAgentStatuses(true, () => getAgentMainContext(globalDraft));
  const provider = globalDraft.agentProvider;
  const defaultModel = globalDraft.agentDefaultModels[provider] ?? '';
  const { models } = useAgentModels(workspaceFolder, globalDraft,
    tab === 'agent' && !!statuses?.some((s) => s.kind === provider && s.state === 'ready'));

  const patch = (change: Partial<GlobalSettings>) => setGlobalDraft((d) => ({ ...d, ...change }));

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  useEffect(() => {
    let active = true;
    const api = window.electronAPI;
    if (!api?.apiKeys) setError('API key storage is unavailable.');
    else void api.apiKeys.get().then((keys) => {
      if (!active) return;
      original.current.keys = keys ?? {};
      setApiKeysDraft(original.current.keys);
      setKeysLoaded(true);
    }, () => {
      if (active) setError('Your saved keys could not be read.');
    });
    if (workspaceFolder) {
      void Promise.all([
        api.workspace.readSettings(workspaceFolder),
        api.workspace.getByPath(workspaceFolder),
      ]).then(([file, ws]) => {
        if (!active) return;
        original.current.project = normalizeWorkspaceSettingsFile(file);
        original.current.context = ws?.context_prompt ?? '';
        setWorkspaceDraft(original.current.project);
        setContextDraft(original.current.context);
        if (ws?.id != null) setWorkspaceId(ws.id);
        setProjectLoaded(true);
      }).catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'The project settings could not be read.');
      });
    }
    return () => { active = false; };
  }, [workspaceFolder]);

  const checkAgents = () => {
    void check(true);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const api = window.electronAPI;
      if (keysLoaded && apiKeysDraft !== original.current.keys) {
        const result = await api.apiKeys?.set(apiKeysDraft);
        if (!result?.success) throw new Error(result?.error ?? 'Your keys could not be saved.');
        original.current.keys = apiKeysDraft;
      }
      if (workspaceFolder && projectLoaded) {
        if (contextDraft !== original.current.context) {
          const id = workspaceId ?? (await api.workspace.getByPath(workspaceFolder))?.id;
          if (id == null) throw new Error('Open this project before saving agent notes.');
          const result = await api.workspace.updateContext(id, contextDraft.trim() ? contextDraft : null);
          if (!result.success) throw new Error(result.error ?? 'Could not save agent notes.');
          original.current.context = contextDraft;
        }
        if (workspaceDraft !== original.current.project) {
          const result = await api.workspace.writeSettings(workspaceFolder, workspaceDraft);
          if (!result.success) throw new Error(result.error ?? 'Could not save project settings.');
          original.current.project = workspaceDraft;
        }
      }
      if (globalDraft !== initial && !writeGlobalSettings(globalDraft)) {
        throw new Error('Could not save app settings. Check available storage.');
      }
      if (themeDraft && themeDraft !== theme) await choose(themeDraft);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSaving(false);
      return;
    }
    window.dispatchEvent(new Event(AGENT_SETTINGS_EVENT));
    onAfterSave?.();
    onClose();
  };

  const projectName = workspaceName?.trim() || workspaceFolder?.split('/').filter(Boolean).pop();
  const tabs = [
    { id: 'agent', label: 'Agent', Icon: IconSparkles },
    { id: 'keys', label: 'API keys', Icon: IconLock },
    { id: 'editor', label: 'General', Icon: IconLayoutGrid },
    { id: 'project', label: 'Project', Icon: IconFolder },
  ] as const;
  const sections = tabs.filter(({ id }) => id !== 'project' || workspaceFolder);

  return (
    <dialog
      ref={dialog}
      className="preferences-modal active sam-settings-overlay"
      aria-labelledby="sam-settings-title"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      onMouseDown={(e) => {
        if (!saving && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="preferences-content sam-settings">
        <header>
          <h2 id="sam-settings-title">Settings</h2>
          <button type="button" className="sam-icon-btn" disabled={saving} onClick={onClose} aria-label="Close">
            <IconClose />
          </button>
        </header>
        <div className="sam-settings-tabs" role="tablist" aria-label="Settings">
          {sections.map(({ id, label, Icon }, index) => (
            <button key={id} type="button" role="tab" id={`settings-${id}`}
              aria-controls="settings-panel" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1}
              onClick={() => { setVisibleKey(undefined); setTab(id); }}
              onKeyDown={(event) => {
                const count = sections.length;
                const next = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count,
                  Home: 0, End: count - 1 }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                const button = document.getElementById(`settings-${sections[next].id}`);
                button?.focus();
                button?.click();
              }}>
              <Icon />{label}
            </button>
          ))}
        </div>
        {error && <div className="sam-msg-error" role="alert">{error}</div>}
        <fieldset key={tab} disabled={saving} className="sam-settings-body" id="settings-panel" role="tabpanel" aria-labelledby={`settings-${tab}`}>
          {tab === 'agent' && (
            <>
              <p className="sam-settings-intro">
                Choose the agent SAM uses for chat on this Mac.
              </p>
              <AgentSetup
                statuses={statuses}
                current={globalDraft.agentProvider}
                checking={checking}
                onChoose={(kind) => patch({ agentProvider: kind, agentChosen: true })}
                onCheckAgain={checkAgents}
              />
              <Field label="Default model" hint="New chats use this model. Changes in the chat menu apply only to that chat.">
                <select
                  value={defaultModel}
                  onChange={(e) => patch({ agentDefaultModels: { ...globalDraft.agentDefaultModels, [provider]: e.target.value }, agentChosen: true })}
                >
                  <option value="">{AGENT_NAMES[provider]} default</option>
                  {defaultModel && !models?.some((m) => m.id === defaultModel) && (
                    <option value={defaultModel}>{defaultModel}</option>
                  )}
                  {models?.filter((m) => m.id).map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </Field>
              <fieldset className="sam-settings-checks">
                <legend>Show in the chat menu</legend>
                {AGENT_KINDS.map((kind) => {
                  const inUse = kind === globalDraft.agentProvider;
                  return (
                    <label key={kind} title={inUse ? 'The agent in use always shows' : undefined}>
                      <input
                        type="checkbox"
                        disabled={inUse}
                        checked={inUse || !globalDraft.agentsHidden.includes(kind)}
                        onChange={(e) =>
                          patch({
                            agentsHidden: e.target.checked
                              ? globalDraft.agentsHidden.filter((k) => k !== kind)
                              : [...globalDraft.agentsHidden, kind],
                          })
                        }
                      />
                      {AGENT_NAMES[kind]}
                    </label>
                  );
                })}
              </fieldset>
              <details className="sam-settings-more">
                <summary>Custom commands and paths</summary>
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
                <Field label="Codex folder" hint="Only for a second Codex account (CODEX_HOME)">
                  <input
                    type="text"
                    spellCheck={false}
                    value={globalDraft.codexHomePath}
                    placeholder="~/.codex"
                    onChange={(e) => patch({ codexHomePath: e.target.value })}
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
                <div className="sam-field" key={key}>
                  <label htmlFor={key}>{label}<small>{use}</small></label>
                  <div className="sam-key-input">
                    <input id={key} type={visibleKey === key ? 'text' : 'password'}
                      autoComplete="off" spellCheck={false} placeholder="Not set" disabled={!keysLoaded}
                      value={apiKeysDraft[key] ?? ''}
                      onChange={(e) => setApiKeysDraft((d) => ({ ...d, [key]: e.target.value }))}
                    />
                    <button type="button" className="sam-icon-btn" disabled={!apiKeysDraft[key]}
                      aria-label={`${visibleKey === key ? 'Hide' : 'Show'} ${label} key`}
                      onClick={() => setVisibleKey(visibleKey === key ? undefined : key)}>
                      {visibleKey === key ? <IconEyeOff /> : <IconEye />}
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}

          {tab === 'editor' && (
            <>
              <fieldset className="sam-theme-options">
                <legend>Appearance</legend>
                {THEMES.map(([id, label]) => (
                  <label key={id}>
                    <input type="radio" name="appearance" checked={(themeDraft ?? theme) === id}
                      onChange={() => setThemeDraft(id)} />
                    <span className={`sam-theme-preview is-${id}`} aria-hidden="true" />
                    {id === 'system' ? 'System' : label}
                  </label>
                ))}
              </fieldset>
              <hr />
              <h3>Panel sizes</h3>
              {LAYOUT_KEYS.map((key) => (
                <Field key={key} label={layoutFieldMeta[key].label} hint={`${layoutFieldMeta[key].min}–${layoutFieldMeta[key].max} px`}>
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
              <Field label="Show frame rate" hint="Display FPS during playback">
                <input
                  type="checkbox"
                  checked={globalDraft.performanceOverlayEnabled}
                  onChange={(e) => patch({ performanceOverlayEnabled: e.target.checked })}
                />
              </Field>
              <hr />
              <h3>Experimental</h3>
              <Field label="Edit by hand" hint="Adds a button that opens the full timeline. Still being worked on.">
                <input
                  type="checkbox"
                  checked={globalDraft.handEditingEnabled}
                  onChange={(e) => patch({ handEditingEnabled: e.target.checked })}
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
              <h3>Project panel sizes</h3>
              <p className="sam-settings-intro">Leave a field empty to use the size from General.</p>
              {LAYOUT_KEYS.map((key) => (
                <Field key={key} label={layoutFieldMeta[key].label} hint="Pixels">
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
        </fieldset>

        <footer>
          <button type="button" className="sam-button" disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="sam-button is-primary" disabled={saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </footer>
      </div>
    </dialog>
  );
};
