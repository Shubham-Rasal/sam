/** What every agent (Claude Code, Codex, OpenCode) must be able to do. The main process picks one per request. */
import type {
  AgentEmit,
  AgentHistory,
  AgentModel,
  AgentProviderKind,
  AgentSessionSummary,
} from '../shared/agent-chat';

export type ProviderKind = AgentProviderKind;
/** `explore` may look but not change anything; `edit` may change the timeline. */
export type AgentMode = 'explore' | 'edit';

/** The person's agent settings, sent with every request so the main process keeps no copy. */
export interface AgentMainContext {
  providerKind: ProviderKind;
  /** A command on PATH, or a full path. */
  claudeBinaryPath: string;
  codexBinaryPath: string;
  /** Empty means the agent's own default. */
  modelId: string;
}

export function normalizeAgentContext(value: Partial<AgentMainContext> | undefined): AgentMainContext {
  const kind = value?.providerKind;
  return {
    providerKind: kind === 'codex' || kind === 'claude' ? kind : 'opencode',
    claudeBinaryPath: value?.claudeBinaryPath?.trim() || 'claude',
    codexBinaryPath: value?.codexBinaryPath?.trim() || 'codex',
    modelId: value?.modelId?.trim() ?? '',
  };
}

export interface RunAgentParams {
  emit: AgentEmit;
  prompt: string;
  /** Empty for a new chat; the provider reports the id it gave it with a `session` event. */
  sessionId: string;
  workspaceFolder: string | null;
  agentMode: AgentMode;
  /** What SAM tells the agent about itself and the open project. */
  instructions: string;
  ctx: AgentMainContext;
}

export interface AgentProvider {
  readonly kind: ProviderKind;
  /** Resolves when the turn is over and rejects if it failed. `done` and `error` events are the caller's job. */
  runAgent(params: RunAgentParams): Promise<{ cancelled: boolean }>;
  cancelAgent(): Promise<void>;
  respondToPermission(sessionId: string, permissionId: string, response: PermissionResponse): Promise<void>;
  /** The latest chat for this project, or an empty one. */
  fetchSessionHistory(workspaceFolder: string | null): Promise<AgentHistory>;
  listWorkspaceSessions(workspaceFolder: string | null): Promise<AgentSessionSummary[]>;
  loadSession(sessionId: string, workspaceFolder: string | null): Promise<AgentHistory>;
  getAvailableModels(ctx: AgentMainContext, workspaceFolder: string | null): Promise<AgentModel[]>;
}

export type PermissionResponse = 'once' | 'always' | 'reject';
