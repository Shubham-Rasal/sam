/**
 * OpenAI Codex CLI agent — streams `codex exec` stdout into the shared agent IPC channels.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

import type { AgentMainContext, AgentProvider, RunAgentParams, SessionSummary } from './agent-provider';
import {
  appendUserAndAssistant,
  getStoredMessages,
  listThreadsForProvider,
  loadSessionsFile,
  newUiSessionId,
  upsertThread,
} from './agent-session-store';

const DEFAULT_MODELS = ['o4-mini', 'o3', 'o3-mini'];

let currentUiSessionId: string | null = null;
let activeChild: ReturnType<typeof spawn> | null = null;

function log(msg: string, ...args: unknown[]) {
  console.log(`[CodexAgent] ${msg}`, ...args);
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
  const { send, prompt, sessionId, workspaceFolder, agentMode = 'edit', studioContext, ctx } = params;
  const cwd = workspaceFolder || process.cwd();
  const binaryPath = ctx.codexBinaryPath.trim() || 'codex';
  const model = (await readModel(ctx, workspaceFolder)).trim() || DEFAULT_MODELS[0]!;

  if (sessionId) currentUiSessionId = sessionId;

  let fullPrompt = prompt;
  if (agentMode === 'studio' && studioContext != null) {
    try {
      fullPrompt = `## Studio workspace (JSON)\n\`\`\`json\n${JSON.stringify(studioContext)}\n\`\`\`\n\nUser message:\n${prompt}`;
    } catch {
      fullPrompt = `## Studio workspace\n${String(studioContext)}\n\nUser message:\n${prompt}`;
    }
  }

  const shell = process.platform === 'win32';
  /** Codex CLI flags vary by version; model is passed via env for compatibility. */
  const args = ['exec'];

  let out = '';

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

    child.stdin?.write(fullPrompt, 'utf-8');
    child.stdin?.end();

    child.stdout?.on('data', (chunk: Buffer | string) => {
      const s = chunk.toString();
      out += s;
      send('agent:stream:delta', { kind: 'text', delta: s });
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      const s = chunk.toString();
      if (s.trim()) {
        send('agent:stream:delta', { kind: 'text', delta: `\n${s}` });
      }
    });

    child.on('error', (err) => {
      activeChild = null;
      reject(err);
    });

    child.on('close', (code) => {
      activeChild = null;
      if (code !== 0 && code !== null) {
        send('agent:stream:error', { error: `Codex exited with code ${code}` });
        reject(new Error(`Codex exited with code ${code}`));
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

  if (sessionId && workspaceFolder) {
    const title = prompt.slice(0, 80).trim() || 'Chat';
    await upsertThread(workspaceFolder, 'codex', sessionId, title);
    if (out.trim()) {
      await appendUserAndAssistant(workspaceFolder, sessionId, prompt, out.trim());
    }
  }

  send('agent:stream:done', { cancelled: false });
}

async function cancelCodexAgent(): Promise<void> {
  if (activeChild && !activeChild.killed) {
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
