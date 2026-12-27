/** What every agent (Claude Code, Codex) must be able to do. The main process picks one per request. */
import type {
  AgentAnswers,
  AgentEmit,
  AgentHistory,
  AgentModel,
  AgentOptions,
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
  /** Another `CODEX_HOME`, for a second account. Empty means the usual one. */
  codexHomePath: string;
  /** Empty means the agent's own default. */
  modelId: string;
  /** Only what the chosen model supports. */
  options: AgentOptions;
}

export function normalizeAgentContext(value: Partial<AgentMainContext> | undefined): AgentMainContext {
  return {
    providerKind: value?.providerKind === 'codex' ? 'codex' : 'claude',
    claudeBinaryPath: value?.claudeBinaryPath?.trim() || 'claude',
    codexBinaryPath: value?.codexBinaryPath?.trim() || 'codex',
    codexHomePath: value?.codexHomePath?.trim() ?? '',
    modelId: value?.modelId?.trim() ?? '',
    options: value?.options ?? {},
  };
}

export interface RunAgentParams {
  emit: AgentEmit;
  prompt: string;
  /** Said to the agent together with the message, but not shown in the chat. Can be empty. */
  note: string;
  /** Full paths of pictures that go with it. */
  images: string[];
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
  /** Adds a message to the turn in progress. False when there is none, or it is about to end. */
  steer(prompt: string, images: string[]): Promise<boolean>;
  /** Makes the agent forget a message and everything after it. `before` came with that message's `turn` event. */
  rewind(sessionId: string, workspaceFolder: string | null, turnIndex: number, before: string): Promise<AgentHistory>;
  answerQuestion(sessionId: string, questionId: string, answers: AgentAnswers): Promise<void>;
  respondToPermission(sessionId: string, permissionId: string, response: PermissionResponse): Promise<void>;
  /** The latest chat for this project, or an empty one. */
  fetchSessionHistory(workspaceFolder: string | null): Promise<AgentHistory>;
  listWorkspaceSessions(workspaceFolder: string | null): Promise<AgentSessionSummary[]>;
  loadSession(sessionId: string, workspaceFolder: string | null): Promise<AgentHistory>;
  getAvailableModels(ctx: AgentMainContext, workspaceFolder: string | null): Promise<AgentModel[]>;
}

export type PermissionResponse = 'once' | 'always' | 'reject';
