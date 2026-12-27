/**
 * Chats with Codex and Claude Code, kept per project in `.sam/agent-sessions.json`.
 * Each chat remembers the agent's own session id, so it can be continued.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

import { itemsBeforeMessage, readStoredItems, type AgentHistory, type AgentSessionSummary, type ChatItem } from '../shared/agent-chat';
import { messageTitle } from '../shared/timed-comments';
import type { ProviderKind } from './agent-provider';

const MAX_CHATS = 50;

interface SessionsFile {
  version: 1;
  resumeByUiSession: Record<string, string>;
  threads: Array<{ id: string; title: string; updatedAt: number; provider: ProviderKind }>;
  messagesByUiSession: Record<string, unknown[]>;
  /** Never saved. The file exists but could not be read, so these chats are not in it. */
  unreadable?: true;
}

const emptyFile = (): SessionsFile => ({ version: 1, resumeByUiSession: {}, threads: [], messagesByUiSession: {} });

function filePath(workspaceFolder: string | null): string | null {
  const base = workspaceFolder?.trim();
  return base ? path.join(base, '.sam', 'agent-sessions.json') : null;
}

async function read(workspaceFolder: string | null): Promise<SessionsFile> {
  const file = filePath(workspaceFolder);
  if (!file) return emptyFile();
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf-8')) as Partial<SessionsFile>;
    if (parsed.version === 1) return { ...emptyFile(), ...parsed, version: 1 };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return emptyFile();
  }
  return { ...emptyFile(), unreadable: true };
}

/** One change at a time: two at once would each write back a file without the other's change. */
let writing: Promise<unknown> = Promise.resolve();
function update(workspaceFolder: string | null, change: (data: SessionsFile) => void): Promise<void> {
  const file = filePath(workspaceFolder);
  if (!file) return Promise.resolve();
  const next = writing.then(async () => {
    const data = await read(workspaceFolder);
    if (data.unreadable) {
      // Damaged, or from a newer SAM: keep a copy, because the write below replaces it.
      await fs.copyFile(file, file.replace(/\.json$/, `.${Date.now()}.bak.json`));
      delete data.unreadable;
    }
    change(data);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
    await fs.rename(tmp, file);
  });
  writing = next.catch((err) => console.error('[Agent] Could not save the chat:', err));
  return next;
}

export function newSessionId(): string {
  return `sam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Where the agent itself keeps this chat, and how far into it the chat goes. */
export interface ResumePoint {
  /** The agent's own session id. */
  id: string;
  /** Its last step. Chats from older versions of SAM do not have it. */
  at?: string;
  /** The person went back: everything after `at` must be forgotten. */
  rewound?: boolean;
}

/** Written as `session`, `session@step`, or `session@step!` after going back. */
export function writeResumePoint({ id, at, rewound }: ResumePoint): string {
  return at ? `${id}@${at}${rewound ? '!' : ''}` : id;
}

export function readResumePoint(text: string | undefined): ResumePoint | undefined {
  if (!text) return undefined;
  const [id = '', rest = ''] = text.split('@');
  const at = rest.replace(/!$/, '');
  return { id, ...(at ? { at } : {}), ...(rest.endsWith('!') ? { rewound: true } : {}) };
}

export async function getResumePoint(workspaceFolder: string | null, id: string): Promise<ResumePoint | undefined> {
  return readResumePoint((await read(workspaceFolder)).resumeByUiSession[id]);
}

/** Cuts a chat off just before the message that started the nth turn. `before` is where the agent has to go back to. */
export async function rewindChat(
  workspaceFolder: string | null,
  id: string,
  turnIndex: number,
  before: string
): Promise<AgentHistory> {
  await update(workspaceFolder, (data) => {
    data.messagesByUiSession[id] = itemsBeforeMessage(readStoredItems(data.messagesByUiSession[id]), turnIndex);
    const point = readResumePoint(before);
    if (point) data.resumeByUiSession[id] = writeResumePoint({ ...point, rewound: true });
    else delete data.resumeByUiSession[id];
  });
  return loadChat(workspaceFolder, id);
}

/** Adds a finished turn to a chat. The first message becomes its title. */
export function saveTurn(
  workspaceFolder: string | null,
  provider: ProviderKind,
  id: string,
  items: ChatItem[],
  resume: ResumePoint | undefined
): Promise<void> {
  return update(workspaceFolder, (data) => {
    const first = items.find((i) => i.kind === 'user') as { text: string } | undefined;
    const known = data.threads.find((t) => t.id === id);
    const hasMessages = (data.messagesByUiSession[id]?.length ?? 0) > 0;
    const title = (hasMessages && known?.title) || messageTitle(first?.text ?? '') || 'Chat';
    const threads = [{ id, title, updatedAt: Date.now(), provider }, ...data.threads.filter((t) => t.id !== id)];
    data.threads = threads.slice(0, MAX_CHATS);
    data.messagesByUiSession[id] = [...(data.messagesByUiSession[id] ?? []), ...items];
    if (resume) data.resumeByUiSession[id] = writeResumePoint(resume);
    for (const { id: old } of threads.slice(MAX_CHATS)) {
      delete data.messagesByUiSession[old];
      delete data.resumeByUiSession[old];
    }
  });
}

export async function listChats(workspaceFolder: string | null, provider: ProviderKind): Promise<AgentSessionSummary[]> {
  const data = await read(workspaceFolder);
  return data.threads
    .filter((t) => t.provider === provider && (data.messagesByUiSession[t.id]?.length ?? 0) > 0)
    .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadChat(workspaceFolder: string | null, id: string): Promise<AgentHistory> {
  const data = await read(workspaceFolder);
  if (!data.threads.some((t) => t.id === id)) throw new Error('This chat is no longer in the project.');
  return { sessionId: id, items: readStoredItems(data.messagesByUiSession[id]) };
}

export async function latestChat(workspaceFolder: string | null, provider: ProviderKind): Promise<AgentHistory> {
  const [top] = await listChats(workspaceFolder, provider);
  return top ? loadChat(workspaceFolder, top.id) : { sessionId: '', items: [] };
}
