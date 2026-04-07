/**
 * Claude Code agent via @anthropic-ai/claude-agent-sdk (uses installed `claude` CLI).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  query,
  type Options,
  type PermissionResult,
  type PermissionUpdate,
  type SDKMessage,
} from '@anthropic-ai/claude-agent-sdk';

import type { AgentMainContext, AgentProvider, ChatMessage, RunAgentParams, SessionSummary } from './agent-provider';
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

const SAM_BRIDGE_MCP_URL = 'http://127.0.0.1:7824/mcp';

const DEFAULT_MODELS = ['claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5'];

let currentUiSessionId: string | null = null;

type QueryHandle = AsyncIterable<SDKMessage> & {
  interrupt: () => Promise<void>;
  close: () => void;
};

let activeQuery: QueryHandle | null = null;

const pendingPermission = new Map<
  string,
  {
    resolve: (r: PermissionResult) => void;
    toolInput: Record<string, unknown>;
    options: Parameters<NonNullable<Options['canUseTool']>>[2];
  }
>();

function log(msg: string, ...args: unknown[]) {
  console.log(`[ClaudeAgent] ${msg}`, ...args);
}

function modelPath(workspaceFolder: string | null): string | null {
  const base = workspaceFolder?.trim();
  if (!base) return null;
  return path.join(base, '.sam', 'claude-model.txt');
}

async function readModel(ctx: AgentMainContext, workspaceFolder: string | null): Promise<string> {
  if (ctx.defaultModelId.trim()) return ctx.defaultModelId.trim();
  const p = modelPath(workspaceFolder);
  if (!p) return DEFAULT_MODELS[1]!;
  try {
    const t = (await fs.readFile(p, 'utf-8')).trim();
    return t || DEFAULT_MODELS[1]!;
  } catch {
    return DEFAULT_MODELS[1]!;
  }
}

async function writeModel(workspaceFolder: string | null, model: string): Promise<void> {
  const p = modelPath(workspaceFolder);
  if (!p) return;
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, model, 'utf-8');
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function handleStreamEventMessage(msg: SDKMessage, send: RunAgentParams['send']): void {
  if (msg.type !== 'stream_event') return;
  const ev = (msg as { event?: unknown }).event;
  if (!isRecord(ev)) return;

  if (ev.type === 'content_block_delta' && isRecord(ev.delta)) {
    const d = ev.delta;
    if (d.type === 'text_delta' && typeof d.text === 'string' && d.text.length > 0) {
      send('agent:stream:delta', { kind: 'text', delta: d.text });
    }
    if (d.type === 'thinking_delta') {
      const thinking =
        typeof d.thinking === 'string'
          ? d.thinking
          : typeof (d as { text?: string }).text === 'string'
            ? (d as { text: string }).text
            : '';
      if (thinking.length > 0) {
        send('agent:stream:delta', { kind: 'reasoning', delta: thinking });
      }
    }
  }

  if (ev.type === 'content_block_start' && isRecord(ev.content_block)) {
    const block = ev.content_block;
    if (block.type === 'tool_use' && typeof block.name === 'string') {
      const input =
        typeof block.input === 'object' && block.input !== null
          ? (block.input as Record<string, unknown>)
          : {};
      send('agent:tool', {
        tool: block.name,
        status: 'running',
        title: block.name,
        input,
      });
    }
  }
}

export async function runClaudeAgent(params: RunAgentParams): Promise<void> {
  const { send, prompt, sessionId, workspaceFolder, agentMode = 'edit', studioContext, ctx } = params;
  const cwd = workspaceFolder || process.cwd();
  const binaryPath = ctx.claudeBinaryPath.trim() || 'claude';
  const model = (await readModel(ctx, workspaceFolder)).trim() || DEFAULT_MODELS[1]!;

  if (sessionId) currentUiSessionId = sessionId;

  let fullPrompt = prompt;
  if (agentMode === 'studio' && studioContext != null) {
    try {
      fullPrompt = `## Studio workspace (JSON)\n\`\`\`json\n${JSON.stringify(studioContext)}\n\`\`\`\n\nUser message:\n${prompt}`;
    } catch {
      fullPrompt = `## Studio workspace\n${String(studioContext)}\n\nUser message:\n${prompt}`;
    }
  }

  const resumeId = sessionId ? await getResumeId(workspaceFolder, sessionId) : undefined;

  let accumulatedText = '';
  let accumulatedReasoning = '';

  const canUseTool: NonNullable<Options['canUseTool']> = async (toolName, input, options) => {
    const permissionId = options.toolUseID;
    return new Promise<PermissionResult>((resolve) => {
      pendingPermission.set(permissionId, { resolve, toolInput: input, options });
      send('agent:permission_pending', {
        permissionId,
        sessionId: sessionId || '',
        title: options.title ?? options.displayName ?? toolName,
        type: 'tool',
        metadata: {
          toolName,
          input,
          ...(options.decisionReason ? { decisionReason: options.decisionReason } : {}),
        },
        promptBody:
          options.title ??
          options.description ??
          `${toolName}: ${JSON.stringify(input).slice(0, 500)}`,
      });
    });
  };

  const permissionMode =
    agentMode === 'explore' || agentMode === 'studio' ? 'plan' : 'bypassPermissions';

  const q = query({
    prompt: fullPrompt,
    options: {
      cwd,
      pathToClaudeCodeExecutable: binaryPath,
      model,
      ...(resumeId ? { resume: resumeId } : {}),
      includePartialMessages: true,
      env: process.env,
      canUseTool,
      permissionMode,
      ...(permissionMode === 'bypassPermissions' ? { allowDangerouslySkipPermissions: true } : {}),
      mcpServers: {
        sam: { type: 'http', url: SAM_BRIDGE_MCP_URL },
      },
    },
  }) as QueryHandle;

  activeQuery = q;

  let sdkSessionId: string | undefined;

  try {
    for await (const msg of q) {
      if (typeof (msg as { session_id?: string }).session_id === 'string') {
        sdkSessionId = (msg as { session_id: string }).session_id;
      }

      handleStreamEventMessage(msg, send);

      if (msg.type === 'stream_event') {
        const ev = (msg as { event?: unknown }).event;
        if (isRecord(ev) && ev.type === 'content_block_delta' && isRecord(ev.delta)) {
          const d = ev.delta;
          if (d.type === 'text_delta' && typeof d.text === 'string') {
            accumulatedText += d.text;
          }
          if (d.type === 'thinking_delta') {
            const th =
              typeof d.thinking === 'string'
                ? d.thinking
                : typeof (d as { text?: string }).text === 'string'
                  ? (d as { text: string }).text
                  : '';
            accumulatedReasoning += th;
          }
        }
      }

      if (msg.type === 'result' && msg.subtype !== 'success') {
        const errText =
          'errors' in msg && Array.isArray((msg as { errors?: string[] }).errors)
            ? (msg as { errors: string[] }).errors.join('; ')
            : 'Claude error';
        send('agent:stream:error', { error: errText });
        return;
      }
    }

    if (sessionId && sdkSessionId) {
      await setResumeId(workspaceFolder, sessionId, sdkSessionId);
    }

    if (sessionId && workspaceFolder) {
      const title = prompt.slice(0, 80).trim() || 'Chat';
      await upsertThread(workspaceFolder, 'claude', sessionId, title);
      const assistantOut = [accumulatedReasoning && `(thought)\n${accumulatedReasoning}\n\n`, accumulatedText]
        .filter(Boolean)
        .join('');
      if (assistantOut.trim()) {
        await appendUserAndAssistant(workspaceFolder, sessionId, prompt, assistantOut.trim());
      }
    }

    send('agent:stream:done', { cancelled: false });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    send('agent:stream:error', { error: message });
    throw err;
  } finally {
    activeQuery = null;
    pendingPermission.clear();
  }
}

async function cancelClaudeAgent(): Promise<void> {
  if (activeQuery) {
    try {
      await activeQuery.interrupt();
    } catch {
      /* ignore */
    }
    try {
      activeQuery.close();
    } catch {
      /* ignore */
    }
    activeQuery = null;
  }
}

export async function respondToClaudePermission(
  _sessionId: string,
  permissionId: string,
  response: 'once' | 'always' | 'reject'
): Promise<void> {
  const p = pendingPermission.get(permissionId);
  if (!p) {
    log('No pending permission for', permissionId);
    return;
  }
  pendingPermission.delete(permissionId);
  const { resolve, toolInput, options } = p;

  if (response === 'reject') {
    resolve({
      behavior: 'deny',
      message: 'User declined tool execution.',
    });
    return;
  }

  const suggestions = options.suggestions as PermissionUpdate[] | undefined;

  if (response === 'always' && suggestions && suggestions.length > 0) {
    resolve({
      behavior: 'allow',
      updatedInput: toolInput,
      updatedPermissions: suggestions,
    });
    return;
  }

  resolve({
    behavior: 'allow',
    updatedInput: toolInput,
  });
}

export const claudeProvider: AgentProvider = {
  kind: 'claude',

  async fetchSessionHistory(workspaceFolder) {
    const data = await loadSessionsFile(workspaceFolder);
    const threads = data.threads.filter((t) => t.provider === 'claude');
    if (threads.length === 0) {
      const id = newUiSessionId();
      currentUiSessionId = id;
      await upsertThread(workspaceFolder, 'claude', id, 'New chat');
      return { sessionId: id, messages: [] };
    }
    const top = threads[0]!;
    currentUiSessionId = top.id;
    const stored = await getStoredMessages(workspaceFolder, top.id);
    return { sessionId: top.id, messages: stored ?? [] };
  },

  async listWorkspaceSessions(workspaceFolder) {
    return listThreadsForProvider(workspaceFolder, 'claude');
  },

  async loadSession(sessionId, workspaceFolder) {
    const list = await listThreadsForProvider(workspaceFolder, 'claude');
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

  runAgent: runClaudeAgent,

  cancelAgent: cancelClaudeAgent,

  respondToPermission: respondToClaudePermission,

  async getAvailableModels() {
    return [...DEFAULT_MODELS];
  },

  getCurrentModel: (ctx) => readModel(ctx, null),

  async setModel(modelId: string, _ctx: AgentMainContext) {
    await writeModel(null, modelId);
  },
};
