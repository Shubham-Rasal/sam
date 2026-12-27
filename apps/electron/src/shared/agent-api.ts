/** `window.electronAPI.agent`, as the preload script provides it and the editor uses it. */
import type { AgentMainContext, AgentMode, PermissionResponse } from '../services/agent-provider';
import type {
  AgentAnswers,
  AgentEvent,
  AgentHistory,
  AgentModel,
  AgentSessionSummary,
  ProviderStatus,
  TurnOutcome,
} from './agent-chat';

export interface AgentChatApi {
  /** Resolves when the turn is over. What happens in between arrives through `onEvent`. */
  send(params: {
    prompt: string;
    /** Full paths of pictures to look at with it. */
    images?: string[];
    /** Empty starts a new chat. */
    sessionId: string;
    workspaceFolder: string | null;
    agentMode: AgentMode;
    agentContext: AgentMainContext;
  }): Promise<TurnOutcome>;
  /** Hands a message to the agent while it works. False when it came too late, or the agent cannot do that. */
  steer(params: { prompt: string; images?: string[]; agentContext: AgentMainContext }): Promise<boolean>;
  /** Takes a chat back to just before one of the person's messages and returns what is left of it. */
  rewind(params: {
    sessionId: string;
    /** Which turn of the chat the message started, counted from 0. */
    turnIndex: number;
    before: string;
    workspaceFolder: string | null;
    agentContext: AgentMainContext;
  }): Promise<AgentHistory>;
  /** Keeps a pasted picture with the project and returns its path. */
  saveImage(data: Uint8Array, type: string, workspaceFolder: string | null): Promise<string>;
  answerQuestion(params: {
    sessionId: string;
    questionId: string;
    answers: AgentAnswers;
    agentContext: AgentMainContext;
  }): Promise<void>;
  cancel(ctx: AgentMainContext): Promise<void>;
  onEvent(callback: (event: AgentEvent) => void): () => void;
  permissionResponse(params: {
    sessionId: string;
    permissionId: string;
    response: PermissionResponse;
    agentContext: AgentMainContext;
  }): Promise<void>;
  getModels(workspaceFolder: string | null, ctx: AgentMainContext): Promise<AgentModel[]>;
  fetchHistory(workspaceFolder: string | null, ctx: AgentMainContext): Promise<AgentHistory>;
  listSessions(workspaceFolder: string | null, ctx: AgentMainContext): Promise<AgentSessionSummary[]>;
  loadSession(sessionId: string, workspaceFolder: string | null, ctx: AgentMainContext): Promise<AgentHistory>;
  /** Install and sign-in state of every agent. `refresh` looks for newly installed commands first. */
  getStatuses(ctx: AgentMainContext, refresh?: boolean): Promise<ProviderStatus[]>;
}
