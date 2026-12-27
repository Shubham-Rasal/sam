/** Claude Code, through the Agent SDK. It runs the person's installed `claude` with their own sign-in. */
import os from 'node:os';
import {
  query,
  type Options,
  type PermissionResult,
  type PermissionUpdate,
  type SDKMessage,
} from '@anthropic-ai/claude-agent-sdk';

import { applyAgentEvent, type AgentEmit, type AgentModel, type ChatItem } from '../shared/agent-chat';
import { agentEnvironment, cleanCliText, resolveCommand } from './agent-env';
import { EDITOR_MCP_NAME, editorMcpUrl } from './agent-instructions';
import type { AgentMainContext, AgentProvider, PermissionResponse, RunAgentParams } from './agent-provider';
import { getResumeId, latestChat, listChats, loadChat, newSessionId, saveTurn } from './agent-session-store';
import { claudeIsSignedIn } from './agent-status';

type Query = ReturnType<typeof query>;

/** Set as soon as a message is accepted; `active` follows once the CLI is started. */
let busy = false;
let active: { query: Query; cancelled: boolean } | null = null;

const waiting = new Map<
  string,
  { resolve: (r: PermissionResult) => void; input: Record<string, unknown>; suggestions?: PermissionUpdate[] }
>();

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

/** Turns the SDK's messages into chat events. Returns an error message when the turn failed. */
export function createClaudeReader(emit: AgentEmit): (msg: SDKMessage) => string | undefined {
  let streamed = false;
  return (msg) => {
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
      for (const block of msg.message.content as unknown[]) {
        if (!isRecord(block)) continue;
        if (block.type === 'text' && !streamed && typeof block.text === 'string') {
          emit({ type: 'text', delta: block.text });
        }
        if (block.type === 'tool_use' && typeof block.id === 'string') {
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
        emit(
          block.is_error
            ? { type: 'tool', id: block.tool_use_id, name: '', status: 'error', error: text || 'Failed' }
            : { type: 'tool', id: block.tool_use_id, name: '', status: 'completed', output: text }
        );
      }
      return undefined;
    }

    if (msg.type === 'result') {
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
  const { prompt, workspaceFolder, agentMode, ctx } = params;
  if (busy) throw new Error('Claude Code is still working on the last message.');
  const file = commandPath(ctx);
  const sessionId = params.sessionId || newSessionId();
  params.emit({ type: 'session', sessionId });

  let items: ChatItem[] = [{ kind: 'user', text: prompt }];
  const emit: AgentEmit = (event) => {
    items = applyAgentEvent(items, event);
    params.emit(event);
  };

  const canUseTool: NonNullable<Options['canUseTool']> = (toolName, input, options) =>
    new Promise((resolve) => {
      const id = options.toolUseID;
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

  const run = async (resume: string | undefined): Promise<void> => {
    const readMessage = createClaudeReader(emit);
    const q = query({
      prompt,
      options: {
        cwd: workspaceFolder || os.homedir(),
        pathToClaudeCodeExecutable: file,
        ...(ctx.modelId ? { model: ctx.modelId } : {}),
        ...(resume ? { resume } : {}),
        includePartialMessages: true,
        env: agentEnvironment({ withoutSamKeys: await claudeIsSignedIn(file) }),
        systemPrompt: { type: 'preset', preset: 'claude_code', append: params.instructions },
        canUseTool,
        // The timeline is undoable, so SAM's tools never ask. Anything else, like a command, does.
        permissionMode: 'default',
        allowedTools: [`mcp__${EDITOR_MCP_NAME}`, 'Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'],
        disallowedTools: [
          // SAM has no form for these; the agent asks in plain text instead.
          'AskUserQuestion',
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
    active = { query: q, cancelled: false };
    let failure: string | undefined;
    for await (const msg of q) {
      const id = (msg as { session_id?: string }).session_id;
      if (id) claudeSession = id;
      failure = readMessage(msg) ?? failure;
    }
    if (failure) throw new Error(failure);
  };

  let cancelled = false;
  busy = true;
  try {
    const resume = params.sessionId ? await getResumeId(workspaceFolder, sessionId) : undefined;
    try {
      await run(resume);
    } catch (err) {
      const text = `${err instanceof Error ? err.message : String(err)}\n${stderr}`;
      // The CLI clears old sessions after a while: carry on in a new one rather than failing for good.
      if (!resume || !/No conversation found/i.test(text)) throw err;
      claudeSession = undefined;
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
    if (cancelled) items = applyAgentEvent(items, { type: 'done', cancelled: true });
    await saveTurn(workspaceFolder, 'claude', sessionId, items, claudeSession).catch(() => undefined);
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
      .filter((m) => m.value !== 'default')
      .map((m) => ({
        id: m.value,
        label: m.displayName,
        note: m.description,
        ...((m as { overflow?: boolean }).overflow ? { more: true } : {}),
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
  respondToPermission,
  fetchSessionHistory: (folder) => latestChat(folder, 'claude'),
  listWorkspaceSessions: (folder) => listChats(folder, 'claude'),
  loadSession: (id, folder) => loadChat(folder, id),
  getAvailableModels,
};
