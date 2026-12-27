import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import type { AgentMainContext, AgentMode } from '../services/agent-provider';
import { getAgentMainContext, patchGlobalSettings, readGlobalSettings } from '../settings/global-settings';
import {
  applyAgentEvent,
  startedTurn,
  supportedOptions,
  type AgentAnswers,
  type AgentModel,
  type AgentOptions,
  type AgentPermission,
  type AgentProviderKind,
  type AgentQuestion,
  type AgentSessionSummary,
  type AgentUsage,
  type ChatItem,
  type ProviderStatus,
  type TurnOutcome,
} from '../shared/agent-chat';
import { readMessage, writeMessage, type SentComment, type TimedComment } from '../shared/timed-comments';
import { followRange } from './follow-edits';
import type { EditSpec } from './types';

/** Sent when the agent settings change somewhere else, such as in Settings. */
export const AGENT_SETTINGS_EVENT = 'sam:agent-settings';

export const AGENT_NAMES: Record<AgentProviderKind, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
};

/** With the chosen agent working, look again at most this often, when the person returns to SAM. */
const RECHECK_READY_MS = 60_000;
/** While it is missing or signed out they are probably in Terminal fixing that, so look often. */
const RECHECK_WAITING_MS = 5_000;

export function useAgentModels(workspaceFolder: string | null, settings: ReturnType<typeof readGlobalSettings>, ready: boolean) {
  const provider = settings.agentProvider;
  // Never validate the newly selected provider against the previous catalog.
  const [catalog, setCatalog] = useState<{ provider: AgentProviderKind; models: AgentModel[] } | null>(null);
  const listed = catalog?.provider === provider ? catalog.models : null;
  useEffect(() => {
    const api = window.electronAPI?.agent;
    setCatalog(null);
    if (!api?.getModels || !ready) return;
    let stale = false;
    api.getModels(workspaceFolder, getAgentMainContext(settings)).then(
      (list) => !stale && setCatalog({ provider, models: list }),
      () => !stale && setCatalog({ provider, models: [] })
    );
    return () => {
      stale = true;
    };
  }, [workspaceFolder, provider, ready, settings.claudeBinaryPath, settings.codexBinaryPath, settings.codexHomePath]);
  const custom = settings.agentCustomModels[provider];
  /** What the agent offers, and the models the person typed in themselves. */
  const models = useMemo(() => {
    if (!listed) return null;
    const own = (custom ?? []).filter((id) => !listed.some((m) => m.id === id));
    return [...listed, ...own.map((id): AgentModel => ({ id, label: id }))];
  }, [listed, custom]);
  return { models, hasCatalog: !!listed?.length };
}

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

/** What the chat needs to know about the comments on the video. */
export interface ChatReview {
  comments: TimedComment[];
  remove: (id: string) => void;
  /** Called once the comments are part of a message on its way to the agent. */
  clear: () => void;
  /** Pins comments to the video again, when the message they were part of is changed or taken back. */
  putBack: (comments: SentComment[]) => void;
  /** Goes to the comment in the video and opens it there. */
  open: (comment: TimedComment) => void;
  /** Goes to where a comment that was already sent pointed. */
  show: (comment: SentComment) => void;
}

/** The cut the conversation is about. */
export interface ChatTimeline {
  get: () => EditSpec;
  subscribe: (listener: () => void) => () => void;
  /** False until the saved project is on the timeline; opening it is not an edit. */
  loaded: () => boolean;
  /** Puts an earlier cut back as one step that can be undone. */
  restore: (spec: EditSpec) => void;
}

/** A message written while the agent was busy. It is sent when its turn comes. */
export interface QueuedMessage {
  id: string;
  text: string;
  comments: SentComment[];
  images: string[];
  mode: AgentMode;
}

type NewMessage = Omit<QueuedMessage, 'id'>;

const queueKey = (folder: string) => `sam-queue:${folder}`;

/** Messages that were still waiting when the project was closed. */
function readSavedQueue(folder: string | null): QueuedMessage[] {
  if (!folder) return [];
  try {
    const list = JSON.parse(localStorage.getItem(queueKey(folder)) ?? '[]') as QueuedMessage[];
    return list.filter(
      (m) => typeof m?.id === 'string' && typeof m.text === 'string' && Array.isArray(m.comments) && Array.isArray(m.images)
    );
  } catch {
    return [];
  }
}

function saveQueue(folder: string | null, queue: QueuedMessage[]): void {
  if (!folder) return;
  try {
    if (queue.length) localStorage.setItem(queueKey(folder), JSON.stringify(queue));
    else localStorage.removeItem(queueKey(folder));
  } catch (err) {
    console.error('[Agent] Could not save the waiting messages:', err);
  }
}

const isEmpty = (m: NewMessage) => !m.text.trim() && !m.comments.length && !m.images.length;

/** Which turn the nth message on screen started, or null if it never reached the agent. */
function turnOf(items: ChatItem[], index: number): number | null {
  const messages = items.filter((i) => i.kind === 'user');
  const message = messages[index];
  return message && startedTurn(message) ? messages.slice(0, index).filter(startedTurn).length : null;
}

/** Adds news about usage to what is known. Limits arrive one at a time. */
function mergeUsage(before: AgentUsage | null, news: AgentUsage): AgentUsage {
  const limits = [...(before?.limits ?? [])];
  for (const limit of news.limits ?? []) {
    const at = limits.findIndex((l) => l.label === limit.label);
    if (at >= 0) limits[at] = limit;
    else limits.push(limit);
  }
  return { used: news.used ?? before?.used, max: news.max ?? before?.max, limits };
}

/** One conversation with the chosen agent about the open project. */
function useAgentChatState(
  workspaceFolder: string | null,
  agentMode: AgentMode,
  review: ChatReview,
  timeline: ChatTimeline,
  firstMessage: string | null
) {
  const [settings, setSettings] = useState(readGlobalSettings);
  const provider = settings.agentProvider;
  const [chatModel, setChatModel] = useState<string | null>(null);

  const [items, setItems] = useState<ChatItem[]>([]);
  const [draft, setDraft] = useState('');
  const [running, setRunning] = useState(false);
  const { statuses, checking, check } = useAgentStatuses(!running);
  const [stopping, setStopping] = useState(false);
  const [loading, setLoading] = useState(false);
  /** What the agent waits for, oldest first: it can ask again before the last one is answered. */
  const [permissions, setPermissions] = useState<AgentPermission[]>([]);
  const permission = permissions[0] ?? null;
  const [sessionId, setSessionId] = useState('');
  const [sessions, setSessions] = useState<AgentSessionSummary[] | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [queue, setQueueState] = useState<QueuedMessage[]>(() => readSavedQueue(workspaceFolder));
  /**
   * Set after Stop or a failure, in another chat, and when the project is opened again: what is waiting may no
   * longer make sense, so the person decides.
   */
  const [held, setHeld] = useState(queue.length > 0);
  const [questions, setQuestions] = useState<AgentQuestion[]>([]);
  const question = questions[0] ?? null;
  const [usage, setUsage] = useState<AgentUsage | null>(null);

  const status = statuses?.find((s) => s.kind === provider) ?? null;
  const ready = status?.state === 'ready';
  const custom = settings.agentCustomModels[provider];
  const { models, hasCatalog } = useAgentModels(workspaceFolder, settings, ready);
  const selected = chatModel ?? settings.agentDefaultModels[provider] ?? '';
  const model = hasCatalog && !models?.some((m) => m.id === selected) ? '' : selected;
  const modelInfo = models?.find((m) => m.id === model);
  const options = settings.agentOptions[provider];
  const contextRef = useRef<() => AgentMainContext>(getAgentMainContext);
  contextRef.current = () => ({
    ...getAgentMainContext(settings),
    modelId: model,
    // Before the models are known there is nothing to check them against; they were valid when chosen.
    options: models ? supportedOptions(options ?? {}, modelInfo) : (options ?? {}),
  });

  const queueRef = useRef(queue);
  const setQueue = useCallback((change: (list: QueuedMessage[]) => QueuedMessage[]) => {
    const next = change(queueRef.current);
    if (next === queueRef.current) return;
    queueRef.current = next;
    setQueueState(next);
    saveQueue(workspaceFolder, next);
  }, [workspaceFolder]);
  /** The cut as it was before each message, by chat and number of the turn it started. */
  const checkpoints = useRef(new Map<string, EditSpec>());
  const itemsRef = useRef<ChatItem[]>([]);
  itemsRef.current = items;

  const sessionRef = useRef('');
  /** Rises whenever another chat is shown, so an answer that arrives late is not put into it. */
  const viewRef = useRef(0);
  /** The turn in progress: which chat it belongs to, and the settings it was started with. */
  const runRef = useRef<{ view: number; ctx: AgentMainContext; mode: AgentMode; cut: EditSpec; index: number } | null>(null);
  const settingsChangedRef = useRef(false);

  const showChat = useCallback((id: string, next: ChatItem[], sameChat = false) => {
    viewRef.current += 1;
    sessionRef.current = id;
    setSessionId(id);
    if (!sameChat) {
      setChatModel(null);
      if (queueRef.current.length) setHeld(true);
    }
    setItems(next);
    setPermissions([]);
    setQuestions([]);
    setUsage((u) => (u?.limits?.length ? { limits: u.limits } : null));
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
    const next = readGlobalSettings();
    if (next.agentDefaultModels[provider] !== settings.agentDefaultModels[provider]) setChatModel(null);
    setSettings(next);
    void check(false);
  }, [check, provider, settings.agentDefaultModels]);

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
      checkpoints.current.clear();
    },
    [workspaceFolder]
  );

  // Comments in waiting messages stay on their shot while the agent changes the cut around them.
  useEffect(() => {
    let before = timeline.get();
    return timeline.subscribe(() => {
      const after = timeline.get();
      if (after === before) return;
      const was = before;
      before = after;
      if (!timeline.loaded()) return;
      setQueue((list) =>
        list.some((m) => m.comments.length)
          ? list.map((m) => ({ ...m, comments: m.comments.map((c) => followRange(c, was, after)) }))
          : list
      );
    });
  }, [timeline, setQueue]);

  // Limits belong to one account.
  useEffect(() => setUsage(null), [provider]);

  // The latest chat of this project with this agent. Opened once: an agent that signs out for a while
  // must not take the open conversation with it.
  const openedRef = useRef('');
  useEffect(() => {
    showChat('', []);
    setSessions(null);
    openedRef.current = '';
  }, [workspaceFolder, provider, showChat]);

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
        checkpoints.current.set(`${event.sessionId}:${runRef.current.index}`, runRef.current.cut);
      } else if (event.type === 'question') {
        setQuestions((all) => [...all, event.question]);
      } else if (event.type === 'question-closed') {
        setQuestions((all) => all.filter((q) => q.id !== event.id));
      } else if (event.type === 'usage') {
        setUsage((u) => mergeUsage(u, event.usage));
      } else if (event.type === 'permission') {
        setPermissions((all) => [...all, event.permission]);
      } else if (event.type === 'permission-closed') {
        setPermissions((all) => all.filter((p) => p.id !== event.id));
      } else {
        if (event.type === 'done' || event.type === 'error') {
          setPermissions([]);
          setQuestions([]);
          setSessions(null);
        }
        setItems((prev) => applyAgentEvent(prev, event));
      }
    });
  }, []);

  const run = useCallback(
    async (message: NewMessage) => {
      const api = window.electronAPI?.agent;
      if (!api?.send || runRef.current || isEmpty(message)) return;
      const prompt = writeMessage(message.text, message.comments);
      viewRef.current += 1;
      const turn = {
        view: viewRef.current,
        ctx: contextRef.current(),
        mode: message.mode,
        cut: timeline.get(),
        index: itemsRef.current.filter(startedTurn).length,
      };
      runRef.current = turn;
      setRunning(true);
      setItems((prev) => [...prev, { kind: 'user', text: prompt, ...(message.images.length ? { images: message.images } : {}) }]);
      let outcome: TurnOutcome = 'failed';
      try {
        outcome = await api.send({
          prompt,
          images: message.images,
          sessionId: sessionRef.current,
          workspaceFolder,
          agentMode: message.mode,
          agentContext: turn.ctx,
        });
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err);
        if (viewRef.current === turn.view) setItems((prev) => applyAgentEvent(prev, { type: 'error', message: text }));
      } finally {
        runRef.current = null;
        setRunning(false);
        setStopping(false);
        if (settingsChangedRef.current) reloadSettings();
        if (outcome !== 'done') setHeld(true);
      }
    },
    [workspaceFolder, timeline, reloadSettings]
  );

  // One waiting message at a time, once the turn before it has ended well.
  const canGoOn = ready && !running && !held;
  useEffect(() => {
    const next = queue[0];
    if (!canGoOn || !next) return;
    setQueue((list) => list.slice(1));
    void run(next);
  }, [canGoOn, queue, run, setQueue]);

  /** Sends what was written, or lets it wait while the agent is busy. */
  const send = useCallback(
    (text: string, mode: AgentMode = agentMode) => {
      const message: NewMessage = { text, comments: review.comments.map(({ id: _, ...c }) => c), images, mode };
      if (isEmpty(message)) return;
      review.clear();
      setImages([]);
      if (runRef.current) {
        // A hold is about the messages that were waiting then. With none left, a new one just waits its turn.
        if (!queueRef.current.length) setHeld(false);
        setQueue((list) => [...list, { ...message, id: crypto.randomUUID() }]);
      } else void run(message);
    },
    [agentMode, images, review, run, setQueue]
  );

  /** Gives a waiting message to the agent now, in the middle of its work. */
  const [handing, setHanding] = useState<string | null>(null);
  const sendNow = useCallback(
    async (id: string) => {
      const message = queueRef.current.find((m) => m.id === id);
      if (!message) return;
      if (!runRef.current) {
        setQueue((list) => list.filter((m) => m.id !== id));
        void run(message);
        return;
      }
      setHanding(id);
      try {
        const taken = await window.electronAPI.agent.steer({
          prompt: writeMessage(message.text, message.comments),
          images: message.images,
          agentContext: runRef.current.ctx,
        });
        // When it came too late it goes first in line, unless the queue has already sent it.
        setQueue((list) => {
          const rest = list.filter((m) => m.id !== id);
          return taken || rest.length === list.length ? rest : [message, ...rest];
        });
      } catch (err) {
        console.error('[Agent] Could not hand over the message:', err);
      } finally {
        setHanding(null);
      }
    },
    [run, setQueue]
  );
  const removeQueued = useCallback((id: string) => setQueue((list) => list.filter((m) => m.id !== id)), [setQueue]);

  /** Puts a message back into the box, in front of anything already typed there. */
  const takeBack = useCallback(
    (message: Pick<QueuedMessage, 'text' | 'comments' | 'images'>) => {
      setDraft((d) => [message.text, d.trim()].filter(Boolean).join('\n\n'));
      setImages((list) => [...message.images, ...list]);
      if (message.comments.length) review.putBack(message.comments);
    },
    [review]
  );
  const editQueued = useCallback(
    (id: string) => {
      const message = queueRef.current.find((m) => m.id === id);
      if (!message) return;
      removeQueued(id);
      takeBack(message);
    },
    [removeQueued, takeBack]
  );
  const resumeQueue = useCallback(() => setHeld(false), []);

  /** The cut before the nth message, if this window still remembers it. */
  const canRewind = useCallback((index: number) => {
    const turn = turnOf(itemsRef.current, index);
    return turn !== null && checkpoints.current.has(`${sessionRef.current}:${turn}`);
  }, []);
  /** Takes the video and the chat back to just before a message, and puts that message in the box again. */
  const rewind = useCallback(
    async (index: number) => {
      const turn = turnOf(itemsRef.current, index);
      const cut = checkpoints.current.get(`${sessionRef.current}:${turn}`);
      const message = itemsRef.current.filter((i) => i.kind === 'user')[index];
      if (runRef.current || turn === null || !cut || message?.kind !== 'user' || message.before === undefined) return;
      const view = viewRef.current;
      try {
        const history = await window.electronAPI.agent.rewind({
          sessionId: sessionRef.current,
          turnIndex: turn,
          before: message.before,
          workspaceFolder,
          agentContext: contextRef.current(),
        });
        if (viewRef.current !== view) return;
        timeline.restore(cut);
        showChat(history.sessionId, history.items, true);
        setSessions(null);
        const { text, comments } = readMessage(message.text);
        takeBack({ text, comments, images: (message.images ?? []).filter((i) => !i.startsWith('data:')) });
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err);
        if (viewRef.current === view) setItems((prev) => applyAgentEvent(prev, { type: 'error', message: text }));
      }
    },
    [workspaceFolder, timeline, showChat, takeBack]
  );

  const [imageProblem, setImageProblem] = useState<string | null>(null);
  const addImages = useCallback(
    async (files: File[]) => {
      setImageProblem(null);
      for (const file of files) {
        try {
          const data = new Uint8Array(await file.arrayBuffer());
          const saved = await window.electronAPI.agent.saveImage(data, file.type, workspaceFolder);
          setImages((list) => [...list, saved]);
        } catch (err) {
          const text = err instanceof Error ? err.message : String(err);
          setImageProblem(text.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''));
        }
      }
    },
    [workspaceFolder]
  );
  const removeImage = useCallback((path: string) => setImages((list) => list.filter((i) => i !== path)), []);

  // A project made from the start page begins with the request typed there. If no agent can take it
  // yet, it waits in the message box.
  const firstSentRef = useRef(false);
  useEffect(() => {
    if (!firstMessage || firstSentRef.current || !statuses) return;
    const switching = !ready && !settings.agentChosen && statuses.some((s) => s.state === 'ready');
    if (switching) return;
    firstSentRef.current = true;
    if (ready) send(firstMessage);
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
      setPermissions((all) => all.filter((p) => p !== permission));
      void window.electronAPI?.agent?.permissionResponse?.({
        sessionId: permission.sessionId,
        permissionId: permission.id,
        response,
        agentContext: runRef.current.ctx,
      });
    },
    [permission]
  );

  const answerQuestion = useCallback(
    (answers: AgentAnswers) => {
      if (!question || !runRef.current) return;
      setQuestions((all) => all.filter((q) => q !== question));
      void window.electronAPI?.agent?.answerQuestion?.({
        sessionId: question.sessionId,
        questionId: question.id,
        answers,
        agentContext: runRef.current.ctx,
      });
    },
    [question]
  );

  const newChat = useCallback(() => {
    if (!runRef.current) showChat('', []);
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
        if (history && viewRef.current === view) showChat(history.sessionId, history.items);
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

  const chooseModel = useCallback((id: string) => {
    setChatModel(id);
    saveSettings({ agentChosen: true });
  }, [saveSettings]);

  const setOptions = useCallback(
    (patch: AgentOptions) => {
      const all = readGlobalSettings().agentOptions;
      saveSettings({ agentOptions: { ...all, [provider]: { ...all[provider], ...patch } } });
    },
    [provider, saveSettings]
  );

  const addModel = useCallback(
    (id: string) => {
      const all = readGlobalSettings().agentCustomModels;
      saveSettings({ agentCustomModels: { ...all, [provider]: [...new Set([...(all[provider] ?? []), id])] } });
      chooseModel(id);
    },
    [provider, saveSettings, chooseModel]
  );
  const forgetModel = useCallback(
    (id: string) => {
      const all = readGlobalSettings().agentCustomModels;
      saveSettings({ agentCustomModels: { ...all, [provider]: (all[provider] ?? []).filter((m) => m !== id) } });
    },
    [provider, saveSettings]
  );

  const checkAgain = useCallback(() => void check(true), [check]);
  const modelLabel = model ? (models?.find((m) => m.id === model)?.label ?? model.split('/').pop() ?? model) : '';

  const hidden = settings.agentsHidden;
  const usedOptions = useMemo(() => supportedOptions(options ?? {}, modelInfo), [options, modelInfo]);

  const state = {
    items, draft, setDraft, running, stopping, loading, permission, question, usage, provider, status, statuses,
    checking, checkAgain, hidden, models, custom, model, modelInfo, modelLabel, options: usedOptions, setOptions,
    sessionId, sessions, send, stop, answerPermission, answerQuestion, newChat, refreshSessions, openSession,
    chooseProvider, currentMode: runRef.current?.mode ?? agentMode, chooseModel, addModel, forgetModel, review, queue, held, handing, sendNow, removeQueued,
    editQueued, resumeQueue, canRewind, rewind, images, addImages, removeImage, imageProblem,
  };
  // The same object as long as nothing in it changed, so streaming text redraws the chat and nothing else.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => state, Object.values(state));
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
  timeline,
  firstMessage = null,
  children,
}: {
  workspaceFolder: string | null;
  agentMode: AgentMode;
  /** Keep it stable: the whole conversation is redrawn when it changes. */
  review: ChatReview;
  timeline: ChatTimeline;
  /** Sent by itself once an agent is ready. */
  firstMessage?: string | null;
  children: React.ReactNode;
}) {
  const chat = useAgentChatState(workspaceFolder, agentMode, review, timeline, firstMessage);
  return <AgentChatContext.Provider value={chat}>{children}</AgentChatContext.Provider>;
}

export function useAgentChat(): AgentChatState {
  const chat = useContext(AgentChatContext);
  if (!chat) throw new Error('useAgentChat needs an AgentChatProvider above it');
  return chat;
}
