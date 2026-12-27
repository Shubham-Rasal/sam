/**
 * What an agent conversation is made of. The main process records turns with these functions and the
 * chat panel shows them with the same ones, so a reopened chat looks like it did while it was running.
 */

export type AgentProviderKind = 'codex' | 'claude';

export type ToolStatus = 'running' | 'completed' | 'error';

export interface AgentTodo {
  content: string;
  status: string;
}

export type ChatItem =
  | {
      kind: 'user';
      text: string;
      /** Pictures sent along, as full paths. */
      images?: string[];
      /** Where the agent's memory stood before this message, in the agent's own terms. Set when it can go back there. */
      before?: string;
    }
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
      /** Pictures the tool gave back, as full paths. */
      images?: string[];
      /** What a helper agent is doing right now. */
      note?: string;
    }
  | { kind: 'todo'; todos: AgentTodo[] }
  /** Questions the agent asked, with what the person answered. */
  | { kind: 'answers'; answers: Array<{ question: string; answer: string }> }
  /** Something about the account or the connection, not about the video. */
  | { kind: 'notice'; text: string }
  | { kind: 'stopped' }
  | { kind: 'error'; text: string };

export interface AgentPermission {
  id: string;
  sessionId: string;
  title: string;
  detail?: string;
}

export interface AgentQuestion {
  id: string;
  sessionId: string;
  questions: Array<{
    id: string;
    header: string;
    question: string;
    options: Array<{ label: string; description?: string }>;
    /** More than one option may be chosen. */
    multiple: boolean;
  }>;
}

/** The chosen options or typed answer for each question, in order. Null means the person skipped them. */
export type AgentAnswers = string[][] | null;

export interface AgentLimit {
  /** For example "5-hour limit". */
  label: string;
  usedPercent: number;
  /** Milliseconds since 1970. */
  resetsAt?: number;
}

/** How full the agent's memory of this chat is, and how much of the plan is used. */
export interface AgentUsage {
  used?: number;
  max?: number;
  limits?: AgentLimit[];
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
      images?: string[];
      note?: string;
    }
  /** A message that was sent while the agent was already working. */
  | { type: 'user'; text: string; images?: string[] }
  /** Where the memory stood before the message of this turn. */
  | { type: 'turn'; before: string }
  | { type: 'question'; question: AgentQuestion }
  | { type: 'question-closed'; id: string }
  | { type: 'answers'; answers: Array<{ question: string; answer: string }> }
  | { type: 'usage'; usage: AgentUsage }
  | { type: 'notice'; text: string }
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

/** How a turn ended. A failure has already been reported as an `error` event. */
export type TurnOutcome = 'done' | 'cancelled' | 'failed';

export interface AgentEffort {
  id: string;
  note?: string;
}

/** What the person set for one agent. Anything the chosen model does not support is ignored. */
export interface AgentOptions {
  /** How hard it thinks. Missing means the model's own default. */
  effort?: string;
  fast?: boolean;
  /** False turns thinking off. */
  thinking?: boolean;
}

export interface AgentModel {
  /** Empty for the agent's own default. */
  id: string;
  label: string;
  note?: string;
  /** Older or less common: listed after the others. */
  more?: boolean;
  /** From light to heavy. Missing when the model cannot be told how hard to think. */
  efforts?: AgentEffort[];
  defaultEffort?: string;
  fast?: boolean;
  /** Thinking can be switched off. */
  thinkingOff?: boolean;
}

/** The settings that really apply to this model. */
export function supportedOptions(options: AgentOptions, model: AgentModel | undefined): AgentOptions {
  return {
    ...(options.effort && model?.efforts?.some((e) => e.id === options.effort) ? { effort: options.effort } : {}),
    ...(options.fast && model?.fast ? { fast: true } : {}),
    ...(options.thinking === false && model?.thinkingOff ? { thinking: false } : {}),
  };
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

const PICTURE = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;
/** Whether a file is a picture the chat can show. */
export const isPicture = (file: unknown): file is string => typeof file === 'string' && PICTURE.test(file);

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
        ...(event.images ?? before?.images ? { images: event.images ?? before?.images } : {}),
        ...(event.status === 'running' && (event.note ?? before?.note) ? { note: event.note ?? before?.note } : {}),
      };
      return at >= 0 ? items.map((i, n) => (n === at ? next : i)) : [...items, next];
    }
    case 'user':
      return [...items, { kind: 'user', text: event.text, ...(event.images?.length ? { images: event.images } : {}) }];
    case 'turn': {
      const at = items.map((i) => i.kind).lastIndexOf('user');
      return items.map((i, n) => (n === at && i.kind === 'user' ? { ...i, before: event.before } : i));
    }
    case 'answers':
      return [...items, { kind: 'answers', answers: event.answers }];
    case 'notice': {
      // News such as "trying again (2 of 5)" replaces what it said before.
      const last = items[items.length - 1];
      const next: ChatItem = { kind: 'notice', text: event.text };
      return last?.kind === 'notice' ? [...items.slice(0, -1), next] : [...items, next];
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

/**
 * Did this message start a turn? One that never reached the agent is on screen but not in the saved chat, so
 * messages are only counted by the turns they started.
 */
export const startedTurn = (item: ChatItem) => item.kind === 'user' && item.before !== undefined;

/** Everything before the nth message that started a turn (counted from 0), as it was when it was sent. */
export function itemsBeforeMessage(items: ChatItem[], turnIndex: number): ChatItem[] {
  let seen = -1;
  const at = items.findIndex((i) => startedTurn(i) && ++seen === turnIndex);
  return at < 0 ? items : items.slice(0, at);
}

/** Said when a plan is nearly or completely used up, so a stop does not come as a surprise. */
export function limitNotice({ label, usedPercent, resetsAt }: AgentLimit): string {
  const when = resetsAt
    ? new Date(resetsAt).toLocaleString(undefined, {
        ...(resetsAt - Date.now() > 20 * 3600_000 ? { weekday: 'short' } : {}),
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
  const used = usedPercent >= 100 ? `Your ${label} is used up.` : `${Math.round(usedPercent)}% of your ${label} is used.`;
  return when ? `${used} It resets at ${when}.` : used;
}
