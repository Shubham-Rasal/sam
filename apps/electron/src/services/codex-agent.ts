/** OpenAI Codex, through `codex app-server`. It runs the person's installed `codex` with their own sign-in. */
import os from 'node:os';

import {
  applyAgentEvent,
  limitNotice,
  type AgentAnswers,
  type AgentEmit,
  type AgentLimit,
  type AgentModel,
  type AgentQuestion,
  type ChatItem,
  type ToolStatus,
} from '../shared/agent-chat';
import { codexEnvironment, resolveCommand } from './agent-env';
import { EDITOR_MCP_NAME, editorMcpUrl } from './agent-instructions';
import type { AgentMainContext, AgentMode, AgentProvider, PermissionResponse, RunAgentParams } from './agent-provider';
import {
  getResumePoint,
  latestChat,
  listChats,
  loadChat,
  newSessionId,
  rewindChat,
  saveTurn,
  writeResumePoint,
  type ResumePoint,
} from './agent-session-store';
import { imageKeeper, type KeepImage } from './chat-images';
import { connectCodex, record, string, type CodexConnection, type Json } from './codex-rpc';

let active: {
  /** Not there yet while Codex is starting. */
  connection?: CodexConnection;
  threadId: string;
  turnId: string;
  cancelled: boolean;
  emit: AgentEmit;
  /** Ends the wait for an answer after Codex itself has stopped working. */
  stopWaiting: () => void;
} | null = null;

/** What Codex is waiting for: a yes or no, or answers to questions. */
const permissions = new Map<string, (response: PermissionResponse) => void>();
const asked = new Map<string, (answers: AgentAnswers) => void>();
let nextRequest = 0;

/** Limits already warned about, so the same one is not mentioned with every message. */
const warnedAbout = new Set<string>();

function toolStatus(item: Json, finished: boolean): ToolStatus {
  const status = string(item.status);
  if (/fail|error|declin/i.test(status)) return 'error';
  return finished || /complet/i.test(status) ? 'completed' : 'running';
}

function resultText(result: unknown): string {
  if (typeof result === 'string') return result;
  const content = record(result).content;
  return Array.isArray(content) ? content.map((c) => string(record(c).text)).filter(Boolean).join('\n') : '';
}

function resultImages(result: unknown, keep: KeepImage | undefined): string[] {
  const content = record(result).content;
  if (!keep || !Array.isArray(content)) return [];
  return content.map(record).flatMap((c) => (c.type === 'image' && keep(string(c.data), string(c.mimeType))) || []);
}

/** `/bin/zsh -lc 'ls -la'` → `ls -la` */
const plainCommand = (command: string) => /^\S*sh -l?c (['"])([\s\S]*)\1$/.exec(command)?.[2] ?? command;

/** Codex passes on the server's reply as raw JSON; the sentence a person needs is inside it. */
function readableError(message: string): string {
  try {
    const body = record(JSON.parse(message.slice(message.indexOf('{'))));
    return string(record(body.error).message) || string(body.detail) || string(body.message) || message;
  } catch {
    return message;
  }
}

export function readCodexLimits(snapshot: Json): AgentLimit[] {
  return [record(snapshot.primary), record(snapshot.secondary)].flatMap((w): AgentLimit[] => {
    if (typeof w.usedPercent !== 'number') return [];
    const hours = Number(w.windowDurationMins) / 60;
    const label = hours === 168 ? 'weekly limit' : hours >= 24 ? `${Math.round(hours / 24)}-day limit` : hours ? `${Math.round(hours)}-hour limit` : 'limit';
    return [{ label, usedPercent: w.usedPercent, ...(typeof w.resetsAt === 'number' ? { resetsAt: w.resetsAt * 1000 } : {}) }];
  });
}

export interface CodexTurnEnd {
  cancelled: boolean;
  failure?: string;
}

type Questions = AgentQuestion['questions'];

/**
 * Turns Codex's notifications into chat events. Returns how the turn ended, once it has.
 * `onQuestions` gets questions Codex sends as a message, without waiting for the reply.
 * `keepImage` stores the pictures tools give back.
 */
export function createCodexReader(
  threadId: string,
  emit: AgentEmit,
  onQuestions?: (questions: Questions, text: string) => void,
  keepImage?: KeepImage
) {
  /** Text that already arrived piece by piece must not be shown again when it is complete. */
  const streamed = new Set<string>();
  const helpers = new Set<string>();
  let failure = '';

  const readItem = (item: Json, finished: boolean) => {
    const id = string(item.id);
    switch (string(item.type)) {
      case 'agentMessage':
        if (finished && onQuestions && Array.isArray(item.questions) && item.questions.length && !streamed.has(id)) {
          onQuestions(
            item.questions.map(record).map((q, i) => ({
              id: `${id}-${i}`,
              header: '',
              question: string(q.title),
              multiple: false,
              options: (Array.isArray(q.options) ? q.options : []).map((o) => ({ label: string(o) })),
            })),
            string(item.text)
          );
          return;
        }
        if (finished) emit({ type: 'text', delta: streamed.has(id) ? '\n\n' : `${string(item.text)}\n\n` });
        return;
      case 'reasoning':
        if (finished && !streamed.has(id) && Array.isArray(item.summary) && item.summary.length) {
          emit({ type: 'reasoning', delta: `${item.summary.map(string).join('\n\n')}\n\n` });
        }
        return;
      case 'commandExecution': {
        const status = toolStatus(item, finished);
        const output = string(item.aggregatedOutput);
        emit({
          type: 'tool',
          id,
          name: 'shell',
          status,
          input: { command: plainCommand(string(item.command)) },
          ...(finished ? (status === 'error' ? { error: output || 'Failed' } : { output }) : {}),
        });
        return;
      }
      case 'mcpToolCall': {
        const status = toolStatus(item, finished);
        const images = finished ? resultImages(item.result, keepImage) : [];
        emit({
          type: 'tool',
          id,
          name: string(item.tool) || 'tool',
          status,
          input: record(item.arguments),
          ...(status === 'error'
            ? { error: string(record(item.error).message) || resultText(item.result) || 'Failed' }
            : finished
              ? { output: resultText(item.result), ...(images.length ? { images } : {}) }
              : {}),
        });
        return;
      }
      case 'fileChange': {
        const files = Array.isArray(item.changes) ? item.changes.map((c) => string(record(c).path)).filter(Boolean) : [];
        emit({ type: 'tool', id, name: 'edit_files', status: toolStatus(item, finished), input: { files } });
        return;
      }
      case 'imageView':
        emit({ type: 'tool', id, name: 'view_image', status: toolStatus(item, finished), input: { path: string(item.path) } });
        return;
      case 'imageGeneration': {
        const status = item.failure ? 'error' : toolStatus(item, finished);
        const image = finished ? string(item.savedPath) || (string(item.result) && keepImage?.(string(item.result), 'image/png')) : '';
        emit({
          type: 'tool',
          id,
          name: 'generate_image',
          status,
          input: item.revisedPrompt ? { prompt: string(item.revisedPrompt) } : {},
          ...(status === 'error' ? { error: item.failure ? 'The picture limit of your plan is used up.' : 'Failed' } : {}),
          ...(image ? { images: [image] } : {}),
        });
        return;
      }
      case 'webSearch':
        emit({ type: 'tool', id, name: 'web_search', status: toolStatus(item, finished), input: { query: string(item.query) } });
        return;
      case 'subAgentActivity': {
        const helper = `helper-${string(item.agentThreadId)}`;
        const over = item.kind === 'completed' || item.kind === 'interrupted';
        if (over) helpers.delete(helper);
        else helpers.add(helper);
        emit({ type: 'tool', id: helper, name: 'agent', status: over ? 'completed' : 'running' });
        return;
      }
      case 'contextCompaction':
        if (finished) emit({ type: 'notice', text: 'The start of this chat was summed up to make room.' });
        return;
      default:
        return;
    }
  };

  return (method: string, params: Json): CodexTurnEnd | undefined => {
    if (method === 'account/rateLimits/updated') {
      const limits = readCodexLimits(record(params.rateLimits));
      if (limits.length) emit({ type: 'usage', usage: { limits } });
      for (const limit of limits) {
        const key = `${limit.label}:${limit.resetsAt ?? ''}:${limit.usedPercent >= 100}`;
        if (limit.usedPercent < 90 || warnedAbout.has(key)) continue;
        warnedAbout.add(key);
        emit({ type: 'notice', text: limitNotice(limit) });
      }
      return undefined;
    }
    // Helper agents have threads of their own and report on the same line.
    if (string(params.threadId) !== threadId) return undefined;

    switch (method) {
      case 'item/agentMessage/delta':
        streamed.add(string(params.itemId));
        emit({ type: 'text', delta: string(params.delta) });
        return undefined;
      case 'item/reasoning/summaryTextDelta':
        streamed.add(string(params.itemId));
        emit({ type: 'reasoning', delta: string(params.delta) });
        return undefined;
      case 'item/reasoning/summaryPartAdded':
        emit({ type: 'reasoning', delta: '\n\n' });
        return undefined;
      case 'item/started':
        readItem(record(params.item), false);
        return undefined;
      case 'item/completed':
        readItem(record(params.item), true);
        return undefined;
      case 'turn/plan/updated':
        if (Array.isArray(params.plan)) {
          emit({
            type: 'todo',
            todos: params.plan.map((t) => ({
              content: string(record(t).step),
              status: string(record(t).status).replace('inProgress', 'in_progress'),
            })),
          });
        }
        return undefined;
      case 'thread/tokenUsage/updated': {
        const usage = record(params.tokenUsage);
        const used = Number(record(usage.last).totalTokens);
        const max = Number(usage.modelContextWindow);
        if (used) emit({ type: 'usage', usage: { used, ...(max ? { max } : {}) } });
        return undefined;
      }
      case 'model/rerouted':
        emit({ type: 'notice', text: `Codex is using ${string(params.toModel)} instead of ${string(params.fromModel)}.` });
        return undefined;
      case 'error': {
        const message = readableError(string(record(params.error).message));
        if (params.willRetry) emit({ type: 'notice', text: 'Codex is not answering. Trying again.' });
        else if (message) failure = message;
        return undefined;
      }
      case 'turn/completed': {
        const turn = record(params.turn);
        for (const id of helpers) emit({ type: 'tool', id, name: 'agent', status: 'completed' });
        helpers.clear();
        if (turn.status === 'interrupted') return { cancelled: true };
        if (turn.status !== 'failed') return { cancelled: false };
        const message = readableError(string(record(turn.error).message));
        return { cancelled: false, failure: message || failure || 'Codex stopped because of an error.' };
      }
      default:
        return undefined;
    }
  };
}

/** TOML basic strings use the same escapes as JSON strings. */
const toml = (value: string) => JSON.stringify(value);

export function buildCodexArgs(mode: AgentMode): string[] {
  const server = `mcp_servers.${EDITOR_MCP_NAME}`;
  return [
    '-c', `${server}.url=${toml(editorMcpUrl(mode))}`,
    // The timeline is undoable, so SAM's tools never ask. Commands do, when they reach outside the project.
    '-c', `${server}.default_tools_approval_mode="approve"`,
    // Lets Codex ask with a form while it edits, not only when it plans.
    '-c', 'features.default_mode_request_user_input=true',
    '-c', 'suppress_unstable_features_warning=true',
  ];
}

function readQuestions(raw: unknown): Questions {
  return (Array.isArray(raw) ? raw.map(record) : []).map((q) => ({
    id: string(q.id),
    header: string(q.header),
    question: string(q.question),
    multiple: false,
    options: (Array.isArray(q.options) ? q.options.map(record) : []).map((o) => ({
      label: string(o.label),
      ...(string(o.description) ? { description: string(o.description) } : {}),
    })),
  }));
}

const answerList = (questions: Questions, answers: string[][]) =>
  questions.map((q, i) => ({ question: q.question, answer: (answers[i] ?? []).join(', ') }));

function askQuestions(questions: Questions, sessionId: string, emit: AgentEmit): Promise<AgentAnswers> {
  const id = `codex-${++nextRequest}`;
  return new Promise((resolve) => {
    asked.set(id, (answers) => {
      emit({ type: 'question-closed', id });
      if (answers) emit({ type: 'answers', answers: answerList(questions, answers) });
      resolve(answers);
    });
    emit({ type: 'question', question: { id, sessionId, questions } });
  });
}

/** Codex wants something from the person. Resolves with the answer in Codex's own form. */
function askPerson(method: string, params: Json, sessionId: string, emit: AgentEmit): Promise<Json> {
  const id = `codex-${++nextRequest}`;
  const permission = (title: string, detail: string, answer: (r: PermissionResponse) => Json) =>
    new Promise<Json>((resolve) => {
      permissions.set(id, (response) => resolve(answer(response)));
      emit({ type: 'permission', permission: { id, sessionId, title, detail: detail.slice(0, 2000) || undefined } });
    });
  const decision = (r: PermissionResponse) => ({
    decision: r === 'once' ? 'accept' : r === 'always' ? 'acceptForSession' : 'decline',
  });
  const reason = string(params.reason);

  switch (method) {
    case 'item/commandExecution/requestApproval':
      return permission('Run a command?', [reason, plainCommand(string(params.command))].filter(Boolean).join('\n\n'), decision);
    case 'item/fileChange/requestApproval':
      return permission('Change files?', [reason, string(params.grantRoot)].filter(Boolean).join('\n'), decision);
    case 'mcpServer/elicitation/request':
      // Mostly another connected tool asking whether it may run. SAM has no form for anything longer.
      if (Object.keys(record(record(params.requestedSchema).properties)).length || params.mode === 'url') {
        return Promise.resolve({ action: 'decline', content: null, _meta: null });
      }
      return permission(`Allow ${string(params.serverName) || 'this tool'}?`, string(params.message), (r) =>
        r === 'reject' ? { action: 'decline', content: null, _meta: null } : { action: 'accept', content: {}, _meta: null }
      );
    case 'item/permissions/requestApproval':
      return Promise.resolve({ permissions: {}, scope: 'turn' });
    case 'item/tool/requestUserInput': {
      const questions = readQuestions(params.questions);
      return askQuestions(questions, sessionId, emit).then((answers) => ({
        answers: answers ? Object.fromEntries(questions.map((q, i) => [q.id, { answers: answers[i] ?? [] }])) : {},
      }));
    }
    default:
      return Promise.reject(new Error('SAM does not support this.'));
  }
}

const userInput = (text: string, images: string[], note = ''): Json[] => [
  ...images.map((path) => ({ type: 'localImage', path })),
  ...[text, note].filter(Boolean).map((t) => ({ type: 'text', text: t, text_elements: [] })),
];

function commandPath(ctx: AgentMainContext): string {
  const file = resolveCommand(ctx.codexBinaryPath);
  if (!file) throw new Error('Codex is not installed.');
  return file;
}

async function runCodexAgent(params: RunAgentParams): Promise<{ cancelled: boolean }> {
  const { prompt, images, workspaceFolder, agentMode, ctx } = params;
  if (active) throw new Error('Codex is still working on the last message.');
  const file = commandPath(ctx);
  const sessionId = params.sessionId || newSessionId();
  params.emit({ type: 'session', sessionId });

  let items: ChatItem[] = [{ kind: 'user', text: prompt, ...(images.length ? { images } : {}) }];
  const emit: AgentEmit = (event) => {
    items = applyAgentEvent(items, event);
    params.emit(event);
  };

  const cwd = workspaceFolder || os.homedir();
  let readNotification: ReturnType<typeof createCodexReader> | undefined;
  let finish: (end: CodexTurnEnd) => void = () => undefined;
  const nextEnd = () => new Promise<CodexTurnEnd>((resolve) => (finish = resolve));
  /** Questions still open, and answers Codex had stopped too early to hear. */
  const open = new Set<Promise<void>>();
  let unheard: string[] = [];
  let connection: CodexConnection | undefined;
  let point: ResumePoint | undefined;

  let stopWaiting = (): void => undefined;
  const stopped = new Promise<void>((resolve) => (stopWaiting = resolve));
  // Set before connecting, so that Stop works from the start.
  const run: NonNullable<typeof active> = { threadId: '', turnId: '', cancelled: false, emit, stopWaiting };
  active = run;

  try {
    const connecting = connectCodex(file, buildCodexArgs(agentMode), { cwd, env: codexEnvironment(ctx.codexHomePath) }, {
      onNotification: (method, p) => {
        const end = readNotification?.(method, p);
        if (end) finish(end);
      },
      onRequest: (method, p) => askPerson(method, p, sessionId, emit),
    });
    await Promise.race([connecting, stopped]);
    if (run.cancelled) {
      void connecting.then((c) => c.close(), () => undefined);
      items = applyAgentEvent(items, { type: 'done', cancelled: true });
      return { cancelled: true };
    }
    connection = run.connection = await connecting;
    let turnEnd = nextEnd();
    void connection.ended.then((reason) => {
      finish({ cancelled: run.cancelled, failure: run.cancelled ? undefined : reason });
      stopWaiting();
    });

    const setup: Json = {
      cwd,
      ...(ctx.modelId ? { model: ctx.modelId } : {}),
      approvalPolicy: agentMode === 'explore' ? 'never' : 'on-request',
      sandbox: agentMode === 'explore' ? 'read-only' : 'workspace-write',
      developerInstructions: params.instructions,
    };
    const resume = params.sessionId ? await getResumePoint(workspaceFolder, sessionId) : undefined;
    const openThread = async (): Promise<Json> => {
      if (!resume) return connection!.request('thread/start', setup);
      try {
        // Going back makes a copy that ends at the chosen turn; Codex keeps the original as it was.
        return resume.rewound
          ? await connection!.request('thread/fork', { ...setup, threadId: resume.id, lastTurnId: resume.at, excludeTurns: true })
          : await connection!.request('thread/resume', { ...setup, threadId: resume.id, excludeTurns: true });
      } catch (err) {
        // Codex clears old chats after a while: carry on in a new one rather than failing for good.
        if (!/no rollout found|not found/i.test(err instanceof Error ? err.message : '')) throw err;
        return connection!.request('thread/start', setup);
      }
    };
    if (!resume) emit({ type: 'turn', before: '' });
    else if (resume.at) emit({ type: 'turn', before: writeResumePoint({ id: resume.id, at: resume.at }) });

    run.threadId = string(record((await openThread()).thread).id);
    point = { id: run.threadId, at: resume?.at };
    readNotification = createCodexReader(run.threadId, emit, (questions, text) => {
      const answered = askQuestions(questions, sessionId, emit).then(async (answers) => {
        if (!answers) return emit({ type: 'text', delta: `${text}\n\n` });
        const reply = answerList(questions, answers).map((a) => `${a.question}\n${a.answer}`).join('\n\n');
        if (!(await sendIntoTurn(run, reply, []))) unheard.push(reply);
      });
      open.add(answered);
      void answered.finally(() => open.delete(answered));
    }, imageKeeper(workspaceFolder));
    const startTurn = async (input: Json[]) => {
      const { effort, fast } = ctx.options;
      const started = await run.connection!.request('turn/start', {
        threadId: run.threadId,
        input,
        summary: 'auto',
        ...(effort ? { effort } : {}),
        // For this message only, so switching it off again needs nothing special.
        ...(fast ? { serviceTierForTurn: 'priority' } : {}),
      });
      run.turnId = string(record(started.turn).id);
      point = { id: run.threadId, at: run.turnId };
      if (run.cancelled) void interrupt(run);
    };
    let end: CodexTurnEnd = { cancelled: true };
    if (!run.cancelled) {
      await startTurn(userInput(prompt, images, params.note));
      end = await turnEnd;
    }
    // Codex may stop while its question is still open. The answer then starts it again.
    while (!end.cancelled && !end.failure && !run.cancelled && (open.size || unheard.length)) {
      run.turnId = '';
      await Promise.race([Promise.all(open), stopped]);
      const reply = unheard.join('\n\n');
      unheard = [];
      if (run.cancelled || !reply) break;
      turnEnd = nextEnd();
      await startTurn(userInput(reply, []));
      end = await turnEnd;
    }
    if (end.failure && !run.cancelled) throw new Error(end.failure);
    const cancelled = end.cancelled || run.cancelled;
    if (cancelled) items = applyAgentEvent(items, { type: 'done', cancelled: true });
    return { cancelled };
  } catch (err) {
    if (active?.cancelled) {
      items = applyAgentEvent(items, { type: 'done', cancelled: true });
      return { cancelled: true };
    }
    const message = readableError(err instanceof Error ? err.message : String(err));
    items = applyAgentEvent(items, { type: 'error', message });
    throw new Error(message);
  } finally {
    active = null;
    permissions.clear();
    asked.clear();
    connection?.close();
    await saveTurn(workspaceFolder, 'codex', sessionId, items, point).catch(() => undefined);
  }
}

const interrupt = (run: NonNullable<typeof active>) =>
  run.connection?.request('turn/interrupt', { threadId: run.threadId, turnId: run.turnId }).catch(() => undefined);

async function cancelCodexAgent(): Promise<void> {
  if (!active) return;
  const run = active;
  run.cancelled = true;
  run.stopWaiting();
  if (run.turnId) void interrupt(run);
  // It normally answers that the turn was interrupted; end it if it does not.
  setTimeout(() => active === run && run.connection?.close(), 2000).unref();
}

async function sendIntoTurn(run: NonNullable<typeof active>, prompt: string, images: string[]): Promise<boolean> {
  if (!run.connection || !run.turnId || run.cancelled) return false;
  try {
    await run.connection.request('turn/steer', {
      threadId: run.threadId,
      expectedTurnId: run.turnId,
      input: userInput(prompt, images),
    });
    return true;
  } catch {
    return false; // the turn had just ended
  }
}

async function steer(prompt: string, images: string[]): Promise<boolean> {
  const run = active;
  if (!run || !(await sendIntoTurn(run, prompt, images))) return false;
  run.emit({ type: 'user', text: prompt, images });
  return true;
}

async function getAvailableModels(ctx: AgentMainContext): Promise<AgentModel[]> {
  const connection = await connectCodex(commandPath(ctx), [], { cwd: os.tmpdir(), env: codexEnvironment(ctx.codexHomePath) });
  try {
    const { data } = await connection.request('model/list', {});
    const models = (Array.isArray(data) ? data.map(record) : []).map((m): AgentModel & { isDefault: boolean } => ({
      id: string(m.model),
      label: string(m.displayName).replace(/-/g, ' ').replace(/^GPT /, 'GPT-') || string(m.model),
      note: string(m.description),
      ...(/^(legacy|previous)/i.test(string(m.description)) ? { more: true } : {}),
      efforts: (Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts.map(record) : []).map((e) => ({
        id: string(e.reasoningEffort),
        note: string(e.description),
      })),
      defaultEffort: string(m.defaultReasoningEffort),
      ...(Array.isArray(m.serviceTiers) && m.serviceTiers.some((t) => record(t).id === 'priority') ? { fast: true } : {}),
      isDefault: m.isDefault === true,
    }));
    const usual = models.find((m) => m.isDefault);
    return [
      ...(usual ? [{ ...usual, id: '', label: 'Default', note: usual.label, more: false }] : []),
      ...models,
    ].map(({ isDefault: _, ...m }: AgentModel & { isDefault?: boolean }) => m);
  } finally {
    connection.close();
  }
}

export const codexProvider: AgentProvider = {
  kind: 'codex',
  runAgent: runCodexAgent,
  cancelAgent: cancelCodexAgent,
  steer,
  rewind: (id, folder, turnIndex, before) => rewindChat(folder, id, turnIndex, before),
  answerQuestion: async (_session, id, answers) => {
    asked.get(id)?.(answers);
    asked.delete(id);
  },
  respondToPermission: async (_session, id, response) => {
    permissions.get(id)?.(response);
    permissions.delete(id);
  },
  fetchSessionHistory: (folder) => latestChat(folder, 'codex'),
  listWorkspaceSessions: (folder) => listChats(folder, 'codex'),
  loadSession: (id, folder) => loadChat(folder, id),
  getAvailableModels,
};
