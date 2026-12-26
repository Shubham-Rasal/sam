/** `window.electronAPI.agent`, as the preload script provides it and the editor uses it. */
import type { AgentMainContext, AgentMode, PermissionResponse } from '../services/agent-provider';
import type { AgentEvent, AgentHistory, AgentModel, AgentSessionSummary, ProviderStatus } from './agent-chat';

export interface AgentChatApi {
  /** Resolves when the turn is over. What happens in between arrives through `onEvent`. */
  send(params: {
    prompt: string;
    /** Empty starts a new chat. */
    sessionId: string;
    workspaceFolder: string | null;
    agentMode: AgentMode;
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
