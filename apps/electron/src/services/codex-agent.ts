/**
 * OpenAI Codex CLI agent — uses `codex exec --json` and maps runtime events into
 * the shared agent IPC channels used by the editor.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

import type { AgentMainContext, AgentProvider, RunAgentParams, SessionSummary } from './agent-provider';
import {
  appendUserAndAssistant,
  getResumeId,
  getStoredMessages,
  listThreadsForProvider,
  loadSessionsFile,
  newUiSessionId,
  setResumeId,
  upsertThread,
} from './agent-session-store';

const DEFAULT_MODELS = ['gpt-5.4-mini', 'gpt-5.4', 'gpt-5.4-codex'];

let currentUiSessionId: string | null = null;
let activeChild: ReturnType<typeof spawn> | null = null;
let streamCancelledByUser = false;

function log(msg: string, ...args: unknown[]) {
  console.log(`[CodexAgent] ${msg}`, ...args);
}

type ToolStatus = 'running' | 'completed' | 'error';
type CodexJsonEvent = { type?: string; [key: string]: unknown };

function asRecord(v: unknown): Record<string, unknown> | null {
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Record<string, unknown>;
  return null;
}

function asString(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function normalizeStatus(status: string | null | undefined): ToolStatus {
  const s = (status ?? '').trim().toLowerCase();
  if (s === 'inprogress' || s === 'in_progress' || s === 'running' || s === 'pending') return 'running';
  if (s === 'failed' || s === 'error' || s === 'declined') return 'error';
  return 'completed';
}

function toolMetaFromItem(itemInput: unknown): {
  tool: string;
  title: string;
  status: ToolStatus;
  input: Record<string, unknown>;
  output?: string;
  error?: string;
} | null {
  const item = asRecord(itemInput);
  if (!item) return null;
  const type = asString(item.type) ?? 'tool';
  const lowerType = type.toLowerCase();

  if (lowerType === 'commandexecution') {
    const command = asString(item.command) ?? 'command';
    const status = normalizeStatus(asString(item.status));
    const input: Record<string, unknown> = {
      command,
      cwd: asString(item.cwd) ?? '',
    };
    const output = asString(item.aggregatedOutput) ?? undefined;
    const error = status === 'error' ? asString(item.aggregatedOutput) ?? undefined : undefined;
    return {
      tool: 'shell',
      title: command,
      status,
      input,
      ...(output ? { output } : {}),
      ...(error ? { error } : {}),
    };
  }

  if (lowerType === 'mcptoolcall' || lowerType === 'dynamictoolcall' || lowerType === 'collabagenttoolcall') {
    const toolName = asString(item.tool) ?? (lowerType === 'mcptoolcall' ? 'mcp_tool' : 'tool');
    const status = normalizeStatus(asString(item.status));
    const input = (asRecord(item.arguments) ?? {}) as Record<string, unknown>;

    const resultObj = asRecord(item.result);
    const content = Array.isArray(resultObj?.content) ? resultObj?.content : null;
    const output =
      asString(item.result) ??
      (content ? JSON.stringify(content) : null) ??
      (Array.isArray(item.contentItems) ? JSON.stringify(item.contentItems) : null) ??
      undefined;

    const errorObj = asRecord(item.error);
    const error = asString(errorObj?.message) ?? (status === 'error' ? asString(item.error) ?? undefined : undefined);

    return {
      tool: toolName,
      title: toolName,
      status,
      input,
      ...(output ? { output } : {}),
      ...(error ? { error } : {}),
    };
  }

  if (lowerType === 'filechange') {
    const status = normalizeStatus(asString(item.status));
    const changes = Array.isArray(item.changes) ? item.changes : [];
    return {
      tool: 'apply_patch',
      title: 'apply_patch',
      status,
      input: { changesCount: changes.length },
      ...(changes.length > 0 ? { output: JSON.stringify(changes) } : {}),
    };
  }

  return null;
}

const TEXT_DELTA_TYPES = new Set([
  'agent_message_delta',
  'agentmessagedelta',
  'agent_message.delta',
  'agent.message.delta',
  'content.delta',
  'text_delta',
  'assistant_message_delta',
]);

const REASONING_DELTA_TYPES = new Set([
  'reasoning_text_delta',
  'reasoningsummarytextdelta',
  'reasoning_summary_text_delta',
  'reasoning_content_delta',
  'codex/event/reasoning_content_delta',
]);

export function parseCodexJsonLine(
  line: string
): { kind: 'json'; event: CodexJsonEvent } | { kind: 'text'; text: string } {
  try {
    const parsed = JSON.parse(line) as unknown;
    const ev = asRecord(parsed);
    if (ev && typeof ev.type === 'string') {
      return { kind: 'json', event: ev };
    }
  } catch {
    /* non-JSON line */
  }
  return { kind: 'text', text: line };
}

function modelPath(workspaceFolder: string | null): string | null {
  const base = workspaceFolder?.trim();
  if (!base) return null;
  return path.join(base, '.sam', 'codex-model.txt');
}

async function readModel(ctx: AgentMainContext, workspaceFolder: string | null): Promise<string> {
  if (ctx.defaultModelId.trim()) return ctx.defaultModelId.trim();
  const p = modelPath(workspaceFolder);
  if (!p) return DEFAULT_MODELS[0]!;
  try {
    const t = (await fs.readFile(p, 'utf-8')).trim();
    return t || DEFAULT_MODELS[0]!;
  } catch {
    return DEFAULT_MODELS[0]!;
  }
}

async function writeModel(workspaceFolder: string | null, model: string): Promise<void> {
  const p = modelPath(workspaceFolder);
  if (!p) return;
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, model, 'utf-8');
}

export async function runCodexAgent(params: RunAgentParams): Promise<void> {
  const { send, prompt, sessionId, workspaceFolder, agentMode = 'edit', ctx } = params;
  const cwd = workspaceFolder || process.cwd();
  const binaryPath = ctx.codexBinaryPath.trim() || 'codex';
  const model = (await readModel(ctx, workspaceFolder)).trim() || DEFAULT_MODELS[0]!;
  const resumeId = sessionId ? await getResumeId(workspaceFolder, sessionId) : undefined;

  if (sessionId) currentUiSessionId = sessionId;

  const shell = process.platform === 'win32';
  const args = resumeId
    ? ['exec', 'resume', resumeId, '-', '--json', '--skip-git-repo-check', '--model', model]
    : ['exec', '-', '--json', '--skip-git-repo-check', '--model', model];
  // `exec resume` has no --sandbox flag; the config override works for both.
  args.push('-c', `sandbox_mode="${agentMode === 'explore' ? 'read-only' : 'workspace-write'}"`);

  log(`run mode=${agentMode} cwd=${cwd} model=${model} resume=${resumeId ? 'yes' : 'no'}`);
  streamCancelledByUser = false;
  let stdoutBuffer = '';
  let assistantText = '';
  let assistantReasoning = '';
  let discoveredThreadId: string | null = null;
  let lastCodexError: string | null = null;

  await new Promise<void>((resolve, reject) => {
    const child = spawn(binaryPath, args, {
      cwd,
      shell,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        SAM_AGENT_MODE: agentMode,
        CODEX_MODEL: model,
        OPENAI_MODEL: model,
      },
    });
    activeChild = child;

    child.stdin?.write(prompt, 'utf-8');
    child.stdin?.end();

    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdoutBuffer += chunk.toString();
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';

      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const parsed = parseCodexJsonLine(line);
        if (parsed.kind === 'text') {
          send('agent:stream:delta', { kind: 'text', delta: `${parsed.text}\n` });
          assistantText += `${parsed.text}\n`;
          continue;
        }

        const ev = parsed.event;
        const typeRaw = (asString(ev.type) ?? '').trim();
        const type = typeRaw.toLowerCase();

        if (type === 'thread.started') {
          const threadId = asString(ev.thread_id) ?? asString(ev.threadId);
          if (threadId) discoveredThreadId = threadId;
          continue;
        }

        if (TEXT_DELTA_TYPES.has(type)) {
          const delta = asString(ev.delta) ?? asString(ev.text) ?? '';
          if (delta) {
            send('agent:stream:delta', { kind: 'text', delta });
            assistantText += delta;
          }
          continue;
        }

        if (REASONING_DELTA_TYPES.has(type)) {
          const delta = asString(ev.delta) ?? asString(ev.text) ?? '';
          if (delta) {
            send('agent:stream:delta', { kind: 'reasoning', delta });
            assistantReasoning += delta;
          }
          continue;
        }

        if (type === 'item.started' || type === 'item.completed' || type === 'item.updated') {
          const item = ev.item;
          const meta = toolMetaFromItem(item);
          if (meta) {
            send('agent:tool', {
              tool: meta.tool,
              status: meta.status,
              title: meta.title,
              input: meta.input,
              ...(meta.output ? { output: meta.output } : {}),
              ...(meta.error ? { error: meta.error } : {}),
            });
          }
          continue;
        }

        if (type === 'error') {
          const message = asString(ev.message) ?? asString(ev.error) ?? 'Codex error';
          if (/reconnecting/i.test(message)) {
            send('agent:stream:delta', { kind: 'text', delta: `\n${message}\n` });
          } else {
            lastCodexError = message;
            send('agent:stream:error', { error: message });
          }
          continue;
        }
      }
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      const s = chunk.toString();
      const trimmed = s.trim();
      if (!trimmed) return;
      if (/failed to connect to websocket/i.test(trimmed)) {
        lastCodexError = trimmed;
      }
      send('agent:stream:delta', { kind: 'text', delta: `\n${s}` });
    });

    child.on('error', (err) => {
      activeChild = null;
      reject(err);
    });

    child.on('close', (code) => {
      activeChild = null;
      if (streamCancelledByUser) {
        resolve();
        return;
      }
      if (code !== 0 && code !== null) {
        const message = lastCodexError ?? `Codex exited with code ${code}`;
        send('agent:stream:error', { error: message });
        reject(new Error(message));
        return;
      }
      resolve();
    });
  }).catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('ENOENT')) {
      send('agent:stream:error', {
        error: 'Codex CLI not found. Install the Codex CLI and ensure it is on your PATH.',
      });
    } else {
      send('agent:stream:error', { error: message });
    }
    throw err;
  });

  if (sessionId && discoveredThreadId) {
    await setResumeId(workspaceFolder, sessionId, discoveredThreadId);
  }

  if (sessionId && workspaceFolder) {
    const title = prompt.slice(0, 80).trim() || 'Chat';
    await upsertThread(workspaceFolder, 'codex', sessionId, title);
    const assistantOut = [assistantReasoning && `(thought)\n${assistantReasoning}\n\n`, assistantText]
      .filter(Boolean)
      .join('')
      .trim();
    if (assistantOut) {
      await appendUserAndAssistant(workspaceFolder, sessionId, prompt, assistantOut);
    }
  }

  send('agent:stream:done', { cancelled: streamCancelledByUser });
}

async function cancelCodexAgent(): Promise<void> {
  if (activeChild && !activeChild.killed) {
    streamCancelledByUser = true;
    try {
      activeChild.kill('SIGTERM');
    } catch {
      /* ignore */
    }
    activeChild = null;
  }
}

export const codexProvider: AgentProvider = {
  kind: 'codex',

  async fetchSessionHistory(workspaceFolder) {
    const data = await loadSessionsFile(workspaceFolder);
    const threads = data.threads.filter((t) => t.provider === 'codex');
    if (threads.length === 0) {
      const id = newUiSessionId();
      currentUiSessionId = id;
      await upsertThread(workspaceFolder, 'codex', id, 'New chat');
      return { sessionId: id, messages: [] };
    }
    const top = threads[0]!;
    currentUiSessionId = top.id;
    const stored = await getStoredMessages(workspaceFolder, top.id);
    return { sessionId: top.id, messages: stored ?? [] };
  },

  async listWorkspaceSessions(workspaceFolder): Promise<SessionSummary[]> {
    return listThreadsForProvider(workspaceFolder, 'codex');
  },

  async loadSession(sessionId, workspaceFolder) {
    const list = await listThreadsForProvider(workspaceFolder, 'codex');
    if (!list.some((s) => s.id === sessionId)) {
      throw new Error('Session not found for this workspace');
    }
    currentUiSessionId = sessionId;
    const stored = await getStoredMessages(workspaceFolder, sessionId);
    return { sessionId, messages: stored ?? [] };
  },

  newSession() {
    currentUiSessionId = null;
  },

  getCurrentSessionId() {
    return currentUiSessionId;
  },

  runAgent: runCodexAgent,

  cancelAgent: cancelCodexAgent,

  async respondToPermission(
    _sessionId: string,
    _permissionId: string,
    _response: 'once' | 'always' | 'reject'
  ) {
    /* Codex CLI path does not use SDK permission prompts */
  },

  async getAvailableModels() {
    return [...DEFAULT_MODELS];
  },

  getCurrentModel: (ctx) => readModel(ctx, null),

  async setModel(modelId: string, ctx: AgentMainContext) {
    await writeModel(null, modelId);
    void ctx;
  },
};
