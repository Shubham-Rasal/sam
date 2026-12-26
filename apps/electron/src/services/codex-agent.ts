/** OpenAI Codex, through `codex exec --json`. It runs the person's installed `codex` with their own sign-in. */
import os from 'node:os';
import { spawn, type ChildProcess } from 'node:child_process';

import { applyAgentEvent, type AgentEmit, type AgentModel, type ChatItem, type ToolStatus } from '../shared/agent-chat';
import { agentEnvironment, cleanCliText, resolveCommand, runCommand } from './agent-env';
import { EDITOR_MCP_NAME, editorMcpUrl } from './agent-instructions';
import type { AgentMainContext, AgentMode, AgentProvider, RunAgentParams } from './agent-provider';
import { getResumeId, latestChat, listChats, loadChat, newSessionId, saveTurn } from './agent-session-store';

let active: { child: ChildProcess; cancelled: boolean } | null = null;

type Json = Record<string, unknown>;
const record = (v: unknown): Json => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : {});
const string = (v: unknown): string => (typeof v === 'string' ? v : '');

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

/** `/bin/zsh -lc 'ls -la'` → `ls -la` */
const plainCommand = (command: string) => /^\S*sh -l?c (['"])([\s\S]*)\1$/.exec(command)?.[2] ?? command;

/** Turns Codex's JSON lines into chat events. */
export function createCodexReader(emit: AgentEmit): {
  read: (line: string) => void;
  threadId: () => string | undefined;
  failure: () => string | undefined;
} {
  let threadId: string | undefined;
  let failure: string | undefined;

  const readItem = (item: Json, finished: boolean) => {
    const id = string(item.id);
    switch (string(item.type)) {
      case 'agent_message':
        if (finished && string(item.text)) emit({ type: 'text', delta: `${string(item.text)}\n\n` });
        return;
      case 'reasoning':
        if (finished && string(item.text)) emit({ type: 'reasoning', delta: `${string(item.text)}\n\n` });
        return;
      case 'command_execution': {
        const status = toolStatus(item, finished);
        const output = string(item.aggregated_output);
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
      case 'mcp_tool_call': {
        const status = toolStatus(item, finished);
        emit({
          type: 'tool',
          id,
          name: string(item.tool) || 'tool',
          status,
          input: record(item.arguments),
          ...(status === 'error'
            ? { error: string(record(item.error).message) || resultText(item.result) || 'Failed' }
            : finished
              ? { output: resultText(item.result) }
              : {}),
        });
        return;
      }
      case 'file_change': {
        const changes = Array.isArray(item.changes) ? item.changes.map((c) => string(record(c).path)).filter(Boolean) : [];
        emit({ type: 'tool', id, name: 'edit_files', status: toolStatus(item, finished), input: { files: changes } });
        return;
      }
      case 'web_search':
        emit({ type: 'tool', id, name: 'web_search', status: toolStatus(item, finished), input: { query: string(item.query) } });
        return;
      case 'todo_list':
        if (Array.isArray(item.items)) {
          emit({
            type: 'todo',
            todos: item.items.map((t) => ({
              content: string(record(t).text),
              status: record(t).completed ? 'completed' : 'pending',
            })),
          });
        }
        return;
      default:
        // `tool_call` only wraps the steps above, and `error` items are warnings: neither is news.
        return;
    }
  };

  return {
    threadId: () => threadId,
    failure: () => failure,
    read: (line) => {
      let event: Json;
      try {
        event = record(JSON.parse(line));
      } catch {
        return; // log output, not an event
      }
      switch (string(event.type)) {
        case 'thread.started':
          threadId = string(event.thread_id) || threadId;
          return;
        case 'item.started':
        case 'item.updated':
          readItem(record(event.item), false);
          return;
        case 'item.completed':
          readItem(record(event.item), true);
          return;
        case 'turn.completed':
          failure = undefined;
          return;
        case 'turn.failed':
          failure = readableError(string(record(event.error).message) || 'Codex stopped because of an error.');
          return;
        case 'error': {
          const message = string(event.message);
          if (message && !/reconnecting/i.test(message)) failure = readableError(message);
          return;
        }
      }
    },
  };
}

/** Codex passes on the server's reply as raw JSON; the sentence a person needs is inside it. */
function readableError(message: string): string {
  try {
    const body = record(JSON.parse(message.slice(message.indexOf('{'))));
    return string(record(body.error).message) || string(body.detail) || string(body.message) || message;
  } catch {
    return message;
  }
}

/** TOML basic strings use the same escapes as JSON strings. */
const toml = (value: string) => JSON.stringify(value);

export function buildCodexArgs(options: {
  resumeId?: string;
  modelId: string;
  mode: AgentMode;
  instructions: string;
}): string[] {
  const server = `mcp_servers.${EDITOR_MCP_NAME}`;
  return [
    'exec',
    ...(options.resumeId ? ['resume', options.resumeId] : []),
    '-',
    '--json',
    '--skip-git-repo-check',
    ...(options.modelId ? ['--model', options.modelId] : []),
    '-c', `sandbox_mode=${toml(options.mode === 'explore' ? 'read-only' : 'workspace-write')}`,
    // Nobody can answer a prompt in `exec`. Without the second line Codex then refuses every SAM tool.
    '-c', 'approval_policy="never"',
    '-c', `${server}.default_tools_approval_mode="approve"`,
    '-c', `${server}.url=${toml(editorMcpUrl(options.mode))}`,
    '-c', `developer_instructions=${toml(options.instructions)}`,
  ];
}

function commandPath(ctx: AgentMainContext): string {
  const file = resolveCommand(ctx.codexBinaryPath);
  if (!file) throw new Error('Codex is not installed.');
  return file;
}

async function runCodexAgent(params: RunAgentParams): Promise<{ cancelled: boolean }> {
  const { prompt, workspaceFolder, agentMode, ctx } = params;
  if (active) throw new Error('Codex is still working on the last message.');
  const file = commandPath(ctx);
  const sessionId = params.sessionId || newSessionId();
  params.emit({ type: 'session', sessionId });

  let items: ChatItem[] = [{ kind: 'user', text: prompt }];
  const emit: AgentEmit = (event) => {
    items = applyAgentEvent(items, event);
    params.emit(event);
  };

  const run = (resumeId: string | undefined) =>
    new Promise<{ threadId?: string; failure?: string; cancelled: boolean }>((resolve, reject) => {
      const reader = createCodexReader(emit);
      const child = spawn(
        file,
        buildCodexArgs({ resumeId, modelId: ctx.modelId, mode: agentMode, instructions: params.instructions }),
        {
          cwd: workspaceFolder || os.homedir(),
          shell: process.platform === 'win32',
          stdio: ['pipe', 'pipe', 'pipe'],
          env: agentEnvironment() as NodeJS.ProcessEnv,
        }
      );
      const run = { child, cancelled: false };
      active = run;
      let pending = '';
      let stderr = '';
      child.stdin.on('error', () => undefined); // the process may end before it has read the message
      child.stdin.end(prompt, 'utf-8');
      child.stdout.setEncoding('utf-8');
      child.stdout.on('data', (chunk: string) => {
        const lines = (pending + chunk).split('\n');
        pending = lines.pop() ?? '';
        lines.filter((l) => l.trim()).forEach(reader.read);
      });
      // Codex logs warnings about plugins and skills here. They only matter if it fails.
      child.stderr.setEncoding('utf-8');
      child.stderr.on('data', (chunk: string) => {
        stderr = (stderr + chunk).slice(-4000);
      });
      child.on('error', reject);
      child.on('close', (code) => {
        if (pending.trim()) reader.read(pending);
        const lastLine = cleanCliText(stderr).split('\n').filter((l) => /error/i.test(l)).pop();
        resolve({
          threadId: reader.threadId(),
          failure: reader.failure() ?? (code ? lastLine || `Codex stopped (code ${code}).` : undefined),
          cancelled: run.cancelled,
        });
      });
    }).finally(() => {
      active = null;
    });

  let threadId: string | undefined;
  try {
    const resumeId = params.sessionId ? await getResumeId(workspaceFolder, sessionId) : undefined;
    let result = await run(resumeId);
    if (resumeId && !result.cancelled && /no rollout found|thread not found|session not found/i.test(result.failure ?? '')) {
      result = await run(undefined);
    }
    threadId = result.threadId;
    if (result.cancelled) {
      items = applyAgentEvent(items, { type: 'done', cancelled: true });
      return { cancelled: true };
    }
    if (result.failure) {
      items = applyAgentEvent(items, { type: 'error', message: result.failure });
      throw new Error(result.failure);
    }
    return { cancelled: false };
  } finally {
    await saveTurn(workspaceFolder, 'codex', sessionId, items, threadId).catch(() => undefined);
  }
}

async function cancelCodexAgent(): Promise<void> {
  if (!active) return;
  const run = active;
  run.cancelled = true;
  run.child.kill('SIGTERM');
  setTimeout(() => run.child.exitCode === null && run.child.kill('SIGKILL'), 2000).unref();
}

async function getAvailableModels(ctx: AgentMainContext): Promise<AgentModel[]> {
  const { stdout } = await runCommand(commandPath(ctx), ['debug', 'models']);
  const models = record(JSON.parse(stdout)).models;
  return (Array.isArray(models) ? models.map(record) : [])
    .filter((m) => m.visibility === 'list' && string(m.slug))
    .sort((a, b) => Number(a.priority ?? 99) - Number(b.priority ?? 99))
    .map((m) => ({
      id: string(m.slug),
      label: string(m.display_name).replace(/-/g, ' ').replace(/^GPT /, 'GPT-') || string(m.slug),
      note: string(m.description),
      ...(/^(legacy|previous)/i.test(string(m.description)) ? { more: true } : {}),
    }));
}

export const codexProvider: AgentProvider = {
  kind: 'codex',
  runAgent: runCodexAgent,
  cancelAgent: cancelCodexAgent,
  respondToPermission: async () => undefined, // `codex exec` never asks
  fetchSessionHistory: (folder) => latestChat(folder, 'codex'),
  listWorkspaceSessions: (folder) => listChats(folder, 'codex'),
  loadSession: (id, folder) => loadChat(folder, id),
  getAvailableModels,
};
