/**
 * Shared agent provider contract for OpenCode, Codex CLI, and Claude Code (SDK).
 * Main process routes IPC to the implementation selected via {@link AgentMainContext}.
 */

import type { AgentProviderKind } from '../settings/types';

export type ProviderKind = AgentProviderKind;

export type AgentMode = 'explore' | 'edit' | 'studio';

export interface SessionSummary {
  id: string;
  title: string;
  updatedAt: number;
}

/** Chat line persisted / shown in the sidebar (aligned with OpenCode history shape). */
export interface ChatMessage {
  role: 'user' | 'assistant' | 'tool';
  text: string;
  toolName?: string;
  toolStatus?: 'completed' | 'error';
  toolInput?: Record<string, unknown>;
  toolOutput?: string;
  toolError?: string;
}

export interface ProviderStatus {
  kind: ProviderKind;
  installed: boolean;
  version: string | null;
  authenticated: boolean | null;
  message?: string;
}

export type SendToRenderer = (channel: string, data: unknown) => void;

/** Passed from renderer on every agent IPC so main does not need its own settings store. */
export interface AgentMainContext {
  providerKind: ProviderKind;
  /** Default `claude` on PATH. */
  claudeBinaryPath: string;
  /** Default `codex` on PATH. */
  codexBinaryPath: string;
  /** Provider-specific default model id (OpenCode id or slug for Codex/Claude). */
  defaultModelId: string;
}

export function defaultAgentMainContext(): AgentMainContext {
  return {
    providerKind: 'opencode',
    claudeBinaryPath: 'claude',
    codexBinaryPath: 'codex',
    defaultModelId: '',
  };
}

export function normalizeProviderKind(value: unknown): ProviderKind {
  if (value === 'codex' || value === 'claude' || value === 'opencode') return value;
  return 'opencode';
}

export interface RunAgentParams {
  send: SendToRenderer;
  prompt: string;
  sessionId: string;
  workspaceFolder: string | null;
  agentMode?: AgentMode;
  studioContext?: unknown;
  /** Resolved default model for Codex/Claude (from global settings). */
  modelId?: string;
  ctx: AgentMainContext;
}

export interface AgentProvider {
  readonly kind: ProviderKind;

  fetchSessionHistory(
    workspaceFolder: string | null,
    ctx: AgentMainContext
  ): Promise<{ sessionId: string; messages: ChatMessage[] }>;

  listWorkspaceSessions(workspaceFolder: string | null, ctx: AgentMainContext): Promise<SessionSummary[]>;

  loadSession(
    sessionId: string,
    workspaceFolder: string | null,
    ctx: AgentMainContext
  ): Promise<{ sessionId: string; messages: ChatMessage[] }>;

  newSession(sessionId: string): void;
  getCurrentSessionId(): string | null;

  runAgent(params: RunAgentParams): Promise<void>;
  cancelAgent(): Promise<void>;

  respondToPermission(
    sessionId: string,
    permissionId: string,
    response: 'once' | 'always' | 'reject'
  ): Promise<void>;

  getAvailableModels(ctx: AgentMainContext): Promise<string[]>;
  getCurrentModel(ctx: AgentMainContext): Promise<string>;
  setModel(modelId: string, ctx: AgentMainContext): Promise<void>;
}
