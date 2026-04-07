/**
 * Local JSON persistence for Codex / Claude agent sessions when the backend
 * has no session list API. One file per workspace: `.sam/agent-sessions.json`.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

import type { ChatMessage, ProviderKind, SessionSummary } from './agent-provider';

const FILE = 'agent-sessions.json';

export interface AgentSessionsFile {
  version: 1;
  /** Per logical UI session id → provider-native session id (resume token). */
  resumeByUiSession: Record<string, string>;
  /** Thread list for sidebar (synthetic ids). */
  threads: Array<{
    id: string;
    title: string;
    updatedAt: number;
    provider: ProviderKind;
  }>;
  /** Optional message history keyed by UI session id. */
  messagesByUiSession?: Record<string, ChatMessage[]>;
}

function sessionsPath(workspaceFolder: string | null): string | null {
  const base = workspaceFolder?.trim();
  if (!base) return null;
  return path.join(base, '.sam', FILE);
}

async function readFileParsed(p: string): Promise<AgentSessionsFile | null> {
  try {
    const raw = await fs.readFile(p, 'utf-8');
    const o = JSON.parse(raw) as Partial<AgentSessionsFile>;
    if (o.version !== 1) return null;
    return {
      version: 1,
      resumeByUiSession: typeof o.resumeByUiSession === 'object' && o.resumeByUiSession
        ? o.resumeByUiSession
        : {},
      threads: Array.isArray(o.threads) ? o.threads : [],
      messagesByUiSession:
        typeof o.messagesByUiSession === 'object' && o.messagesByUiSession
          ? o.messagesByUiSession
          : {},
    };
  } catch {
    return null;
  }
}

async function writeFileAtomic(p: string, data: AgentSessionsFile): Promise<void> {
  await fs.mkdir(path.dirname(p), { recursive: true });
  const tmp = `${p}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tmp, p);
}

export async function loadSessionsFile(workspaceFolder: string | null): Promise<AgentSessionsFile> {
  const p = sessionsPath(workspaceFolder);
  if (!p) {
    return { version: 1, resumeByUiSession: {}, threads: [], messagesByUiSession: {} };
  }
  const parsed = await readFileParsed(p);
  return (
    parsed ?? {
      version: 1,
      resumeByUiSession: {},
      threads: [],
      messagesByUiSession: {},
    }
  );
}

export async function saveSessionsFile(
  workspaceFolder: string | null,
  data: AgentSessionsFile
): Promise<void> {
  const p = sessionsPath(workspaceFolder);
  if (!p) return;
  await writeFileAtomic(p, data);
}

export function newUiSessionId(): string {
  return `sam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function upsertThread(
  workspaceFolder: string | null,
  provider: ProviderKind,
  uiSessionId: string,
  title: string
): Promise<void> {
  const data = await loadSessionsFile(workspaceFolder);
  const now = Date.now();
  const others = data.threads.filter((t) => t.id !== uiSessionId);
  data.threads = [{ id: uiSessionId, title, updatedAt: now, provider }, ...others].slice(0, 50);
  await saveSessionsFile(workspaceFolder, data);
}

export async function listThreadsForProvider(
  workspaceFolder: string | null,
  provider: ProviderKind
): Promise<SessionSummary[]> {
  const data = await loadSessionsFile(workspaceFolder);
  return data.threads
    .filter((t) => t.provider === provider)
    .map((t) => ({ id: t.id, title: t.title, updatedAt: t.updatedAt }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getResumeId(
  workspaceFolder: string | null,
  uiSessionId: string
): Promise<string | undefined> {
  const data = await loadSessionsFile(workspaceFolder);
  return data.resumeByUiSession[uiSessionId];
}

export async function setResumeId(
  workspaceFolder: string | null,
  uiSessionId: string,
  resumeId: string
): Promise<void> {
  const data = await loadSessionsFile(workspaceFolder);
  data.resumeByUiSession[uiSessionId] = resumeId;
  await saveSessionsFile(workspaceFolder, data);
}

export async function getStoredMessages(
  workspaceFolder: string | null,
  uiSessionId: string
): Promise<ChatMessage[] | undefined> {
  const data = await loadSessionsFile(workspaceFolder);
  return data.messagesByUiSession?.[uiSessionId];
}

export async function appendUserAndAssistant(
  workspaceFolder: string | null,
  uiSessionId: string,
  userText: string,
  assistantText: string
): Promise<void> {
  const data = await loadSessionsFile(workspaceFolder);
  if (!data.messagesByUiSession) data.messagesByUiSession = {};
  const prev = data.messagesByUiSession[uiSessionId] ?? [];
  data.messagesByUiSession[uiSessionId] = [
    ...prev,
    { role: 'user', text: userText },
    { role: 'assistant', text: assistantText },
  ];
  await saveSessionsFile(workspaceFolder, data);
}
