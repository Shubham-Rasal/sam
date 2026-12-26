import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import type { AgentMainContext } from '../services/agent-provider';
import { getAgentMainContext, patchGlobalSettings, readGlobalSettings } from '../settings/global-settings';
import type { GlobalSettings } from '../settings/types';
import {
  applyAgentEvent,
  type AgentModel,
  type AgentPermission,
  type AgentProviderKind,
  type AgentSessionSummary,
  type ChatItem,
  type ProviderStatus,
} from '../shared/agent-chat';
import { writeMessage, type SentComment, type TimedComment } from '../shared/timed-comments';

/** Sent when the agent settings change somewhere else, such as in Settings. */
export const AGENT_SETTINGS_EVENT = 'sam:agent-settings';

export const AGENT_NAMES: Record<AgentProviderKind, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
};

/** With the chosen agent working, look again at most this often, when the person returns to SAM. */
const RECHECK_READY_MS = 60_000;
/** While it is missing or signed out they are probably in Terminal fixing that, so look often. */
const RECHECK_WAITING_MS = 5_000;

/**
 * Finds the agents installed on this Mac and whether they are signed in, and keeps looking: one that is
 * installed or signed in from Terminal shows up by itself.
 */
export function useAgentStatuses(active: boolean, getContext: () => AgentMainContext = getAgentMainContext) {
  const [statuses, setStatuses] = useState<ProviderStatus[] | null>(null);
  const [checking, setChecking] = useState(false);
  const getContextRef = useRef(getContext);
  getContextRef.current = getContext;
  const latest = useRef({ statuses: null as ProviderStatus[] | null, at: 0, request: 0 });

  const check = useCallback(async (refresh: boolean, quiet = false) => {
    const api = window.electronAPI?.agent;
    if (!api?.getStatuses) return;
    const request = ++latest.current.request;
    latest.current.at = Date.now();
    if (!quiet) setChecking(true);
    try {
      const next = await api.getStatuses(getContextRef.current(), refresh);
      // A newer check may have used other settings: only its answer counts.
      if (request !== latest.current.request) return;
      latest.current.statuses = next;
      latest.current.at = Date.now();
      setStatuses(next);
    } catch (err) {
      console.error('[Agent] Could not check the agents:', err);
    } finally {
      if (request === latest.current.request) setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    const isWaiting = () => {
      const { providerKind } = getContextRef.current();
      return latest.current.statuses?.find((s) => s.kind === providerKind)?.state !== 'ready';
    };
    const recheck = () => {
      if (document.hidden || !latest.current.statuses) return;
      if (Date.now() - latest.current.at < (isWaiting() ? RECHECK_WAITING_MS : RECHECK_READY_MS)) return;
      void check(latest.current.statuses.some((s) => s.state === 'missing'), true);
    };
    const timer = setInterval(() => isWaiting() && recheck(), RECHECK_WAITING_MS);
    window.addEventListener('focus', recheck);
    void check(false);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', recheck);
    };
  }, [active, check]);

  return { statuses, checking, check };
}

/** The models the chosen agent offers. Null until they are known. */
export function useAgentModels(workspaceFolder: string | null, settings: GlobalSettings, ready: boolean) {
  const provider = settings.agentProvider;
  // Kept with its agent, so a model is never looked up in another agent's list.
  const [catalog, setCatalog] = useState<{ provider: AgentProviderKind; models: AgentModel[] } | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    const api = window.electronAPI?.agent;
    setCatalog(null);
    if (!api?.getModels || !ready) return;
    let stale = false;
    api.getModels(workspaceFolder, getAgentMainContext(settingsRef.current)).then(
      (models) => !stale && setCatalog({ provider, models }),
      () => !stale && setCatalog({ provider, models: [] })
    );
    return () => {
      stale = true;
    };
  }, [workspaceFolder, provider, ready]);

  return catalog?.provider === provider ? catalog.models : null;
}

/** What the chat needs to know about the comments on the video. */
export interface ChatReview {
  comments: TimedComment[];
  remove: (id: string) => void;
  /** Called once the comments are part of a message on its way to the agent. */
  clear: () => void;
  /** Goes to the comment in the video and opens it there. */
  open: (comment: TimedComment) => void;
  /** Goes to where a comment that was already sent pointed. */
  show: (comment: SentComment) => void;
}

/** One conversation with the chosen agent about the open project. */
function useAgentChatState(
  workspaceFolder: string | null,
  agentMode: 'explore' | 'edit',
  review: ChatReview,
  firstMessage: string | null
) {
  const [settings, setSettings] = useState(readGlobalSettings);
  const provider = settings.agentProvider;
  const defaultModel = settings.agentDefaultModels[provider] ?? '';
  /** Picked in this chat only. Null follows the default; empty is the agent's own default. */
  const [chatModel, setChatModel] = useState<string | null>(null);

  const [items, setItems] = useState<ChatItem[]>([]);
  const [draft, setDraft] = useState('');
  const [running, setRunning] = useState(false);
  const { statuses, checking, check } = useAgentStatuses(!running);
  const status = statuses?.find((s) => s.kind === provider) ?? null;
  const ready = status?.state === 'ready';
  const models = useAgentModels(workspaceFolder, settings, ready);
  const wanted = chatModel ?? defaultModel;
  // A model can disappear from an account. Use the agent's own default then instead of failing.
  const model = models?.length && !models.some((m) => m.id === wanted) ? '' : wanted;
  const [stopping, setStopping] = useState(false);
  const [loading, setLoading] = useState(false);
  const [permission, setPermission] = useState<AgentPermission | null>(null);
  const [sessionId, setSessionId] = useState('');
  const [sessions, setSessions] = useState<AgentSessionSummary[] | null>(null);

  const sessionRef = useRef('');
  /** Rises whenever another chat is shown, so an answer that arrives late is not put into it. */
  const viewRef = useRef(0);
  /** The turn in progress: which chat it belongs to, and the settings it was started with. */
  const runRef = useRef<{ view: number; ctx: AgentMainContext } | null>(null);
  const settingsChangedRef = useRef(false);

  const showChat = useCallback((id: string, next: ChatItem[]) => {
    viewRef.current += 1;
    sessionRef.current = id;
    setSessionId(id);
    setItems(next);
    setPermission(null);
  }, []);

  const saveSettings = useCallback((patch: Parameters<typeof patchGlobalSettings>[0]) => {
    setSettings(patchGlobalSettings(patch));
  }, []);

  const reloadSettings = useCallback(() => {
    // Changing agents under a running turn would leave it without a Stop button.
    if (runRef.current) {
      settingsChangedRef.current = true;
      return;
    }
    settingsChangedRef.current = false;
    setSettings(readGlobalSettings());
    void check(false);
  }, [check]);

  useEffect(() => {
    window.addEventListener(AGENT_SETTINGS_EVENT, reloadSettings);
    return () => window.removeEventListener(AGENT_SETTINGS_EVENT, reloadSettings);
  }, [reloadSettings]);

  // Until the person picks an agent, use one that already works on this Mac.
  useEffect(() => {
    const current = readGlobalSettings();
    if (!statuses || current.agentChosen || runRef.current) return;
    if (statuses.find((s) => s.kind === current.agentProvider)?.state === 'ready') return;
    const ready = statuses.find((s) => s.state === 'ready');
    if (ready) saveSettings({ agentProvider: ready.kind });
  }, [statuses, saveSettings]);

  // A turn edits whatever project is open, so it must not outlive the project it was started in.
  useEffect(
    () => () => {
      if (runRef.current) void window.electronAPI?.agent?.cancel?.(runRef.current.ctx);
    },
    [workspaceFolder]
  );

  // The latest chat of this project with this agent. Opened once: an agent that signs out for a while
  // must not take the open conversation with it.
  const openedRef = useRef('');
  useEffect(() => {
    showChat('', []);
    setSessions(null);
    openedRef.current = '';
  }, [workspaceFolder, provider, showChat]);

  useEffect(() => setChatModel(null), [workspaceFolder, provider, defaultModel]);

  useEffect(() => {
    const api = window.electronAPI?.agent;
    const chatOf = `${provider}:${workspaceFolder ?? ''}`;
    if (!api?.fetchHistory || !ready || openedRef.current === chatOf) return;
    openedRef.current = chatOf;
    const view = viewRef.current;
    setLoading(true);
    api
      .fetchHistory(workspaceFolder, getAgentMainContext())
      .then((history) => {
        if (viewRef.current === view) showChat(history.sessionId, history.items);
      })
      .catch((err) => console.error('[Agent] Could not open the last chat:', err))
      .finally(() => setLoading(false));
  }, [workspaceFolder, provider, ready, showChat]);

  useEffect(() => {
    return window.electronAPI?.agent?.onEvent?.((event) => {
      if (runRef.current?.view !== viewRef.current) return;
      if (event.type === 'session') {
        sessionRef.current = event.sessionId;
        setSessionId(event.sessionId);
      } else if (event.type === 'permission') {
        setPermission(event.permission);
      } else if (event.type === 'permission-closed') {
        setPermission((p) => (p?.id === event.id ? null : p));
      } else {
        if (event.type === 'done' || event.type === 'error') {
          setPermission(null);
          setSessions(null);
        }
        setItems((prev) => applyAgentEvent(prev, event));
      }
    });
  }, []);

  const send = useCallback(
    async (text: string) => {
      const api = window.electronAPI?.agent;
      const prompt = writeMessage(text, review.comments);
      if (!api?.send || runRef.current || !prompt) return;
      viewRef.current += 1;
      const run = { view: viewRef.current, ctx: { ...getAgentMainContext(), modelId: model } };
      runRef.current = run;
      setRunning(true);
      review.clear();
      setItems((prev) => [...prev, { kind: 'user', text: prompt }]);
      try {
        await api.send({ prompt, sessionId: sessionRef.current, workspaceFolder, agentMode, agentContext: run.ctx });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (viewRef.current === run.view) setItems((prev) => applyAgentEvent(prev, { type: 'error', message }));
      } finally {
        runRef.current = null;
        setRunning(false);
        setStopping(false);
        if (settingsChangedRef.current) reloadSettings();
      }
    },
    [workspaceFolder, agentMode, model, reloadSettings, review]
  );

  // A project made from the start page begins with the request typed there. If no agent can take it
  // yet, it waits in the message box.
  const firstSentRef = useRef(false);
  useEffect(() => {
    if (!firstMessage || firstSentRef.current || !statuses) return;
    const switching = !ready && !settings.agentChosen && statuses.some((s) => s.state === 'ready');
    if (switching) return;
    firstSentRef.current = true;
    if (ready) void send(firstMessage);
    else setDraft(firstMessage);
  }, [firstMessage, statuses, ready, settings.agentChosen, send]);

  const stop = useCallback(() => {
    if (!runRef.current) return;
    setStopping(true);
    void window.electronAPI?.agent?.cancel?.(runRef.current.ctx);
  }, []);

  const answerPermission = useCallback(
    (response: 'once' | 'always' | 'reject') => {
      if (!permission || !runRef.current) return;
      setPermission(null);
      void window.electronAPI?.agent?.permissionResponse?.({
        sessionId: permission.sessionId,
        permissionId: permission.id,
        response,
        agentContext: runRef.current.ctx,
      });
    },
    [permission]
  );

  const newChat = useCallback(() => {
    if (runRef.current) return;
    showChat('', []);
    setChatModel(null);
  }, [showChat]);

  const refreshSessions = useCallback(async () => {
    try {
      setSessions((await window.electronAPI?.agent?.listSessions?.(workspaceFolder, getAgentMainContext())) ?? []);
    } catch (err) {
      console.error('[Agent] Could not list the chats:', err);
      setSessions([]);
    }
  }, [workspaceFolder]);

  const openSession = useCallback(
    async (id: string) => {
      if (runRef.current) return;
      const view = viewRef.current;
      try {
        const history = await window.electronAPI?.agent?.loadSession?.(id, workspaceFolder, getAgentMainContext());
        if (!history || viewRef.current !== view) return;
        showChat(history.sessionId, history.items);
        setChatModel(null);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (viewRef.current === view) setItems((prev) => applyAgentEvent(prev, { type: 'error', message }));
      }
    },
    [workspaceFolder, showChat]
  );

  const chooseProvider = useCallback(
    (kind: AgentProviderKind) => {
      if (!runRef.current) saveSettings({ agentProvider: kind, agentChosen: true });
    },
    [saveSettings]
  );

  const chooseModel = useCallback(
    (id: string) => {
      setChatModel(id);
      saveSettings({ agentChosen: true });
    },
    [saveSettings]
  );

  const checkAgain = useCallback(() => void check(true), [check]);
  const modelLabel = model ? (models?.find((m) => m.id === model)?.label ?? model.split('/').pop() ?? model) : '';

  return useMemo(
    () => ({
      items, draft, setDraft, running, stopping, loading, permission, provider, status, statuses, checking, checkAgain,
      models, model, modelLabel, sessionId, sessions, send, stop, answerPermission, newChat, refreshSessions,
      openSession, chooseProvider, chooseModel, review,
    }),
    [
      items, draft, running, stopping, loading, permission, provider, status, statuses, checking, checkAgain,
      models, model, modelLabel, sessionId, sessions, send, stop, answerPermission, newChat, refreshSessions,
      openSession, chooseProvider, chooseModel, review,
    ]
  );
}

type AgentChatState = ReturnType<typeof useAgentChatState>;
const AgentChatContext = createContext<AgentChatState | null>(null);

/**
 * Keeps the conversation above the panels: hiding the chat panel or switching tabs must not lose it,
 * and streaming text must not redraw the editor.
 */
export function AgentChatProvider({
  workspaceFolder,
  agentMode,
  review,
  firstMessage = null,
  children,
}: {
  workspaceFolder: string | null;
  agentMode: 'explore' | 'edit';
  /** Keep it stable: the whole conversation is redrawn when it changes. */
  review: ChatReview;
  /** Sent by itself once an agent is ready. */
  firstMessage?: string | null;
  children: React.ReactNode;
}) {
  const chat = useAgentChatState(workspaceFolder, agentMode, review, firstMessage);
  return <AgentChatContext.Provider value={chat}>{children}</AgentChatContext.Provider>;
}

export function useAgentChat(): AgentChatState {
  const chat = useContext(AgentChatContext);
  if (!chat) throw new Error('useAgentChat needs an AgentChatProvider above it');
  return chat;
}
