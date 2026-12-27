/** Claude Code, through the Agent SDK. It runs the person's installed `claude` with their own sign-in. */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  query,
  type Options,
  type PermissionResult,
  type PermissionUpdate,
  type SDKMessage,
  type SDKUserMessage,
} from '@anthropic-ai/claude-agent-sdk';

import {
  applyAgentEvent,
  isPicture,
  limitNotice,
  type AgentAnswers,
  type AgentEmit,
  type AgentModel,
  type AgentQuestion,
  type ChatItem,
} from '../shared/agent-chat';
import { agentEnvironment, cleanCliText, resolveCommand } from './agent-env';
import { EDITOR_MCP_NAME, editorMcpUrl } from './agent-instructions';
import type { AgentMainContext, AgentProvider, PermissionResponse, RunAgentParams } from './agent-provider';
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
import { claudeIsSignedIn } from './agent-status';
import { imageKeeper, type KeepImage } from './chat-images';

type Query = ReturnType<typeof query>;

/** Set as soon as a message is accepted; `active` follows once the CLI is started. */
let busy = false;
let active: {
  query: Query;
  cancelled: boolean;
  /** Adds a message to the turn. False once the turn is closing. */
  say: (message: SDKUserMessage) => boolean;
  emit: AgentEmit;
} | null = null;

const waiting = new Map<
  string,
  { resolve: (r: PermissionResult) => void; input: Record<string, unknown>; suggestions?: PermissionUpdate[] }
>();

/** Questions on screen, with what the agent asked so the answers can be given back in its own form. */
const asked = new Map<string, { resolve: (r: PermissionResult) => void; input: Record<string, unknown>; emit: AgentEmit }>();

/** The size of each model's memory, which Claude Code only tells at the end of a turn. */
const contextSizes = new Map<string, number>();

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** `mcp__sam_editor__split_at_time` → `split_at_time` */
export function shortToolName(name: string): string {
  return name.replace(new RegExp(`^(mcp__)?${EDITOR_MCP_NAME}(__|_|\\.)`), '');
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((c) => (isRecord(c) && typeof c.text === 'string' ? c.text : '')).filter(Boolean).join('\n');
}

function resultImages(content: unknown, keep: KeepImage | undefined): string[] {
  if (!keep || !Array.isArray(content)) return [];
  return content.flatMap((c) => {
    if (!isRecord(c) || c.type !== 'image' || !isRecord(c.source) || typeof c.source.data !== 'string') return [];
    return keep(c.source.data, String(c.source.media_type)) ?? [];
  });
}

const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

async function userMessage(text: string, images: string[], note = ''): Promise<SDKUserMessage> {
  const pictures = await Promise.all(
    images.map(async (file) => ({
      type: 'image',
      source: {
        type: 'base64',
        media_type: IMAGE_TYPES[path.extname(file).toLowerCase()] ?? 'image/png',
        data: (await fs.readFile(file)).toString('base64'),
      },
    }))
  );
  const content = [...pictures, ...[text, note].filter(Boolean).map((t) => ({ type: 'text', text: t }))];
  return { type: 'user', parent_tool_use_id: null, message: { role: 'user', content } as SDKUserMessage['message'] };
}

/** What goes into the agent: open until the turn is over, so more can be said while it works. */
function openInput(first: SDKUserMessage) {
  const queue = [first];
  let closed = false;
  let wake: () => void = () => undefined;
  return {
    say: (message: SDKUserMessage) => {
      if (closed) return false;
      queue.push(message);
      wake();
      return true;
    },
    close: () => {
      closed = true;
      wake();
    },
    messages: (async function* () {
      for (;;) {
        while (queue.length) yield queue.shift()!;
        if (closed) return;
        await new Promise<void>((resolve) => (wake = resolve));
      }
    })(),
  };
}

/** Reads the input of Claude's AskUserQuestion tool. */
export function readClaudeQuestions(input: Record<string, unknown>): AgentQuestion['questions'] {
  return (Array.isArray(input.questions) ? input.questions : []).filter(isRecord).map((q, i) => ({
    id: String(i),
    header: String(q.header ?? ''),
    question: String(q.question ?? ''),
    multiple: q.multiSelect === true,
    options: (Array.isArray(q.options) ? q.options : []).filter(isRecord).map((o) => ({
      label: String(o.label ?? ''),
      ...(typeof o.description === 'string' && o.description ? { description: o.description } : {}),
    })),
  }));
}

const LIMIT_NAMES: Record<string, string> = {
  five_hour: '5-hour limit',
  seven_day: 'weekly limit',
  seven_day_opus: 'weekly Opus limit',
  seven_day_sonnet: 'weekly Sonnet limit',
  overage: 'extra usage',
};

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * Turns the SDK's messages into chat events. Returns an error message when the turn failed.
 * `keepImage` stores the pictures tools give back.
 */
export function createClaudeReader(emit: AgentEmit, keepImage?: KeepImage): (msg: SDKMessage) => string | undefined {
  /** Reading a picture gives back the picture. The file is already there, so it needs no copy. */
  const pictureReads = new Set<string>();
  let streamed = false;
  let model = '';
  let used = 0;
  let warned = '';
  return (msg) => {
    if (msg.type === 'system') {
      if (msg.subtype === 'task_started' || msg.subtype === 'task_progress') {
        const note = (msg.subtype === 'task_progress' && msg.summary) || msg.description;
        if (msg.tool_use_id && note) emit({ type: 'tool', id: msg.tool_use_id, name: 'task', status: 'running', note });
      } else if (msg.subtype === 'compact_boundary') {
        emit({ type: 'notice', text: 'The start of this chat was summed up to make room.' });
      } else if (msg.subtype === 'api_retry' && msg.attempt > 1) {
        emit({ type: 'notice', text: `Claude is not answering. Trying again (${msg.attempt} of ${msg.max_retries}).` });
      }
      return undefined;
    }

    if (msg.type === 'rate_limit_event') {
      const { status, rateLimitType, utilization, resetsAt } = msg.rate_limit_info;
      if (!rateLimitType) return undefined;
      // Reported as a share of 1.
      const usedPercent = status === 'rejected' ? 100 : Math.round((utilization ?? 0) * 100);
      const limit = {
        label: LIMIT_NAMES[rateLimitType] ?? 'limit',
        usedPercent,
        ...(resetsAt ? { resetsAt: resetsAt * 1000 } : {}),
      };
      if (utilization !== undefined || status === 'rejected') emit({ type: 'usage', usage: { limits: [limit] } });
      if (status !== 'allowed' && warned !== status && usedPercent > 0) {
        warned = status;
        emit({ type: 'notice', text: limitNotice(limit) });
      }
      return undefined;
    }

    // Messages from helper agents carry the id of the tool that started them; only their results matter here.
    if ((msg as { parent_tool_use_id?: string | null }).parent_tool_use_id) return undefined;

    if (msg.type === 'stream_event') {
      const event = msg.event as unknown;
      if (!isRecord(event) || event.type !== 'content_block_delta' || !isRecord(event.delta)) return undefined;
      const { type, text, thinking } = event.delta;
      if (type === 'text_delta' && typeof text === 'string') {
        streamed = true;
        emit({ type: 'text', delta: text });
      } else if (type === 'thinking_delta' && typeof thinking === 'string') {
        emit({ type: 'reasoning', delta: thinking });
      }
      return undefined;
    }

    if (msg.type === 'assistant') {
      model = msg.message.model ?? model;
      const usage = msg.message.usage as unknown;
      if (isRecord(usage)) {
        used =
          count(usage.input_tokens) +
          count(usage.cache_read_input_tokens) +
          count(usage.cache_creation_input_tokens) +
          count(usage.output_tokens);
        if (used) emit({ type: 'usage', usage: { used, max: contextSizes.get(model) } });
      }
      for (const block of msg.message.content as unknown[]) {
        if (!isRecord(block)) continue;
        if (block.type === 'text' && !streamed && typeof block.text === 'string') {
          emit({ type: 'text', delta: block.text });
        }
        if (block.type === 'tool_use' && typeof block.id === 'string') {
          if (block.name === 'Read' && isRecord(block.input) && isPicture(block.input.file_path)) pictureReads.add(block.id);
          emit({
            type: 'tool',
            id: block.id,
            name: shortToolName(String(block.name)),
            status: 'running',
            input: isRecord(block.input) ? block.input : undefined,
          });
        }
      }
      streamed = false;
      return undefined;
    }

    if (msg.type === 'user' && Array.isArray(msg.message.content)) {
      for (const block of msg.message.content as unknown[]) {
        if (!isRecord(block) || block.type !== 'tool_result' || typeof block.tool_use_id !== 'string') continue;
        const text = resultText(block.content);
        const images = pictureReads.delete(block.tool_use_id) ? [] : resultImages(block.content, keepImage);
        emit(
          block.is_error
            ? { type: 'tool', id: block.tool_use_id, name: '', status: 'error', error: text || 'Failed' }
            : { type: 'tool', id: block.tool_use_id, name: '', status: 'completed', output: text, ...(images.length ? { images } : {}) }
        );
      }
      return undefined;
    }

    if (msg.type === 'result') {
      // Small helper models are listed too; the one that wrote the answer is what counts.
      const sizes = Object.entries((msg.modelUsage ?? {}) as Record<string, { contextWindow?: number }>);
      const size = (sizes.find(([name]) => name.startsWith(model)) ?? sizes[0])?.[1].contextWindow;
      if (model && size) {
        contextSizes.set(model, size);
        if (used) emit({ type: 'usage', usage: { used, max: size } });
      }
      if (msg.subtype !== 'success') {
        if (msg.subtype === 'error_max_turns') return 'Claude Code stopped after too many steps. Ask it to continue.';
        const errors = (msg as { errors?: string[] }).errors ?? [];
        return errors.join('\n') || 'Claude Code stopped because of an error.';
      }
      if (msg.is_error) return msg.result || 'Claude Code stopped because of an error.';
    }
    return undefined;
  };
}

function commandPath(ctx: AgentMainContext): string {
  const file = resolveCommand(ctx.claudeBinaryPath);
  if (!file) throw new Error('Claude Code is not installed.');
  return file;
}

async function runClaudeAgent(params: RunAgentParams): Promise<{ cancelled: boolean }> {
  const { prompt, images, workspaceFolder, agentMode, ctx } = params;
  if (busy) throw new Error('Claude Code is still working on the last message.');
  const file = commandPath(ctx);
  const sessionId = params.sessionId || newSessionId();
  params.emit({ type: 'session', sessionId });

  let items: ChatItem[] = [{ kind: 'user', text: prompt, ...(images.length ? { images } : {}) }];
  const emit: AgentEmit = (event) => {
    items = applyAgentEvent(items, event);
    params.emit(event);
  };

  const canUseTool: NonNullable<Options['canUseTool']> = (toolName, input, options) =>
    new Promise((resolve) => {
      const id = options.toolUseID;
      if (toolName === 'AskUserQuestion') {
        asked.set(id, { resolve, input, emit });
        options.signal.addEventListener('abort', () => {
          if (!asked.delete(id)) return;
          params.emit({ type: 'question-closed', id });
          resolve({ behavior: 'deny', message: 'Stopped.' });
        });
        emit({ type: 'question', question: { id, sessionId, questions: readClaudeQuestions(input) } });
        return;
      }
      waiting.set(id, { resolve, input, suggestions: options.suggestions });
      options.signal.addEventListener('abort', () => {
        waiting.delete(id);
        resolve({ behavior: 'deny', message: 'Stopped.' });
      });
      const detail = typeof input.command === 'string' ? input.command : JSON.stringify(input, null, 2);
      emit({
        type: 'permission',
        permission: { id, sessionId, title: options.title ?? `Use ${shortToolName(toolName)}?`, detail: detail.slice(0, 2000) },
      });
    });

  let stderr = '';
  let claudeSession: string | undefined;
  let lastStep: string | undefined;

  const run = async (resume: ResumePoint | undefined): Promise<void> => {
    const readMessage = createClaudeReader(emit, imageKeeper(workspaceFolder));
    const input = openInput(await userMessage(prompt, images, params.note));
    const { effort, fast, thinking } = ctx.options;
    const q = query({
      prompt: input.messages,
      options: {
        cwd: workspaceFolder || os.homedir(),
        pathToClaudeCodeExecutable: file,
        ...(ctx.modelId ? { model: ctx.modelId } : {}),
        ...(resume ? { resume: resume.id } : {}),
        // After going back, a copy of the session goes on from there; the CLI keeps the old one as it was.
        ...(resume?.rewound ? { resumeSessionAt: resume.at, forkSession: true } : {}),
        ...(effort ? { effort: effort as Options['effort'] } : {}),
        ...(fast || thinking === false
          ? { settings: { ...(fast ? { fastMode: true } : {}), ...(thinking === false ? { alwaysThinkingEnabled: false } : {}) } }
          : {}),
        includePartialMessages: true,
        env: {
          ...agentEnvironment({ withoutSamKeys: await claudeIsSignedIn(file) }),
          // Says when everything is done, including messages that came in while it was working.
          CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1',
        },
        systemPrompt: { type: 'preset', preset: 'claude_code', append: params.instructions },
        canUseTool,
        // The timeline is undoable, so SAM's tools never ask. Anything else, like a command, does.
        permissionMode: 'default',
        allowedTools: [`mcp__${EDITOR_MCP_NAME}`, 'Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
        disallowedTools: [
          // SAM's own Plan switch and plan card do this for every agent.
          'EnterPlanMode',
          'ExitPlanMode',
          ...(agentMode === 'explore' ? ['Bash', 'Write', 'Edit', 'NotebookEdit'] : []),
        ],
        mcpServers: { [EDITOR_MCP_NAME]: { type: 'http', url: editorMcpUrl(agentMode) } },
        stderr: (text) => {
          stderr = (stderr + text).slice(-4000);
        },
      },
    });
    let steered = false;
    let closing: ReturnType<typeof setTimeout> | undefined;
    active = {
      query: q,
      cancelled: false,
      emit,
      say: (message) => {
        const taken = input.say(message);
        steered ||= taken;
        return taken;
      },
    };
    let failure: string | undefined;
    try {
      for await (const msg of q) {
        const id = (msg as { session_id?: string }).session_id;
        if (id) claudeSession = id;
        if (msg.type === 'assistant' && !msg.parent_tool_use_id) lastStep = msg.uuid;
        const problem = readMessage(msg);
        if (msg.type === 'result') failure = problem;
        const idle = msg.type === 'system' && msg.subtype === 'session_state_changed' && msg.state === 'idle';
        // A message that came in late gets a turn of its own, so then only "idle" means it is over.
        // Older versions do not say so: with nothing more coming, a short silence has to do.
        if (idle || (msg.type === 'result' && !steered)) input.close();
        else if (msg.type === 'result') closing = setTimeout(input.close, 4000);
        else if (closing && msg.type !== 'system') {
          clearTimeout(closing);
          closing = undefined;
        }
      }
    } finally {
      clearTimeout(closing);
      input.close();
    }
    if (failure) throw new Error(failure);
  };

  let cancelled = false;
  busy = true;
  try {
    const resume = params.sessionId ? await getResumePoint(workspaceFolder, sessionId) : undefined;
    if (!resume) emit({ type: 'turn', before: '' });
    else if (resume.at) emit({ type: 'turn', before: writeResumePoint({ id: resume.id, at: resume.at }) });
    lastStep = resume?.at;
    try {
      await run(resume);
    } catch (err) {
      const text = `${err instanceof Error ? err.message : String(err)}\n${stderr}`;
      // The CLI clears old sessions after a while: carry on in a new one rather than failing for good.
      if (!resume || !/No conversation found/i.test(text)) throw err;
      claudeSession = undefined;
      lastStep = undefined;
      await run(undefined);
    }
    cancelled = active?.cancelled ?? false;
  } catch (err) {
    cancelled = active?.cancelled ?? false;
    if (!cancelled) {
      const message = err instanceof Error ? err.message : String(err);
      const detail = /exited with code/.test(message) ? cleanCliText(stderr) : '';
      const failure = new Error(detail || message);
      items = applyAgentEvent(items, { type: 'error', message: failure.message });
      throw failure;
    }
  } finally {
    busy = false;
    active = null;
    waiting.clear();
    asked.clear();
    if (cancelled) items = applyAgentEvent(items, { type: 'done', cancelled: true });
    await saveTurn(workspaceFolder, 'claude', sessionId, items, claudeSession ? { id: claudeSession, at: lastStep } : undefined).catch(() => undefined);
  }
  return { cancelled };
}

async function cancelClaudeAgent(): Promise<void> {
  if (!active) return;
  active.cancelled = true;
  const { query: q } = active;
  // interrupt() waits for the CLI to answer; do not let a stuck one keep Stop from working.
  await Promise.race([q.interrupt().catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]);
  q.close();
}

async function steer(prompt: string, images: string[]): Promise<boolean> {
  const run = active;
  if (!run || run.cancelled) return false;
  const message = await userMessage(prompt, images);
  if (active !== run || run.cancelled || !run.say(message)) return false;
  run.emit({ type: 'user', text: prompt, images });
  return true;
}

async function answerQuestion(_session: string, id: string, answers: AgentAnswers): Promise<void> {
  const request = asked.get(id);
  if (!request) return;
  asked.delete(id);
  const questions = readClaudeQuestions(request.input);
  request.emit({ type: 'question-closed', id });
  if (!answers) {
    request.resolve({ behavior: 'deny', message: 'The person skipped the question. Decide yourself and say what you chose.' });
    return;
  }
  const given = questions.map((q, i) => ({ question: q.question, answer: (answers[i] ?? []).join(', ') }));
  request.emit({ type: 'answers', answers: given });
  request.resolve({
    behavior: 'allow',
    updatedInput: { ...request.input, answers: Object.fromEntries(given.map((g) => [g.question, g.answer])) },
  });
}

async function respondToPermission(_session: string, id: string, response: PermissionResponse): Promise<void> {
  const request = waiting.get(id);
  if (!request) return;
  waiting.delete(id);
  if (response === 'reject') {
    request.resolve({ behavior: 'deny', message: 'The person said no to this.' });
    return;
  }
  request.resolve({
    behavior: 'allow',
    updatedInput: request.input,
    ...(response === 'always' && request.suggestions?.length ? { updatedPermissions: request.suggestions } : {}),
  });
}

/** Asks the installed CLI which models this account can use. It costs nothing: no message is sent. */
async function getAvailableModels(ctx: AgentMainContext): Promise<AgentModel[]> {
  const abort = new AbortController();
  const silent = (async function* (): AsyncGenerator<never> {
    await new Promise<void>((resolve) => abort.signal.addEventListener('abort', () => resolve()));
  })();
  const q = query({
    prompt: silent,
    options: { pathToClaudeCodeExecutable: commandPath(ctx), abortController: abort, cwd: os.tmpdir(), env: agentEnvironment() },
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const models = await Promise.race([
      q.supportedModels(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Claude Code did not answer in time.')), 15000);
      }),
    ]);
    return models
      .map((m) => ({
        id: m.value === 'default' ? '' : m.value,
        label: m.value === 'default' ? 'Default' : m.displayName,
        note: m.description,
        ...((m as { overflow?: boolean }).overflow ? { more: true } : {}),
        ...(m.supportsEffort ? { efforts: (m.supportedEffortLevels ?? []).map((id) => ({ id })) } : {}),
        ...(m.supportsFastMode ? { fast: true } : {}),
        ...((m as { supportsThinkingOff?: boolean }).supportsThinkingOff ? { thinkingOff: true } : {}),
      }));
  } finally {
    clearTimeout(timer);
    abort.abort();
  }
}

export const claudeProvider: AgentProvider = {
  kind: 'claude',
  runAgent: runClaudeAgent,
  cancelAgent: cancelClaudeAgent,
  steer,
  answerQuestion,
  rewind: (id, folder, turnIndex, before) => rewindChat(folder, id, turnIndex, before),
  respondToPermission,
  fetchSessionHistory: (folder) => latestChat(folder, 'claude'),
  listWorkspaceSessions: (folder) => listChats(folder, 'claude'),
  loadSession: (id, folder) => loadChat(folder, id),
  getAvailableModels,
};
