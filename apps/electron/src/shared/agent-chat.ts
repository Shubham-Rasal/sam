/**
 * What an agent conversation is made of. The main process records turns with these functions and the
 * chat panel shows them with the same ones, so a reopened chat looks like it did while it was running.
 */

export type AgentProviderKind = 'opencode' | 'codex' | 'claude';

export type ToolStatus = 'running' | 'completed' | 'error';

export interface AgentTodo {
  content: string;
  status: string;
}

export type ChatItem =
  | { kind: 'user'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'reasoning'; text: string }
  | {
      kind: 'tool';
      id: string;
      name: string;
      status: ToolStatus;
      input?: Record<string, unknown>;
      output?: string;
      error?: string;
    }
  | { kind: 'todo'; todos: AgentTodo[] }
  | { kind: 'stopped' }
  | { kind: 'error'; text: string };

export interface AgentPermission {
  id: string;
  sessionId: string;
  title: string;
  detail?: string;
}

/** Everything a provider reports while it works. Tool events with the same id update one row. */
export type AgentEvent =
  | { type: 'session'; sessionId: string }
  | { type: 'text'; delta: string }
  | { type: 'reasoning'; delta: string }
  | {
      type: 'tool';
      id: string;
      name: string;
      status: ToolStatus;
      input?: Record<string, unknown>;
      output?: string;
      error?: string;
    }
  | { type: 'todo'; todos: AgentTodo[] }
  | { type: 'permission'; permission: AgentPermission }
  | { type: 'permission-closed'; id: string }
  | { type: 'done'; cancelled: boolean }
  | { type: 'error'; message: string };

export type AgentEmit = (event: AgentEvent) => void;

export interface AgentSessionSummary {
  id: string;
  title: string;
  updatedAt: number;
}

export interface AgentHistory {
  sessionId: string;
  items: ChatItem[];
}

export interface AgentModel {
  id: string;
  label: string;
  note?: string;
  /** Older or less common: listed after the others. */
  more?: boolean;
}

export interface ProviderStatus {
  kind: AgentProviderKind;
  state: 'ready' | 'signed-out' | 'missing' | 'problem';
  version: string | null;
  /** How it is signed in, for example "Claude Max". Never an account name. */
  account?: string;
  /** What went wrong, when state is 'problem'. */
  message?: string;
  /** Terminal command that fixes it. */
  command?: string;
}

const MAX_TOOL_OUTPUT = 6000;
const clip = (text: string | undefined) =>
  text && text.length > MAX_TOOL_OUTPUT ? `${text.slice(0, MAX_TOOL_OUTPUT)}\n… (shortened)` : text;

function appendText(items: ChatItem[], kind: 'text' | 'reasoning', delta: string): ChatItem[] {
  const last = items[items.length - 1];
  if (last?.kind === kind) {
    const joined = { kind, text: last.text + delta } as ChatItem;
    return [...items.slice(0, -1), joined];
  }
  // Models often open with blank lines; an empty bubble would flash up for them.
  const text = delta.replace(/^\s+/, '');
  return text ? [...items, { kind, text } as ChatItem] : items;
}

/** Adds one event to the conversation. Returns the same array when nothing visible changed. */
export function applyAgentEvent(items: ChatItem[], event: AgentEvent): ChatItem[] {
  switch (event.type) {
    case 'text':
    case 'reasoning':
      return event.delta ? appendText(items, event.type, event.delta) : items;
    case 'tool': {
      const at = items.findIndex((i) => i.kind === 'tool' && i.id === event.id);
      const before = at >= 0 ? (items[at] as Extract<ChatItem, { kind: 'tool' }>) : undefined;
      const input = event.input && Object.keys(event.input).length > 0 ? event.input : before?.input;
      const next: ChatItem = {
        kind: 'tool',
        id: event.id,
        name: event.name || before?.name || 'tool',
        status: event.status,
        ...(input ? { input } : {}),
        ...(event.output ?? before?.output ? { output: clip(event.output ?? before?.output) } : {}),
        ...(event.error ? { error: clip(event.error) } : {}),
      };
      return at >= 0 ? items.map((i, n) => (n === at ? next : i)) : [...items, next];
    }
    case 'todo': {
      const start = items.map((i) => i.kind).lastIndexOf('user');
      const at = items.findIndex((i, n) => n > start && i.kind === 'todo');
      const next: ChatItem = { kind: 'todo', todos: event.todos };
      return at >= 0 ? items.map((i, n) => (n === at ? next : i)) : [...items, next];
    }
    case 'done':
      return event.cancelled ? [...settleTools(items), { kind: 'stopped' }] : settleTools(items);
    case 'error':
      return [...settleTools(items), { kind: 'error', text: event.message }];
    default:
      return items;
  }
}

/** Nothing can still be running once a turn is over. */
function settleTools(items: ChatItem[]): ChatItem[] {
  if (!items.some((i) => i.kind === 'tool' && i.status === 'running')) return items;
  return items.map((i) =>
    i.kind === 'tool' && i.status === 'running' ? { ...i, status: 'error', error: i.error ?? 'Did not finish.' } : i
  );
}

/** Reads chats saved by older versions of SAM ({ role, text, toolName… }) as well as current ones. */
export function readStoredItems(raw: unknown): ChatItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): ChatItem[] => {
    if (!entry || typeof entry !== 'object') return [];
    const e = entry as Record<string, unknown>;
    if (typeof e.kind === 'string') return [entry as ChatItem];
    const text = typeof e.text === 'string' ? e.text : '';
    if (e.role === 'user') return [{ kind: 'user', text }];
    if (e.role === 'tool') {
      return [
        {
          kind: 'tool',
          id: `old-${Math.random().toString(36).slice(2)}`,
          name: typeof e.toolName === 'string' ? e.toolName : 'tool',
          status: e.toolStatus === 'error' ? 'error' : 'completed',
        },
      ];
    }
    const thought = /^\(thought\)\n([\s\S]*?)\n\n([\s\S]*)$/.exec(text);
    if (thought) {
      return [
        { kind: 'reasoning', text: thought[1]! },
        { kind: 'text', text: thought[2]!.trim() },
      ];
    }
    return text ? [{ kind: 'text', text }] : [];
  });
}
