import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { patchGlobalSettings, readGlobalSettings } from '../../settings/global-settings';
import { AgentChatProvider, useAgentChat, type ChatReview } from '../useAgentChat';

const review: ChatReview = { comments: [], remove: vi.fn(), clear: vi.fn(), open: vi.fn(), show: vi.fn() };
let chat: ReturnType<typeof useAgentChat>;

function Probe() {
  chat = useAgentChat();
  return <output>{`${chat.provider}/${chat.model}/${chat.models?.length ?? 'loading'}`}</output>;
}

beforeEach(() => {
  localStorage.clear();
  patchGlobalSettings({ agentProvider: 'codex', agentChosen: true, agentModels: { codex: 'gpt', claude: 'sonnet' } });
  Object.assign(window, {
    electronAPI: {
      agent: {
        getStatuses: vi.fn(async () => ['claude', 'codex'].map((kind) => ({ kind, state: 'ready' }))),
        getModels: vi.fn(async (_folder: unknown, ctx: { providerKind: string }) =>
          ctx.providerKind === 'codex' ? [{ id: 'gpt', label: 'GPT' }] : [{ id: 'sonnet', label: 'Sonnet' }]
        ),
      },
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(window, 'electronAPI');
});

it('keeps the saved model of an agent when switching to it', async () => {
  render(
    <AgentChatProvider workspaceFolder={null} agentMode="edit" review={review}>
      <Probe />
    </AgentChatProvider>
  );
  await waitFor(() => expect(screen.getByText('codex/gpt/1')).toBeInTheDocument());
  act(() => chat.chooseProvider('claude'));
  await waitFor(() => expect(screen.getByText('claude/sonnet/1')).toBeInTheDocument());
  expect(readGlobalSettings().agentModels).toMatchObject({ codex: 'gpt', claude: 'sonnet' });
});
