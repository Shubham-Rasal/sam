/** OpenCode, through its local server. Chats are OpenCode's own sessions for the project folder. */
import path from 'node:path';

import {
  applyAgentEvent,
  type AgentEmit,
  type AgentHistory,
  type AgentModel,
  type AgentSessionSummary,
  type ChatItem,
  type ToolStatus,
} from '../shared/agent-chat';
import { EDITOR_MCP_NAME } from './agent-instructions';
import type { AgentMode, AgentProvider, PermissionResponse, RunAgentParams } from './agent-provider';
import { getOpenCodeServer, type OpenCodeServer } from './opencode-service';
import { CHANGING_TOOLS } from '../mcp/bridge-mcp';

type Json = Record<string, unknown>;
const record = (v: unknown): Json => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Json) : {});
const string = (v: unknown): string => (typeof v === 'string' ? v : '');

let active: { server: OpenCodeServer; sessionId: string; abort: AbortController; cancelled: boolean } | null = null;
let currentServer: OpenCodeServer | null = null;

const toolName = (name: string) => name.replace(new RegExp(`^${EDITOR_MCP_NAME}_`), '');

function toolEvent(part: Json) {
  const state = record(part.state);
  const status = string(state.status);
  return {
    type: 'tool' as const,
    id: string(part.callID) || string(part.id),
    name: toolName(string(part.tool)),
    status: (status === 'completed' || status === 'error' ? status : 'running') as ToolStatus,
    input: record(state.input),
    ...(typeof state.output === 'string' ? { output: state.output } : {}),
    ...(typeof state.error === 'string' ? { error: state.error } : {}),
  };
}

function readTodos(raw: unknown) {
  return (Array.isArray(raw) ? raw : []).map((t) => ({
    content: string(record(t).content),
    status: string(record(t).status),
  }));
}

/**
 * Turns server events into chat events. Returns 'idle' when the turn is over, or an Error if it failed.
 * Text arrives as deltas that name only their part, and thoughts use the same field as answers, so the
 * kind of each part has to be remembered.
 */
export function createOpenCodeReader(sessionId: string, emit: AgentEmit) {
  const partKinds = new Map<string, 'text' | 'reasoning'>();
  const userMessages = new Set<string>();
  /** How much of a part has been shown, for servers that send whole parts instead of deltas. */
  const shown = new Map<string, number>();

  const show = (id: string, kind: 'text' | 'reasoning', delta: string) => {
    if (!delta) return;
    shown.set(id, (shown.get(id) ?? 0) + delta.length);
    emit({ type: kind, delta });
  };

  return (event: { type: string; properties: Json }): 'idle' | Error | undefined => {
    const props = event.properties ?? {};
    const part = record(props.part);
    const info = record(props.info);
    const owner = string(props.sessionID) || string(part.sessionID) || string(info.sessionID);
    if (owner && owner !== sessionId) return undefined;

    switch (event.type) {
      case 'message.updated':
        if (info.role === 'user') userMessages.add(string(info.id));
        return undefined;
      case 'message.part.delta': {
        const id = string(props.partID);
        const kind = partKinds.get(id) ?? (props.field === 'reasoning' ? 'reasoning' : 'text');
        show(id, kind, string(props.delta));
        return undefined;
      }
      case 'message.part.updated': {
        const id = string(part.id);
        if (userMessages.has(string(part.messageID))) return undefined;
        if (part.type === 'text' || part.type === 'reasoning') {
          partKinds.set(id, part.type);
          show(id, part.type, string(part.text).slice(shown.get(id) ?? 0));
        } else if (part.type === 'tool') {
          emit(toolEvent(part));
        }
        return undefined;
      }
      case 'todo.updated':
        emit({ type: 'todo', todos: readTodos(props.todos) });
        return undefined;
      case 'permission.asked':
      case 'permission.updated': {
        const action = string(props.permission) || string(props.type) || 'this action';
        const patterns = Array.isArray(props.patterns) ? props.patterns.filter((p) => typeof p === 'string') : [];
        const meta = record(props.metadata);
        emit({
          type: 'permission',
          permission: {
            id: string(props.id),
            sessionId,
            title: string(props.title) || (action === 'bash' ? 'Run a command?' : `Allow ${action.replace(/_/g, ' ')}?`),
            detail: string(meta.command) || patterns.join('\n') || undefined,
          },
        });
        return undefined;
      }
      case 'permission.replied':
        emit({ type: 'permission-closed', id: string(props.requestID) || string(props.permissionID) });
        return undefined;
      case 'session.error': {
        const error = record(props.error);
        if (error.name === 'MessageAbortedError') return undefined;
        return new Error(string(record(error.data).message) || 'OpenCode stopped because of an error.');
      }
      case 'session.idle':
        return 'idle';
      default:
        return undefined;
    }
  };
}

/** Which tools this message may use. OpenCode remembers the last answer, so both directions are spelled out. */
export function openCodeTools(mode: AgentMode): Record<string, boolean> {
  const mayChange = mode === 'edit';
  return {
    question: false, // SAM has no form for it; the agent asks in plain text instead
    ...Object.fromEntries([...CHANGING_TOOLS].map((name) => [`${EDITOR_MCP_NAME}_${name}`, mayChange])),
  };
}

async function runOpenCodeAgent(params: RunAgentParams): Promise<{ cancelled: boolean }> {
  const { emit, prompt, workspaceFolder, agentMode, instructions, ctx } = params;
  if (active) throw new Error('OpenCode is still working on the last message.');
  const server = (currentServer = await getOpenCodeServer(workspaceFolder));
  const sessionId = params.sessionId.startsWith('ses')
    ? params.sessionId
    : (await server.request<{ id: string }>('POST', '/session', {})).id;
  emit({ type: 'session', sessionId });

  const run = { server, sessionId, abort: new AbortController(), cancelled: false };
  active = run;
  try {
    const events = await server.events(run.abort.signal);
    const read = createOpenCodeReader(sessionId, emit);
    const slash = ctx.modelId.indexOf('/');
    await server.request('POST', `/session/${sessionId}/prompt_async`, {
      agent: agentMode === 'explore' ? 'plan' : 'build',
      ...(slash > 0
        ? { model: { providerID: ctx.modelId.slice(0, slash), modelID: ctx.modelId.slice(slash + 1) } }
        : {}),
      system: instructions,
      tools: openCodeTools(agentMode),
      parts: [{ type: 'text', text: prompt }],
    });
    let failure: Error | undefined;
    for await (const event of events) {
      const result = read(event);
      if (result instanceof Error) failure = result;
      if (result === 'idle') {
        if (failure && !run.cancelled) throw failure;
        return { cancelled: run.cancelled };
      }
    }
    if (run.cancelled) return { cancelled: true };
    throw failure ?? new Error('OpenCode stopped before it had finished.');
  } catch (err) {
    if (run.cancelled) return { cancelled: true };
    throw err;
  } finally {
    run.abort.abort();
    active = null;
  }
}

async function cancelOpenCodeAgent(): Promise<void> {
  if (!active) return;
  const run = active;
  run.cancelled = true;
  await run.server.request('POST', `/session/${run.sessionId}/abort`).catch(() => undefined);
  // The server normally answers with session.idle; stop listening if it does not.
  setTimeout(() => run.abort.abort(), 1500).unref();
}

async function respondToPermission(sessionId: string, id: string, response: PermissionResponse): Promise<void> {
  const server = active?.server ?? currentServer;
  if (!server) return;
  try {
    await server.request('POST', `/permission/${id}/reply`, { reply: response });
  } catch {
    // Older versions of OpenCode
    await server.request('POST', `/session/${sessionId}/permissions/${id}`, { response });
  }
}

interface SessionRow {
  id: string;
  directory?: string;
  parentID?: string;
  title?: string;
  time?: { updated?: number };
}

interface MessageRow {
  info: Json;
  parts: Json[];
}

export function readOpenCodeMessages(messages: MessageRow[]): ChatItem[] {
  let items: ChatItem[] = [];
  for (const { info, parts } of messages) {
    for (const part of parts ?? []) {
      if (part.synthetic) continue;
      const text = string(part.text).trim();
      if (info.role === 'user') {
        if (part.type === 'text' && text) items = [...items, { kind: 'user', text }];
      } else if ((part.type === 'text' || part.type === 'reasoning') && text) {
        items = [...items, { kind: part.type, text }];
      } else if (part.type === 'tool') {
        items = applyAgentEvent(items, toolEvent(part));
      }
    }
  }
  return items;
}

const samePath = (a: string, b: string) => path.resolve(a) === path.resolve(b);

async function listSessions(workspaceFolder: string | null): Promise<AgentSessionSummary[]> {
  const server = await getOpenCodeServer(workspaceFolder);
  const rows = await server.request<SessionRow[]>('GET', '/session');
  return rows
    .filter((s) => !s.parentID && (!workspaceFolder || !s.directory || samePath(s.directory, workspaceFolder)))
    .map((s) => ({ id: s.id, title: s.title?.trim() || 'Chat', updatedAt: s.time?.updated ?? 0 }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

async function loadSession(sessionId: string, workspaceFolder: string | null): Promise<AgentHistory> {
  const server = await getOpenCodeServer(workspaceFolder);
  const messages = await server.request<MessageRow[]>('GET', `/session/${encodeURIComponent(sessionId)}/message`);
  return { sessionId, items: readOpenCodeMessages(messages) };
}

export const openCodeProvider: AgentProvider = {
  kind: 'opencode',
  runAgent: runOpenCodeAgent,
  cancelAgent: cancelOpenCodeAgent,
  respondToPermission,
  listWorkspaceSessions: listSessions,
  loadSession,
  async fetchSessionHistory(workspaceFolder) {
    const [latest] = await listSessions(workspaceFolder);
    return latest ? loadSession(latest.id, workspaceFolder) : { sessionId: '', items: [] };
  },
  async getAvailableModels(_ctx, workspaceFolder): Promise<AgentModel[]> {
    const server = await getOpenCodeServer(workspaceFolder);
    const { providers } = await server.request<{
      providers: Array<{ id: string; name: string; models: Record<string, Json> }>;
    }>('GET', '/config/providers');
    return providers.flatMap((p) =>
      Object.values(p.models)
        .filter((m) => record(m.capabilities).toolcall !== false)
        .map((m) => ({
          id: `${p.id}/${string(m.id)}`,
          label: string(m.name) || string(m.id),
          note: `${p.name}${record(m.cost).input === 0 && p.id === 'opencode' ? ' · free' : ''}`,
        }))
    );
  },
};
