import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { patchGlobalSettings, readGlobalSettings } from '../../settings/global-settings';
import { GLOBAL_SETTINGS_STORAGE_KEY } from '../../settings/types';
import { SettingsModal } from '../SettingsModal';
import { AgentChatProvider, useAgentChat, type ChatReview, type ChatTimeline } from '../useAgentChat';

// A busy machine can need longer than the usual second.
const PATIENT = { timeout: 10_000 };
vi.setConfig({ testTimeout: 20_000 });

const review: ChatReview = { comments: [], remove: vi.fn(), clear: vi.fn(), putBack: vi.fn(), open: vi.fn(), show: vi.fn() };
const timeline: ChatTimeline = { get: () => ({}) as ReturnType<ChatTimeline['get']>, subscribe: () => () => undefined, loaded: () => true, restore: vi.fn() };
const MODELS = ['saved', 'temporary'].map((id) => ({ id, label: `Model ${id}` }));

function fakeAgent() {
  return {
    getStatuses: vi.fn(async () => [{ kind: 'claude', state: 'ready', version: '1' }]),
    getModels: vi.fn(async () => MODELS),
    fetchHistory: vi.fn(async () => ({ sessionId: '', items: [] as unknown[] })),
    loadSession: vi.fn(async (id: string) => ({ sessionId: id, items: [] as unknown[] })),
    onEvent: vi.fn<() => () => void>(() => vi.fn()),
    send: vi.fn<(request: { agentContext: { modelId: string } }) => Promise<void>>(async () => undefined),
  };
}

let agent: ReturnType<typeof fakeAgent>;
const sentModels = () => agent.send.mock.calls.map(([request]) => request.agentContext.modelId);

async function openChat() {
  const chat = { current: null as unknown as ReturnType<typeof useAgentChat> };
  const Probe = (): null => {
    chat.current = useAgentChat();
    return null;
  };
  render(
    <AgentChatProvider workspaceFolder="/p" agentMode="edit" review={review} timeline={timeline}>
      <Probe />
    </AgentChatProvider>
  );
  await waitFor(() => expect(chat.current.models).toEqual(MODELS), PATIENT);
  return chat;
}

beforeEach(() => {
  localStorage.clear();
  agent = fakeAgent();
  Object.assign(window, { electronAPI: { agent } });
});

afterEach(() => {
  Reflect.deleteProperty(window, 'electronAPI');
  vi.unstubAllGlobals();
});

describe('the model a chat uses', () => {
  it("is the agent's own default, even after an older version saved a pick from the chat", async () => {
    localStorage.setItem(
      GLOBAL_SETTINGS_STORAGE_KEY,
      JSON.stringify({ version: 1, agentProvider: 'claude', agentModels: { claude: 'temporary' } })
    );
    const chat = await openChat();
    await act(() => chat.current.send('edit'));
    expect(sentModels()).toEqual(['']);
  });

  it('can be changed for one chat without changing the default', async () => {
    patchGlobalSettings({ agentProvider: 'claude', agentDefaultModels: { claude: 'saved' } });
    const chat = await openChat();
    await act(() => chat.current.send('one'));
    act(() => chat.current.chooseModel('temporary'));
    await act(() => chat.current.send('two'));
    act(() => chat.current.newChat());
    await act(() => chat.current.send('three'));
    act(() => chat.current.chooseModel('temporary'));
    await act(() => chat.current.openSession('earlier'));
    await act(() => chat.current.send('four'));
    expect(sentModels()).toEqual(['saved', 'temporary', 'saved', 'saved']);
    expect(readGlobalSettings().agentDefaultModels).toEqual({ claude: 'saved' });
  });

  it("falls back to the agent's own default when the saved model is gone", async () => {
    patchGlobalSettings({ agentProvider: 'claude', agentDefaultModels: { claude: 'retired' } });
    const chat = await openChat();
    await act(() => chat.current.send('edit'));
    expect(sentModels()).toEqual(['']);
  });
});

it('Settings saves a default model for the chosen agent', async () => {
  // jsdom has no matchMedia, which the theme setting reads.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  patchGlobalSettings({ agentProvider: 'claude', agentDefaultModels: { codex: 'other' } });
  render(<SettingsModal open onClose={vi.fn()} workspaceFolder={null} workspaceId={null} />);
  await screen.findByRole('option', { name: 'Model saved' }, PATIENT);
  fireEvent.change(screen.getByRole('combobox', { name: /Default model/ }), { target: { value: 'saved' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /^Save/ })));
  expect(readGlobalSettings().agentDefaultModels).toEqual({ claude: 'saved', codex: 'other' });
});
