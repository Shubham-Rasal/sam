import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AgentMainContext } from '../services/agent-provider';
import { getAgentMainContext, patchGlobalSettings, readGlobalSettings } from '../settings/global-settings';
import type { AgentProviderKind } from '../settings/types';
import { ChatMarkdown } from './ChatMarkdown';

function formatModelDisplayName(model: string): string {
  if (!model) return 'Select model';
  const tail = model.includes('/') ? model.split('/').pop()! : model;
  return tail.replace(/-/g, ' ');
}

function agentModeLabel(mode: 'explore' | 'edit'): 'Explore' | 'Edit' {
  if (mode === 'explore') return 'Explore';
  return 'Edit';
}

function agentProviderLabel(p: AgentProviderKind): string {
  if (p === 'opencode') return 'OpenCode';
  if (p === 'codex') return 'Codex';
  return 'Claude Code';
}

/** Electron: real path for a File from input/drag; empty if unavailable. */
function getLocalPathForFile(file: File): string {
  const api = window.electronAPI as { getPathForFile?: (f: File) => string } | undefined;
  if (typeof api?.getPathForFile === 'function') return api.getPathForFile(file);
  return (file as File & { path?: string }).path ?? '';
}

interface PermissionRequest {
  permissionId: string;
  sessionId: string;
  title: string;
  type: string;
  metadata: Record<string, unknown>;
  promptBody?: string;
}

function extractQuestionTextFromToolInput(
  tool: string,
  input: Record<string, unknown> | undefined
): string {
  const i = input ?? {};
  const keys = ['question', 'message', 'prompt', 'text', 'title', 'body'] as const;
  for (const k of keys) {
    const v = i[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  const strVals = Object.values(i).filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );
  if (strVals.length === 1) return strVals[0].trim();
  return '';
}

function isQuestionLikeTool(tool: string | undefined): boolean {
  if (!tool) return false;
  const t = tool.toLowerCase();
  return t === 'question' || t.includes('question');
}

/** Some models/providers emit the same internal monologue in both `reasoning` and `text` streams — keep it only in the thought chip. */
function stripLeadingReasoningFromText(text: string, reasoning: string): string {
  if (!reasoning || !text) return text;
  if (text.startsWith(reasoning)) {
    const rest = text.slice(reasoning.length);
    return rest.replace(/^\s+/, '');
  }
  return text;
}

function stripAssistantTextOfReasoning(
  text: string,
  reasoningFragments: readonly string[]
): string {
  let t = text;
  for (const r of reasoningFragments) {
    if (r) t = stripLeadingReasoningFromText(t, r);
  }
  return t;
}

interface ToolActivity {
  tool: string;
  status: 'running' | 'pending' | string;
  title: string;
}

/** OpenCode native todo items — shared with VideoEditor / Storyboard scratchpad. */
export interface AgentTodoItem {
  id?: string;
  content?: string;
  status?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant' | 'tool';
  kind?: 'user' | 'assistant' | 'reasoning' | 'tool' | 'todo';
  text: string;
  toolName?: string;
  toolStatus?: string;
  toolInput?: Record<string, unknown>;
  /** OpenCode `ToolStateCompleted.output` (SDK: string). */
  toolOutput?: string;
  toolError?: string;
  todoItems?: AgentTodoItem[];
}

function toolCallTitleFromMessage(msg: ChatMessage): string {
  const t = msg.text.trim();
  if (t.startsWith('✓')) return t.replace(/^✓\s*/, '').trim();
  if (t.startsWith('✗')) return t.replace(/^✗\s*/, '').trim();
  return t || msg.toolName || 'Tool';
}

function summarizeToolInput(input: Record<string, unknown>): string {
  const keys = Object.keys(input);
  if (keys.length === 0) return '';
  if (keys.length <= 3) {
    const parts = keys.map((k) => {
      const v = input[k];
      const s = typeof v === 'string' ? v : JSON.stringify(v);
      return `${k}: ${s.length > 40 ? `${s.slice(0, 37)}…` : s}`;
    });
    return parts.join(' · ');
  }
  return `${keys.length} fields`;
}

function ToolCallRowMain({
  toolName,
  title,
  preview,
  completed,
  running,
  failed,
}: {
  toolName: string;
  title: string;
  preview: string;
  completed?: boolean;
  running?: boolean;
  failed?: boolean;
}) {
  const hasPreview = Boolean(preview);
  return (
    <div className="editor-cursor-tool-call__main">
      <span className="editor-cursor-tool-call__prompt" aria-hidden>
        &gt;
      </span>
      <div className="editor-cursor-tool-call__body">
        <div className="editor-cursor-tool-call__title-line">
          <span className="editor-cursor-tool-call__title">{title}</span>
          {completed && !failed && (
            <span className="editor-cursor-tool-call__meta" title="Completed">
              Done
            </span>
          )}
          {failed && (
            <span className="editor-cursor-tool-call__meta editor-cursor-tool-call__meta--failed" title="Failed">
              Failed
            </span>
          )}
          {running && <span className="editor-cursor-tool-call__meta editor-cursor-tool-call__meta--pulse">…</span>}
        </div>
        <div className="editor-cursor-tool-call__tool-id">{toolName}</div>
        {hasPreview && <div className="editor-cursor-tool-call__preview">{preview}</div>}
      </div>
    </div>
  );
}

function ToolCallRow({
  toolName,
  title,
  toolInput,
  toolOutput,
  toolError,
  completed,
  running,
  failed,
}: {
  toolName: string;
  title: string;
  toolInput?: Record<string, unknown>;
  toolOutput?: string;
  toolError?: string;
  completed?: boolean;
  running?: boolean;
  failed?: boolean;
}) {
  const hasInput = toolInput && Object.keys(toolInput).length > 0;
  const hasOutput = typeof toolOutput === 'string' && toolOutput.length > 0;
  const preview = hasInput
    ? summarizeToolInput(toolInput!)
    : hasOutput
      ? toolOutput!.length > 120
        ? `${toolOutput!.slice(0, 117)}…`
        : toolOutput!
      : '';

  const shellClass = `editor-cursor-tool-call${completed ? ' editor-cursor-tool-call--done' : ''}${
    running ? ' editor-cursor-tool-call--running' : ''
  }${failed ? ' editor-cursor-tool-call--failed' : ''}`;

  if (running) {
    return (
      <div className={shellClass}>
        <ToolCallRowMain toolName={toolName} title={title} preview={preview} running />
      </div>
    );
  }

  return (
    <details className={shellClass}>
      <summary className="editor-cursor-tool-call__summary">
        <ToolCallRowMain
          toolName={toolName}
          title={title}
          preview={preview}
          completed={completed}
          failed={failed}
        />
      </summary>
      <div className="editor-cursor-tool-call__expand">
        <div className="editor-cursor-tool-call__expand-label">Arguments</div>
        {hasInput ? (
          <pre className="editor-cursor-tool-call__expand-pre">{JSON.stringify(toolInput, null, 2)}</pre>
        ) : (
          <div className="editor-cursor-tool-call__expand-empty">No arguments were recorded for this tool.</div>
        )}
        {toolError ? (
          <>
            <div className="editor-cursor-tool-call__expand-label editor-cursor-tool-call__expand-label--error">Error</div>
            <pre className="editor-cursor-tool-call__expand-pre editor-cursor-tool-call__expand-pre--error">{toolError}</pre>
          </>
        ) : null}
        <div className="editor-cursor-tool-call__expand-label editor-cursor-tool-call__expand-label--output">Output</div>
        {hasOutput ? (
          <pre className="editor-cursor-tool-call__expand-pre editor-cursor-tool-call__expand-pre--output">{toolOutput}</pre>
        ) : (
          <div className="editor-cursor-tool-call__expand-empty">
            {toolError ? '—' : 'No output for this tool.'}
          </div>
        )}
      </div>
    </details>
  );
}

interface AgentChatProps {
  workspaceFolder: string | null;
  spec?: unknown;
  currentTime?: number;
  agentMode?: 'explore' | 'edit';
  onAgentModeChange?: (mode: 'explore' | 'edit') => void;
  /** Called after media is copied into the workspace and registered (refresh asset list). */
  onWorkspaceMediaImport?: () => void;
  /** Lifted from parent — OpenCode todo stream (single IPC subscription in VideoEditor). */
  streamingTodos: AgentTodoItem[];
  setStreamingTodos: React.Dispatch<React.SetStateAction<AgentTodoItem[]>>;
  streamingTodosRef: React.MutableRefObject<AgentTodoItem[]>;
  /** Snapshot when a turn completes (before clearing streaming todos). */
  onTodoTurnComplete?: (todos: AgentTodoItem[]) => void;
  /** New user message / turn — clear frozen checklist on scratchpad. */
  onAgentTurnStart?: () => void;
  /** User cleared chat history. */
  onAgentChatClear?: () => void;
}

function MessageBlock({ msg }: { msg: ChatMessage }) {
  const kind = msg.kind ?? msg.role;
  if (kind === 'reasoning') {
    return (
      <details className="editor-cursor-chat-thought">
        <summary className="editor-cursor-chat-thought-summary">Thought</summary>
        <pre className="editor-cursor-chat-thought-body">{msg.text}</pre>
      </details>
    );
  }
  if (kind === 'todo' && msg.todoItems?.length) {
    return (
      <div className="editor-prompt-message editor-prompt-message-todo">
        <div className="editor-agent-todos-title">To-do</div>
        <ul className="editor-agent-todos-list">
          {msg.todoItems.map((item, j) => (
            <li key={item.id ?? j}>
              <span className={item.status === 'completed' ? 'editor-agent-todo-done' : ''}>
                {item.status === 'completed' ? '✓' : '○'} {item.content ?? ''}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (kind === 'tool') {
    const failed = msg.toolStatus === 'error';
    return (
      <div className="editor-prompt-message editor-prompt-message-tool">
        <ToolCallRow
          toolName={msg.toolName ?? 'tool'}
          title={toolCallTitleFromMessage(msg)}
          toolInput={msg.toolInput}
          toolOutput={msg.toolOutput}
          toolError={msg.toolError}
          completed={!failed}
          failed={failed}
        />
      </div>
    );
  }
  return (
    <div
      className={`editor-prompt-message editor-prompt-message-${msg.role}${
        msg.role === 'user' ? ' editor-cursor-chat-msg-user' : ''
      }${msg.role === 'assistant' ? ' editor-cursor-chat-msg-assistant' : ''}${
        msg.role === 'tool' ? ' editor-prompt-message-tool' : ''
      }`}
    >
      <ChatMarkdown>{msg.text}</ChatMarkdown>
    </div>
  );
}

const AgentChatInner: React.FC<AgentChatProps> = ({
  workspaceFolder,
  spec = {},
  currentTime = 0,
  agentMode = 'edit',
  onAgentModeChange,
  onWorkspaceMediaImport,
  streamingTodos,
  setStreamingTodos,
  streamingTodosRef,
  onTodoTurnComplete,
  onAgentTurnStart,
  onAgentChatClear,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  /** Raw assistant text stream (may duplicate reasoning); never render directly — use `displayStreamingText`. */
  const [rawStreamingText, setRawStreamingText] = useState('');
  const [streamingReasoning, setStreamingReasoning] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [pendingPermission, setPendingPermission] = useState<PermissionRequest | null>(null);
  const [agentQuestionText, setAgentQuestionText] = useState<string | null>(null);
  const [activeTools, setActiveTools] = useState<ToolActivity[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [currentModel, setCurrentModel] = useState<string>('');
  const [modelsLoading, setModelsLoading] = useState(true);
  const completedToolsThisTurnRef = useRef<ChatMessage[]>([]);
  const completedReasoningPartsRef = useRef<ChatMessage[]>([]);
  const streamingReasoningRef = useRef('');
  const rawStreamingTextRef = useRef('');
  const sessionIdRef = useRef<string>('');
  const workspaceFolderRef = useRef(workspaceFolder);
  workspaceFolderRef.current = workspaceFolder;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const sessionsMenuRef = useRef<HTMLDivElement>(null);
  /** Portal mounts the session list on `document.body`; clicks must not be treated as "outside" the menu. */
  const sessionsDropdownPortalRef = useRef<HTMLUListElement>(null);
  const sessionsBtnRef = useRef<HTMLButtonElement>(null);
  const [sessionsDropdownPos, setSessionsDropdownPos] = useState<{ top: number; left: number; minWidth: number } | null>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const importNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;

  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [sessionsMenuOpen, setSessionsMenuOpen] = useState(false);
  const [sessions, setSessions] = useState<Array<{ id: string; title: string; updatedAt: number }>>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  /** Bumps when global agent provider (or related settings) change so IPC uses fresh context. */
  const [agentSettingsRev, setAgentSettingsRev] = useState(0);
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);
  const providerMenuRef = useRef<HTMLDivElement>(null);

  const agentCtx: AgentMainContext = useMemo(() => {
    void agentSettingsRev;
    return getAgentMainContext();
  }, [agentSettingsRev]);

  /** What the person has to do before the chosen agent can answer (not installed / not signed in). */
  const [agentSetupHint, setAgentSetupHint] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    setAgentSetupHint(null);
    void window.electronAPI?.agent?.getProviderStatus?.(agentCtx).then((s) => {
      if (!stale && (!s.installed || s.authenticated === false)) setAgentSetupHint(s.message ?? null);
    });
    return () => {
      stale = true;
    };
  }, [agentCtx]);

  const chatTitle = useMemo(() => {
    const first = messages.find((m) => m.role === 'user');
    if (first?.text) {
      const t = first.text.trim().replace(/\s+/g, ' ');
      return t.length > 36 ? `${t.slice(0, 33)}…` : t;
    }
    return 'New chat';
  }, [messages]);

  /** Visible reply only — reasoning duplicated in the text channel stays in the thought chip. */
  const displayStreamingText = useMemo(
    () => stripLeadingReasoningFromText(rawStreamingText, streamingReasoning),
    [rawStreamingText, streamingReasoning]
  );

  /** True for ~320ms after each `streamingReasoning` update — shimmer while reasoning is still arriving. */
  const [reasoningPulse, setReasoningPulse] = useState(false);
  useEffect(() => {
    if (!streamingReasoning) {
      setReasoningPulse(false);
      return;
    }
    setReasoningPulse(true);
    const id = window.setTimeout(() => setReasoningPulse(false), 320);
    return () => window.clearTimeout(id);
  }, [streamingReasoning]);

  const showStreamingThoughtChip = useMemo(
    () =>
      isRunning &&
      (streamingReasoning.length > 0 ||
        (!displayStreamingText &&
          activeTools.length === 0 &&
          streamingTodos.length === 0)),
    [isRunning, streamingReasoning, displayStreamingText, activeTools.length, streamingTodos.length]
  );

  const thoughtShimmerActive = useMemo(
    () =>
      (streamingReasoning.length > 0 && reasoningPulse) ||
      (showStreamingThoughtChip && streamingReasoning.length === 0),
    [streamingReasoning, reasoningPulse, showStreamingThoughtChip]
  );

  /** "Thinking" while reasoning is still arriving; "Thought" once it has settled (answer may still stream). */
  const streamingThoughtSummaryLabel = thoughtShimmerActive ? 'Thinking' : 'Thought';

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (modeMenuRef.current && !modeMenuRef.current.contains(t)) setModeMenuOpen(false);
      if (modelMenuRef.current && !modelMenuRef.current.contains(t)) setModelMenuOpen(false);
      if (moreMenuRef.current && !moreMenuRef.current.contains(t)) setMoreMenuOpen(false);
      if (providerMenuRef.current && !providerMenuRef.current.contains(t)) setProviderMenuOpen(false);
      {
        const inSessionsTrigger = sessionsMenuRef.current?.contains(t);
        const inSessionsPortal = sessionsDropdownPortalRef.current?.contains(t);
        if (!inSessionsTrigger && !inSessionsPortal) {
          setSessionsMenuOpen(false);
          setSessionsDropdownPos(null);
        }
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    return () => {
      if (importNoticeTimeoutRef.current) clearTimeout(importNoticeTimeoutRef.current);
    };
  }, []);

  // Keep chat anchored at the latest message without visible travel.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [messages, rawStreamingText, displayStreamingText, streamingReasoning, activeTools, streamingTodos]);

  // Load available models and current model when provider settings change
  useEffect(() => {
    const api = window.electronAPI?.agent as
      | {
          getModels?: (ctx: AgentMainContext) => Promise<string[]>;
          getCurrentModel?: (ctx: AgentMainContext) => Promise<string>;
        }
      | undefined;
    if (!api?.getModels || !api?.getCurrentModel) return;
    setModelsLoading(true);
    const ctx = getAgentMainContext();
    Promise.all([api.getModels(ctx), api.getCurrentModel(ctx)])
      .then(([modelList, model]) => {
        setModels(modelList);
        setCurrentModel(model || '');
      })
      .catch(() => setModels([]))
      .finally(() => setModelsLoading(false));
  }, [agentSettingsRev]);

  const handleModelChange = useCallback(
    async (modelId: string) => {
      const agent = window.electronAPI?.agent as
        | { setModel?: (id: string, ctx: AgentMainContext) => Promise<{ success?: boolean }> }
        | undefined;
      if (!modelId || !agent?.setModel) return;
      const ctx = getAgentMainContext();
      const result = await agent.setModel(modelId, ctx);
      if (result?.success) {
        setCurrentModel(modelId);
        patchGlobalSettings({ defaultModelId: modelId });
      }
    },
    []
  );

  // Load chat history for the active agent provider when workspace or provider changes
  useEffect(() => {
    const api = window.electronAPI?.agent as
      | { fetchHistory?: (w: string | null, ctx: AgentMainContext) => Promise<{ sessionId: string; messages: unknown[] }> }
      | undefined;
    if (!api?.fetchHistory) return;
    const ctx = getAgentMainContext();
    api
      .fetchHistory(workspaceFolder, ctx)
      .then(({ sessionId, messages }) => {
        if (sessionId) {
          sessionIdRef.current = sessionId;
          setActiveSessionId(sessionId);
        }
        setMessages(
          (messages as Array<{
            role: 'user' | 'assistant' | 'tool';
            text: string;
            toolName?: string;
            toolStatus?: 'completed' | 'error';
            toolInput?: Record<string, unknown>;
            toolOutput?: string;
            toolError?: string;
          }>).map((m) => ({
            role: m.role,
            kind: m.role === 'tool' ? 'tool' : undefined,
            text: m.text,
            toolName: m.toolName,
            toolStatus: m.toolStatus,
            toolInput: m.toolInput,
            toolOutput: m.toolOutput,
            toolError: m.toolError,
          }))
        );
      })
      .catch(() => {
        // No history or error — start with empty chat
      });
  }, [workspaceFolder, agentSettingsRev]);

  const refreshSessionsList = useCallback(async () => {
    const api = window.electronAPI?.agent as
      | {
          listSessions?: (
            w: string | null,
            ctx: AgentMainContext
          ) => Promise<Array<{ id: string; title: string; updatedAt: number }>>;
        }
      | undefined;
    if (!api?.listSessions) return;
    try {
      const list = await api.listSessions(workspaceFolderRef.current, getAgentMainContext());
      setSessions(list);
    } catch {
      /* ignore */
    }
  }, []);

  const openSessionsMenu = useCallback(async () => {
    const next = !sessionsMenuOpen;
    setSessionsMenuOpen(next);
    setModeMenuOpen(false);
    setModelMenuOpen(false);
    setMoreMenuOpen(false);
    if (!next) { setSessionsDropdownPos(null); return; }
    // Calculate fixed position from button so the dropdown escapes overflow:hidden parents
    if (sessionsBtnRef.current) {
      const r = sessionsBtnRef.current.getBoundingClientRect();
      const dropW = 260;
      const left = Math.min(r.right - dropW, window.innerWidth - dropW - 8);
      setSessionsDropdownPos({ top: r.bottom + 4, left: Math.max(8, left), minWidth: dropW });
    }
    const api = window.electronAPI?.agent as
      | {
          listSessions?: (
            w: string | null,
            ctx: AgentMainContext
          ) => Promise<Array<{ id: string; title: string; updatedAt: number }>>;
        }
      | undefined;
    if (!api?.listSessions) return;
    setSessionsLoading(true);
    try {
      setSessions(await api.listSessions(workspaceFolderRef.current, getAgentMainContext()));
    } finally {
      setSessionsLoading(false);
    }
  }, [sessionsMenuOpen]);

  const handleSelectOpenCodeSession = useCallback(
    async (sessionId: string) => {
      const api = window.electronAPI?.agent as
        | {
            loadSession?: (p: {
              sessionId: string;
              workspaceFolder: string | null;
              agentContext: AgentMainContext;
            }) => Promise<{
              sessionId: string;
              messages: Array<{
                role: 'user' | 'assistant' | 'tool';
                text: string;
                toolName?: string;
                toolStatus?: 'completed' | 'error';
                toolInput?: Record<string, unknown>;
                toolOutput?: string;
                toolError?: string;
              }>;
            }>;
          }
        | undefined;
      if (!api?.loadSession) return;
      setSessionsLoading(true);
      try {
        const { sessionId: sid, messages: raw } = await api.loadSession({
          sessionId,
          workspaceFolder: workspaceFolderRef.current,
          agentContext: getAgentMainContext(),
        });
        sessionIdRef.current = sid;
        setActiveSessionId(sid);
        setMessages(
          raw.map((m) => ({
            role: m.role,
            kind: m.role === 'tool' ? 'tool' : undefined,
            text: m.text,
            toolName: m.toolName,
            toolStatus: m.toolStatus,
            toolInput: m.toolInput,
            toolOutput: m.toolOutput,
            toolError: m.toolError,
          }))
        );
        setSessionsMenuOpen(false);
      } catch {
        /* ignore */
      } finally {
        setSessionsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    const api = window.electronAPI?.agent;
    if (!api) return;

    const unsubDelta = api.onStreamDelta?.((data) => {
      const delta = data.delta ?? data.text ?? '';
      if (data.kind === 'reasoning') {
        setStreamingReasoning((prev) => {
          const next = prev + delta;
          streamingReasoningRef.current = next;
          return next;
        });
      } else {
        setRawStreamingText((prev) => {
          const next = prev + delta;
          rawStreamingTextRef.current = next;
          return next;
        });
      }
    });

    const unsubPart = api.onPart?.((data) => {
      if (data.type === 'reasoning' && data.text) {
        completedReasoningPartsRef.current.push({ role: 'assistant', kind: 'reasoning', text: data.text });
      }
    });

    const unsubDone = api.onDone?.((donePayload?: { cancelled?: boolean }) => {
      void refreshSessionsList();
      const sync = window.electronAPI?.agent as
        | { getCurrentSessionId?: (ctx: AgentMainContext) => Promise<string | null> }
        | undefined;
      void sync?.getCurrentSessionId?.(getAgentMainContext()).then((id) => {
        if (id) setActiveSessionId(id);
      });
      setIsRunning(false);
      setActiveTools([]);
      setAgentQuestionText(null);
      const cancelled = donePayload?.cancelled === true;
      const reasoning = streamingReasoningRef.current;
      const todos = streamingTodosRef.current;
      const reasoningFromParts = completedReasoningPartsRef.current
        .filter((m) => m.kind === 'reasoning' && m.text)
        .map((m) => m.text!);
      let text = stripAssistantTextOfReasoning(rawStreamingTextRef.current, [
        ...reasoningFromParts,
        reasoning,
      ]);
      if (cancelled) {
        text = text.trim()
          ? `${text.trim()}\n\n— Stopped.`
          : '— Stopped.';
      }
      onTodoTurnComplete?.(todos);
      setStreamingReasoning('');
      setStreamingTodos([]);
      streamingTodosRef.current = [];
      setRawStreamingText('');
      streamingReasoningRef.current = '';
      rawStreamingTextRef.current = '';
      setMessages((m) => {
        const next = [...m];
        for (const msg of completedToolsThisTurnRef.current) {
          next.push(msg);
        }
        completedToolsThisTurnRef.current = [];
        if (todos.length) {
          next.push({ role: 'assistant', kind: 'todo', text: '', todoItems: todos });
        }
        const reasoningPartsSnapshot = [...completedReasoningPartsRef.current];
        completedReasoningPartsRef.current = [];
        for (const msg of reasoningPartsSnapshot) {
          next.push(msg);
        }
        if (
          reasoning &&
          !reasoningPartsSnapshot.some((m) => m.kind === 'reasoning' && m.text === reasoning)
        ) {
          next.push({ role: 'assistant', kind: 'reasoning', text: reasoning });
        }
        if (text) {
          next.push({ role: 'assistant', text });
        }
        return next;
      });
    });

    const unsubError = api.onError?.((data) => {
      setIsRunning(false);
      setActiveTools([]);
      setAgentQuestionText(null);
      setStreamingTodos([]);
      setRawStreamingText('');
      setStreamingReasoning('');
      completedToolsThisTurnRef.current = [];
      completedReasoningPartsRef.current = [];
      streamingReasoningRef.current = '';
      streamingTodosRef.current = [];
      rawStreamingTextRef.current = '';
      setMessages((m) => [...m, { role: 'assistant', text: `Something went wrong: ${data.error}` }]);
    });

    const unsubTool = api.onTool?.((data) => {
      if (isQuestionLikeTool(data.tool)) {
        if (data.status === 'running' || data.status === 'pending') {
          const q = extractQuestionTextFromToolInput(data.tool, data.input);
          setAgentQuestionText(q || data.title || null);
        } else {
          setAgentQuestionText(null);
        }
      }
      if (data.status === 'running' || data.status === 'pending') {
        setActiveTools((prev) => {
          const existing = prev.findIndex((t) => t.tool === data.tool);
          const row = { tool: data.tool, status: data.status, title: data.title };
          if (existing >= 0) {
            const next = [...prev];
            next[existing] = row;
            return next;
          }
          return [...prev, row];
        });
      } else if (data.status === 'completed' || data.status === 'error') {
        setActiveTools((prev) => prev.filter((t) => t.tool !== data.tool));
        if (data.status === 'completed') {
          completedToolsThisTurnRef.current.push({
            role: 'tool',
            kind: 'tool',
            text: `✓ ${data.title}`,
            toolName: data.tool,
            toolStatus: 'completed',
            toolInput: data.input,
            toolOutput: data.output,
          });
        } else if (data.status === 'error') {
          completedToolsThisTurnRef.current.push({
            role: 'tool',
            kind: 'tool',
            text: `✗ ${data.title}`,
            toolName: data.tool,
            toolStatus: 'error',
            toolInput: data.input,
            toolError: data.error,
          });
        }
      }
    });

    const unsubPermission = api.onPermissionPending?.((data) => {
      setPendingPermission(data);
    });

    return () => {
      unsubDelta?.();
      unsubPart?.();
      unsubDone?.();
      unsubError?.();
      unsubTool?.();
      unsubPermission?.();
    };
  }, [refreshSessionsList, onTodoTurnComplete, setStreamingTodos, streamingTodosRef]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const prompt = textareaRef.current?.value?.trim() ?? '';
      if (!prompt || prompt.length < 2) return;
      if (!window.electronAPI?.agent?.send) return;

      onAgentTurnStart?.();

      if (textareaRef.current) {
        textareaRef.current.value = '';
        textareaRef.current.style.height = 'auto';
      }
      setMessages((prev) => [...prev, { role: 'user', text: prompt }]);
      setRawStreamingText('');
      setStreamingReasoning('');
      setStreamingTodos([]);
      setActiveTools([]);
      completedToolsThisTurnRef.current = [];
      completedReasoningPartsRef.current = [];
      streamingReasoningRef.current = '';
      streamingTodosRef.current = [];
      rawStreamingTextRef.current = '';
      setIsRunning(true);
      setAgentQuestionText(null);

      try {
        await window.electronAPI.agent.send({
          prompt,
          sessionId: sessionIdRef.current,
          spec,
          currentTime: currentTimeRef.current,
          workspaceFolder,
          agentMode,
          agentContext: getAgentMainContext(),
        });
      } catch (err) {
        setIsRunning(false);
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: `Something went wrong: ${err instanceof Error ? err.message : String(err)}` },
        ]);
      } finally {
        setIsRunning(false);
      }
    },
    [workspaceFolder, spec, agentMode, onAgentTurnStart]
  );

  const handleNewChat = useCallback(() => {
    onAgentChatClear?.();
    // Generate a new session ID so subsequent messages are associated with this
    // chat and can resume context via the SDK's `resume` option. Without this,
    // sessionIdRef stays '' and setResumeId is never called → every follow-up
    // message starts a fresh Claude Code session with no conversation history.
    const newId = `sam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    sessionIdRef.current = newId;
    setActiveSessionId(newId);
    window.electronAPI?.agent?.newSession?.(newId, getAgentMainContext());
    setMessages([]);
    setRawStreamingText('');
    setStreamingReasoning('');
    setStreamingTodos([]);
    streamingTodosRef.current = [];
    setActiveTools([]);
    setPendingPermission(null);
    setAgentQuestionText(null);
  }, [onAgentChatClear, setStreamingTodos, streamingTodosRef]);

  const handleCancel = useCallback(async () => {
    try {
      await window.electronAPI?.agent?.cancel?.(getAgentMainContext());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!isRunning) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void handleCancel();
        return;
      }
      if (e.key === 'c' && e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        const el = e.target as HTMLElement | null;
        const tag = el?.tagName ?? '';
        if (tag !== 'TEXTAREA' && tag !== 'INPUT' && !el?.isContentEditable) {
          e.preventDefault();
          void handleCancel();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isRunning, handleCancel]);

  const handlePermissionResponse = useCallback(
    (response: 'once' | 'always' | 'reject') => {
      if (!pendingPermission) return;
      window.electronAPI?.agent?.permissionResponse?.({
        sessionId: pendingPermission.sessionId,
        permissionId: pendingPermission.permissionId,
        response,
        agentContext: getAgentMainContext(),
      });
      setPendingPermission(null);
    },
    [pendingPermission]
  );

  const handleProviderChange = useCallback((next: AgentProviderKind) => {
    patchGlobalSettings({ agentProvider: next });
    setAgentSettingsRev((n) => n + 1);
    setProviderMenuOpen(false);
    sessionIdRef.current = '';
    setActiveSessionId(null);
    setMessages([]);
    window.electronAPI?.agent?.newSession?.('', getAgentMainContext());
  }, []);

  // Allow input when agent is waiting for a question answer (question tool running/pending)
  const isWaitingForQuestion =
    !!agentQuestionText ||
    activeTools.some(
      (t) =>
        (t.status === 'running' || t.status === 'pending') && isQuestionLikeTool(t.tool)
    );
  const inputDisabled = (isRunning && !isWaitingForQuestion) || !!pendingPermission;

  const modelOptions = useMemo(() => {
    const list = [...models];
    if (currentModel && !list.includes(currentModel)) list.unshift(currentModel);
    return list;
  }, [models, currentModel]);

  const adjustTextareaHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 40), 160)}px`;
  }, []);

  const showImportNotice = useCallback((msg: string) => {
    if (importNoticeTimeoutRef.current) clearTimeout(importNoticeTimeoutRef.current);
    setImportNotice(msg);
    importNoticeTimeoutRef.current = setTimeout(() => {
      setImportNotice(null);
      importNoticeTimeoutRef.current = null;
    }, 5000);
  }, []);

  const runImport = useCallback(
    async (sourcePaths: string[]) => {
      if (!workspaceFolder || sourcePaths.length === 0) return;
      const wsApi = window.electronAPI?.workspace as
        | {
            importMediaFiles?: (
              folder: string,
              paths: string[]
            ) => Promise<{
              success: boolean;
              error?: string;
              imported: Array<{ path: string; name: string; size: number; type: 'image' | 'video' }>;
            }>;
          }
        | undefined;
      if (!wsApi?.importMediaFiles) {
        showImportNotice('Import is not available.');
        return;
      }
      setImportBusy(true);
      try {
        const res = await wsApi.importMediaFiles(workspaceFolder, sourcePaths);
        const items = res?.imported ?? [];
        if (res?.success && items.length > 0) {
          const n = items.length;
          const v = items.filter((i) => i.type === 'video').length;
          const imgs = n - v;
          const parts: string[] = [];
          if (v) parts.push(`${v} video${v === 1 ? '' : 's'}`);
          if (imgs) parts.push(`${imgs} image${imgs === 1 ? '' : 's'}`);
          showImportNotice(`Added ${parts.join(' & ')} to the library.`);
          onWorkspaceMediaImport?.();
        } else if (!res?.success) {
          showImportNotice(res?.error ?? 'Import failed.');
        } else {
          showImportNotice('No supported media files (images or video).');
        }
      } catch (err) {
        console.warn('[AgentChat] importMediaFiles:', err);
        showImportNotice(err instanceof Error ? err.message : 'Import failed.');
      } finally {
        setImportBusy(false);
      }
    },
    [workspaceFolder, onWorkspaceMediaImport, showImportNotice]
  );

  const handlePickMediaFiles = useCallback(async () => {
    if (!workspaceFolder) return;
    const pick = window.electronAPI?.workspace as { pickMediaFiles?: () => Promise<string[] | null> } | undefined;
    const paths = await pick?.pickMediaFiles?.();
    if (paths?.length) await runImport(paths);
  }, [runImport, workspaceFolder]);

  const handleMediaInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      e.target.value = '';
      if (!files?.length) return;
      const paths: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const p = getLocalPathForFile(files[i]);
        if (p) paths.push(p);
      }
      if (paths.length) void runImport(paths);
    },
    [runImport]
  );

  const attachDisabled = !workspaceFolder || importBusy;
  const handleComposerDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);
  const handleComposerDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (attachDisabled) return;
      const files = Array.from(e.dataTransfer.files);
      const paths: string[] = [];
      for (const f of files) {
        const p = getLocalPathForFile(f);
        if (p) paths.push(p);
      }
      if (paths.length) void runImport(paths);
    },
    [attachDisabled, runImport]
  );

  return (
    <div className="editor-prompt-chat editor-agent-chat editor-cursor-chat">
      <header className="editor-cursor-chat-header">
        <div className="editor-cursor-chat-tabs" role="tablist">
          <button type="button" className="editor-cursor-chat-tab active" role="tab" aria-selected>
            <span className="editor-cursor-chat-tab-label">{chatTitle}</span>
          </button>
        </div>
        <div className="editor-cursor-chat-header-tools">
          <button
            type="button"
            className="editor-cursor-chat-icon-btn"
            title="New chat"
            aria-label="New chat"
            onClick={handleNewChat}
          >
            <IconPlus />
          </button>
          <div className="editor-cursor-chat-sessions-wrap" ref={sessionsMenuRef}>
            <button
              ref={sessionsBtnRef}
              type="button"
              className="editor-cursor-chat-icon-btn"
              title="Past chats — switch between threads for this workspace"
              aria-label="Past chat threads"
              aria-haspopup="listbox"
              aria-expanded={sessionsMenuOpen}
              onClick={() => void openSessionsMenu()}
            >
              <IconSessions />
            </button>
            {sessionsMenuOpen && sessionsDropdownPos && createPortal(
              <ul
                ref={sessionsDropdownPortalRef}
                className="editor-cursor-chat-dropdown editor-cursor-chat-dropdown--sessions"
                role="listbox"
                aria-label="Chat sessions"
                style={{
                  position: 'fixed',
                  top: sessionsDropdownPos.top,
                  left: sessionsDropdownPos.left,
                  minWidth: sessionsDropdownPos.minWidth,
                  bottom: 'auto',
                  zIndex: 9999,
                }}
              >
                {sessionsLoading && sessions.length === 0 ? (
                  <li className="editor-cursor-chat-dropdown-empty">Loading sessions…</li>
                ) : sessions.length === 0 ? (
                  <li className="editor-cursor-chat-dropdown-empty">No sessions yet</li>
                ) : (
                  sessions.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={activeSessionId === s.id}
                        title={s.title}
                        className={`editor-cursor-chat-dropdown-item editor-cursor-chat-dropdown-item--session ${activeSessionId === s.id ? 'current' : ''}`}
                        onClick={() => void handleSelectOpenCodeSession(s.id)}
                      >
                        <span className="editor-cursor-chat-session-title">{s.title}</span>
                        {s.updatedAt > 0 && (
                          <span className="editor-cursor-chat-dropdown-hint">
                            {new Date(s.updatedAt).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </button>
                    </li>
                  ))
                )}
              </ul>,
              document.body
            )}
          </div>
          <div className="editor-cursor-chat-more-wrap" ref={moreMenuRef}>
            <button
              type="button"
              className="editor-cursor-chat-icon-btn"
              title="More"
              aria-label="More"
              aria-expanded={moreMenuOpen}
              onClick={() => setMoreMenuOpen((o) => !o)}
            >
              <IconMore />
            </button>
            {moreMenuOpen && (
              <div className="editor-cursor-chat-dropdown editor-cursor-chat-dropdown--right" role="menu">
                <button
                  type="button"
                  className="editor-cursor-chat-dropdown-item"
                  role="menuitem"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    handleNewChat();
                  }}
                >
                  Clear chat
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="editor-prompt-messages editor-cursor-chat-messages">
        {messages.length === 0 && !isRunning && (
          <div className="editor-cursor-chat-empty">
            <p className="editor-cursor-chat-empty-title">SAM Agent</p>
            {/* The hint replaces the intro so it fits a narrow panel without scrolling out of view. */}
            {agentSetupHint ? (
              <p className="editor-cursor-chat-setup" role="status">
                {agentSetupHint}
              </p>
            ) : (
              <p className="editor-cursor-chat-empty-text">
                Use Explore to plan and ideate; switch to Edit to change the timeline. Add clips, captions, or
                describe the cut you want.
              </p>
            )}
          </div>
        )}

        {messages.map((msg, i) => (
          <MessageBlock key={i} msg={msg} />
        ))}

        {agentQuestionText && (
          <div className="editor-agent-question-card" role="status">
            <div className="editor-agent-question-label">The assistant is asking</div>
            <div className="editor-agent-question-text">{agentQuestionText}</div>
            <div className="editor-agent-question-hint">Type your reply below.</div>
          </div>
        )}

        {/* Active tool calls */}
        {activeTools.map((t) => (
          <div key={t.tool} className="editor-prompt-message editor-prompt-message-tool">
            <ToolCallRow toolName={t.tool} title={t.title || t.tool} running />
          </div>
        ))}

        {/* Streaming todos */}
        {streamingTodos.length > 0 && (
          <div className="editor-prompt-message editor-prompt-message-todo">
            <div className="editor-agent-todos-title">To-do</div>
            <ul className="editor-agent-todos-list">
              {streamingTodos.map((item, j) => (
                <li key={item.id ?? j}>
                  <span className={item.status === 'completed' ? 'editor-agent-todo-done' : ''}>
                    {item.status === 'completed' ? '✓' : '○'} {item.content ?? ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Thought chip: streams reasoning only here; collapsed — open to watch text stream in */}
        {showStreamingThoughtChip && (
          <details
            className={`editor-cursor-chat-thought${thoughtShimmerActive ? ' editor-cursor-chat-thought--streaming' : ''}`}
            aria-busy={thoughtShimmerActive}
          >
            <summary className="editor-cursor-chat-thought-summary">{streamingThoughtSummaryLabel}</summary>
            <pre className="editor-cursor-chat-thought-body">{streamingReasoning}</pre>
          </details>
        )}

        {/* Streaming text (final answer) — derived so reasoning never flashes in the main bubble */}
        {displayStreamingText && (
          <div className="editor-prompt-message editor-prompt-message-assistant editor-cursor-chat-msg-assistant editor-prompt-message-streaming">
            <ChatMarkdown>{displayStreamingText}</ChatMarkdown>
            <span className="editor-prompt-streaming-cursor" aria-hidden="true" />
          </div>
        )}

        {/* Thinking/working indicator */}
        {isRunning &&
          !displayStreamingText &&
          !streamingReasoning &&
          !showStreamingThoughtChip &&
          activeTools.length === 0 &&
          streamingTodos.length === 0 && (
            <div className="editor-cursor-chat-thinking">
              <span className="editor-cursor-chat-thinking-dot" />
              <span className="editor-cursor-chat-thinking-dot" />
              <span className="editor-cursor-chat-thinking-dot" />
            </div>
          )}

        {/* Permission approval */}
        {pendingPermission && (
          <div className="editor-agent-permission">
            <div className="editor-agent-permission-title">SAM needs your permission</div>
            <div className="editor-agent-permission-desc">{pendingPermission.title}</div>
            {pendingPermission.promptBody?.trim() && (
              <pre className="editor-agent-permission-body">{pendingPermission.promptBody}</pre>
            )}
            <div className="editor-agent-permission-actions">
              <button
                type="button"
                className="editor-agent-permission-btn editor-agent-permission-btn-allow"
                onClick={() => handlePermissionResponse('once')}
              >
                Allow once
              </button>
              <button
                type="button"
                className="editor-agent-permission-btn editor-agent-permission-btn-always"
                onClick={() => handlePermissionResponse('always')}
              >
                Always allow
              </button>
              <button
                type="button"
                className="editor-agent-permission-btn editor-agent-permission-btn-deny"
                onClick={() => handlePermissionResponse('reject')}
              >
                Deny
              </button>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <div
        className="editor-cursor-chat-composer"
        onDragOver={handleComposerDragOver}
        onDrop={handleComposerDrop}
      >
        {importNotice && (
          <div className="editor-cursor-chat-import-notice" role="status">
            {importNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="editor-cursor-chat-form">
          <div className="editor-cursor-chat-input-shell">
            <textarea
              ref={textareaRef}
              className="editor-cursor-chat-textarea"
              placeholder={isWaitingForQuestion ? 'Type your answer…' : 'Add a follow-up'}
              disabled={inputDisabled}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              rows={1}
              onInput={adjustTextareaHeight}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <div className="editor-cursor-chat-toolbar">
              <div className="editor-cursor-chat-toolbar-left">
                {onAgentModeChange && (
                  <div className="editor-cursor-chat-mode-wrap" ref={modeMenuRef}>
                    <button
                      type="button"
                      className={`editor-cursor-chat-mode-pill editor-cursor-chat-mode-pill--${agentMode} ${
                        modeMenuOpen ? 'open' : ''
                      }`}
                      aria-haspopup="listbox"
                      aria-expanded={modeMenuOpen}
                      aria-label={`Agent mode: ${agentModeLabel(agentMode)}`}
                      title={`${agentModeLabel(agentMode)} mode — click to switch`}
                      onClick={() => {
                        setModeMenuOpen((o) => !o);
                        setModelMenuOpen(false);
                      }}
                    >
                      <IconChatBubble className="editor-cursor-chat-mode-icon" />
                      <span>{agentModeLabel(agentMode)}</span>
                      <IconChevronDown className="editor-cursor-chat-chevron" />
                    </button>
                    {modeMenuOpen && (
                      <ul className="editor-cursor-chat-dropdown" role="listbox">
                        <li>
                          <button
                            type="button"
                            className="editor-cursor-chat-dropdown-item"
                            onClick={() => {
                              onAgentModeChange('explore');
                              setModeMenuOpen(false);
                            }}
                          >
                            Explore
                            <span className="editor-cursor-chat-dropdown-hint">Plan &amp; ideate without edits</span>
                          </button>
                        </li>
                        <li>
                          <button
                            type="button"
                            className="editor-cursor-chat-dropdown-item"
                            onClick={() => {
                              onAgentModeChange('edit');
                              setModeMenuOpen(false);
                            }}
                          >
                            Edit
                            <span className="editor-cursor-chat-dropdown-hint">Apply changes to the timeline</span>
                          </button>
                        </li>
                      </ul>
                    )}
                  </div>
                )}

                <div className="editor-cursor-chat-provider-wrap" ref={providerMenuRef}>
                  <button
                    type="button"
                    className="editor-cursor-chat-model-trigger"
                    aria-haspopup="listbox"
                    aria-expanded={providerMenuOpen}
                    title="Agent backend"
                    onClick={() => {
                      setProviderMenuOpen((o) => !o);
                      setModeMenuOpen(false);
                      setModelMenuOpen(false);
                    }}
                  >
                    <span className="editor-cursor-chat-model-label">{agentProviderLabel(agentCtx.providerKind)}</span>
                    <IconChevronDown className="editor-cursor-chat-chevron" />
                  </button>
                  {providerMenuOpen && (
                    <ul className="editor-cursor-chat-dropdown" role="listbox" aria-label="Agent provider">
                      {(['opencode', 'codex', 'claude'] as const).map((p) => (
                        <li key={p}>
                          <button
                            type="button"
                            className={`editor-cursor-chat-dropdown-item ${agentCtx.providerKind === p ? 'current' : ''}`}
                            onClick={() => handleProviderChange(p)}
                          >
                            {agentProviderLabel(p)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="editor-cursor-chat-model-wrap" ref={modelMenuRef}>
                  <button
                    type="button"
                    className="editor-cursor-chat-model-trigger"
                    aria-haspopup="listbox"
                    aria-expanded={modelMenuOpen}
                    disabled={modelsLoading}
                    onClick={() => {
                      setModelMenuOpen((o) => !o);
                      setModeMenuOpen(false);
                      setProviderMenuOpen(false);
                    }}
                  >
                    <span className="editor-cursor-chat-model-label">
                      {modelsLoading ? 'Loading…' : formatModelDisplayName(currentModel)}
                    </span>
                    <IconChevronDown className="editor-cursor-chat-chevron" />
                  </button>
                  {modelMenuOpen && (
                    <ul className="editor-cursor-chat-dropdown editor-cursor-chat-dropdown--wide" role="listbox">
                      {modelOptions.length === 0 ? (
                        <li className="editor-cursor-chat-dropdown-empty">No models available</li>
                      ) : (
                        modelOptions.map((m) => (
                          <li key={m}>
                            <button
                              type="button"
                              className={`editor-cursor-chat-dropdown-item ${m === currentModel ? 'current' : ''}`}
                              onClick={() => {
                                void handleModelChange(m);
                                setModelMenuOpen(false);
                              }}
                            >
                              {formatModelDisplayName(m)}
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </div>
              </div>

              <div className="editor-cursor-chat-toolbar-right">
                {isRunning && (
                  <button
                    type="button"
                    className="editor-cursor-chat-icon-btn editor-cursor-chat-toolbar-icon editor-cursor-chat-stop-pause-btn"
                    title="Stop generation (Esc)"
                    aria-label="Stop generation"
                    onClick={() => void handleCancel()}
                  >
                    <IconPause />
                  </button>
                )}
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept="image/*,video/*,audio/*,.mp4,.mov,.webm,.mkv,.avi,.m4v,.mp3,.wav,.m4a,.m4b,.aac,.flac,.ogg,.opus"
                  multiple
                  className="editor-cursor-chat-file-input"
                  tabIndex={-1}
                  onChange={handleMediaInputChange}
                />
                <button
                  type="button"
                  className="editor-cursor-chat-icon-btn editor-cursor-chat-toolbar-icon"
                  title={workspaceFolder ? 'Add media from disk' : 'Open a workspace to import media'}
                  aria-label="Add media from disk"
                  disabled={attachDisabled}
                  onClick={() => {
                    if (!workspaceFolder) {
                      showImportNotice('Open a workspace to import media.');
                      return;
                    }
                    if (importBusy) return;
                    void handlePickMediaFiles();
                  }}
                >
                  <IconPaperclip />
                </button>
                <button
                  type="button"
                  className="editor-cursor-chat-icon-btn editor-cursor-chat-toolbar-icon"
                  title={workspaceFolder ? 'Attach images or video' : 'Open a workspace to import media'}
                  aria-label="Attach images or video"
                  disabled={attachDisabled}
                  onClick={() => {
                    if (!workspaceFolder) {
                      showImportNotice('Open a workspace to import media.');
                      return;
                    }
                    mediaInputRef.current?.click();
                  }}
                >
                  <IconImage />
                </button>
                <button
                  type="submit"
                  className="editor-cursor-chat-send"
                  disabled={inputDisabled}
                  title="Send"
                  aria-label="Send message"
                >
                  <IconSend />
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

function IconPlus() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function IconPause() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
      <rect x="3" y="2" width="3.25" height="10" rx="0.75" />
      <rect x="7.75" y="2" width="3.25" height="10" rx="0.75" />
    </svg>
  );
}

function IconSessions() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M4.5 3.5h7a1.5 1.5 0 011.5 1.5v5a1.5 1.5 0 01-1.5 1.5H9l-2 2v-2H4.5A1.5 1.5 0 013 10V5a1.5 1.5 0 011.5-1.5z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
        opacity="0.45"
      />
      <path
        d="M3 6.5h7a1.5 1.5 0 011.5 1.5v4a1.5 1.5 0 01-1.5 1.5H8.5l-1.5 1.5v-1.5H3A1.5 1.5 0 011.5 12V8A1.5 1.5 0 013 6.5z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconMore() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <circle cx="3" cy="8" r="1.25" />
      <circle cx="8" cy="8" r="1.25" />
      <circle cx="13" cy="8" r="1.25" />
    </svg>
  );
}

function IconChevronDown({ className }: { className?: string }) {
  return (
    <svg className={className} width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
      <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconChatBubble({ className }: { className?: string }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path
        d="M3.5 11V4.5C3.5 3.67 4.17 3 5 3h6c.83 0 1.5.67 1.5 1.5v4c0 .83-.67 1.5-1.5 1.5H6.5L3.5 11z"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconPaperclip() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M11 4.5L6.5 9a1.5 1.5 0 102.12 2.12L12.62 7.12a2.5 2.5 0 00-3.54-3.54L4.56 8.1a3.5 3.5 0 104.95 4.95l4.5-4.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconImage() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <rect x="2.5" y="3.5" width="11" height="9" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="5.5" cy="6.5" r="1" fill="currentColor" />
      <path d="M2 11.5l3-3 2.5 2.5L12 6l2 2.5V12a1 1 0 01-1 1H3a1 1 0 01-1-1v-.5z" fill="currentColor" opacity="0.35" />
    </svg>
  );
}

function IconSend() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M8 12V5M5 8l3-3 3 3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const AgentChat = React.memo(AgentChatInner);
