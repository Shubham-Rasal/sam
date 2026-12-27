/** Connects the chat panel and Settings to the agents. */
import { ipcMain } from 'electron';

import type { AgentAnswers, AgentEmit, AgentProviderKind, ProviderStatus, TurnOutcome } from '../shared/agent-chat';
import { getWorkspaceByPath } from '../database';
import { computeSpecMetrics } from '../shared/spec-metrics';
import { refreshToolPath } from '../packaged-env';
import { buildAgentInstructions, modeNote } from './agent-instructions';
import {
  normalizeAgentContext,
  type AgentMainContext,
  type AgentMode,
  type PermissionResponse,
} from './agent-provider';
import { getProvider } from './agent-registry';
import { checkProviderStatus } from './agent-status';
import { saveChatImage } from './chat-images';
import { getBridgeState } from './editor-bridge';

type Context = Partial<AgentMainContext> | undefined;

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

function instructionsFor(mode: AgentMode, workspaceFolder: string | null): string {
  const { spec, currentTime, selectedClipIds, aspectRatio, mediaPaths } = getBridgeState();
  const metrics = computeSpecMetrics(spec);
  let projectNotes: string | null = null;
  try {
    projectNotes = workspaceFolder ? getWorkspaceByPath(workspaceFolder)?.context_prompt ?? null : null;
  } catch {
    /* the notes are optional */
  }
  return buildAgentInstructions(mode, {
    workspaceFolder,
    projectNotes,
    currentTime,
    durationSec: metrics.approxDurationSec,
    clipCount: metrics.clipCount,
    selectedIds: selectedClipIds,
    aspectRatio,
    mediaPaths,
  });
}

export function registerAgentIpc(): void {
  ipcMain.handle(
    'agent:send',
    async (
      event,
      params: {
        prompt: string;
        images?: string[];
        sessionId: string;
        workspaceFolder: string | null;
        agentMode: AgentMode;
        agentContext: Context;
      }
    ): Promise<TurnOutcome> => {
      const emit: AgentEmit = (e) => {
        if (!event.sender.isDestroyed()) event.sender.send('agent:event', e);
      };
      const ctx = normalizeAgentContext(params.agentContext);
      const mode: AgentMode = params.agentMode === 'explore' ? 'explore' : 'edit';
      try {
        const { cancelled } = await getProvider(ctx.providerKind).runAgent({
          emit,
          prompt: params.prompt,
          images: params.images ?? [],
          note: modeNote(mode),
          sessionId: params.sessionId,
          workspaceFolder: params.workspaceFolder,
          agentMode: mode,
          instructions: instructionsFor(mode, params.workspaceFolder),
          ctx,
        });
        emit({ type: 'done', cancelled });
        return cancelled ? 'cancelled' : 'done';
      } catch (err) {
        console.error(`[Agent] ${ctx.providerKind} failed:`, err);
        emit({ type: 'error', message: messageOf(err) });
        return 'failed';
      }
    }
  );

  ipcMain.handle('agent:steer', (_e, p: { prompt: string; images?: string[]; agentContext: Context }) =>
    getProvider(normalizeAgentContext(p.agentContext).providerKind).steer(p.prompt, p.images ?? [])
  );

  ipcMain.handle(
    'agent:rewind',
    (
      _e,
      p: { sessionId: string; userIndex: number; before: string; workspaceFolder: string | null; agentContext: Context }
    ) =>
      getProvider(normalizeAgentContext(p.agentContext).providerKind).rewind(
        p.sessionId,
        p.workspaceFolder,
        p.userIndex,
        p.before
      )
  );

  ipcMain.handle('agent:save_image', (_e, p: { data: Uint8Array; type: string; workspaceFolder: string | null }) =>
    saveChatImage(p.data, p.type, p.workspaceFolder)
  );

  ipcMain.handle(
    'agent:answer_question',
    (_e, p: { sessionId: string; questionId: string; answers: AgentAnswers; agentContext: Context }) =>
      getProvider(normalizeAgentContext(p.agentContext).providerKind).answerQuestion(p.sessionId, p.questionId, p.answers)
  );

  ipcMain.handle('agent:cancel', async (_e, ctx: Context) => {
    await getProvider(normalizeAgentContext(ctx).providerKind).cancelAgent();
  });

  ipcMain.handle(
    'agent:permission_response',
    (
      _e,
      p: { sessionId: string; permissionId: string; response: PermissionResponse; agentContext: Context }
    ) =>
      getProvider(normalizeAgentContext(p.agentContext).providerKind).respondToPermission(
        p.sessionId,
        p.permissionId,
        p.response
      )
  );

  ipcMain.handle('agent:models', async (_e, p: { workspaceFolder: string | null; agentContext: Context }) => {
    const ctx = normalizeAgentContext(p.agentContext);
    try {
      return await getProvider(ctx.providerKind).getAvailableModels(ctx, p.workspaceFolder);
    } catch (err) {
      console.error('[Agent] Could not list models:', messageOf(err));
      return [];
    }
  });

  ipcMain.handle('agent:fetch_history', (_e, p: { workspaceFolder: string | null; agentContext: Context }) =>
    getProvider(normalizeAgentContext(p.agentContext).providerKind).fetchSessionHistory(p.workspaceFolder)
  );

  ipcMain.handle('agent:list_sessions', (_e, p: { workspaceFolder: string | null; agentContext: Context }) =>
    getProvider(normalizeAgentContext(p.agentContext).providerKind).listWorkspaceSessions(p.workspaceFolder)
  );

  ipcMain.handle(
    'agent:load_session',
    (_e, p: { sessionId: string; workspaceFolder: string | null; agentContext: Context }) =>
      getProvider(normalizeAgentContext(p.agentContext).providerKind).loadSession(p.sessionId, p.workspaceFolder)
  );

  ipcMain.handle(
    'agent:statuses',
    async (_e, p: { agentContext: Context; refresh?: boolean }): Promise<ProviderStatus[]> => {
      const ctx = normalizeAgentContext(p.agentContext);
      if (p.refresh) await refreshToolPath();
      const kinds: AgentProviderKind[] = ['claude', 'codex'];
      return Promise.all(kinds.map((kind) => checkProviderStatus(kind, ctx)));
    }
  );
}
