import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentEvent, TurnOutcome } from '../../shared/agent-chat';
import { patchGlobalSettings, readGlobalSettings } from '../../settings/global-settings';
import { GLOBAL_SETTINGS_STORAGE_KEY } from '../../settings/types';
import { createEditStore } from '../edit-store';
import type { EditSpec } from '../types';
import { AgentChatProvider, useAgentChat, type ChatReview } from '../useAgentChat';

const cut = (name: string): EditSpec => ({
  tracks: [{ id: 'v1', type: 'video', name } as EditSpec['tracks'][number]],
  clips: [{ id: 'c1', trackId: 'v1', videoPath: '/a.mp4', start: 0, end: 10, timelineStart: 0 }],
  captions: [],
  overlays: [],
});

/** An agent that works until the test says how the turn ended. */
function fakeAgent() {
  let listener: (e: AgentEvent) => void = () => undefined;
  let end: (o: TurnOutcome) => void = (): void => undefined;
  const api = {
    getStatuses: vi.fn(async () => [{ kind: 'claude', state: 'ready', version: '1' }]),
    getModels: vi.fn(async () => []),
    fetchHistory: vi.fn(async () => ({ sessionId: '', items: [] })),
    onEvent: (cb: typeof listener) => {
      listener = cb;
      return (): void => undefined;
    },
    send: vi.fn((_: { prompt: string; agentMode: string }) => new Promise<TurnOutcome>((resolve) => (end = resolve))),
    steer: vi.fn(async (_: { prompt: string }) => true),
    rewind: vi.fn(async () => ({ sessionId: 's', items: [] })),
    cancel: vi.fn(async () => undefined),
  };
  return {
    api,
    emit: (e: AgentEvent) => act(() => listener(e)),
    finish: (o: TurnOutcome) => act(async () => end(o)),
    prompts: () => api.send.mock.calls.map(([p]) => p.prompt),
  };
}

describe('messages written while the agent works', () => {
  let agent: ReturnType<typeof fakeAgent>;
  let store: ReturnType<typeof createEditStore>;
  let review: ChatReview;
  const putBack = vi.fn();

  const open = async () => {
    const timeline = { get: store.getSpec, subscribe: store.subscribe, restore: (s: EditSpec) => store.commit(s) };
    const { result } = renderHook(() => useAgentChat(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <AgentChatProvider workspaceFolder="/p" agentMode="edit" review={review} timeline={timeline}>
          {children}
        </AgentChatProvider>
      ),
    });
    await waitFor(() => expect(result.current.status?.state).toBe('ready'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    return result;
  };

  beforeEach(() => {
    localStorage.clear();
    agent = fakeAgent();
    store = createEditStore(cut('first'));
    review = { comments: [], remove: vi.fn(), clear: vi.fn(), putBack, open: vi.fn(), show: vi.fn() };
    Object.assign(window, { electronAPI: { agent: agent.api } });
  });
  afterEach(() => {
    putBack.mockClear();
  });

  it('leaves model selection to the provider even after a previous picker choice', async () => {
    localStorage.setItem(GLOBAL_SETTINGS_STORAGE_KEY, JSON.stringify({
      version: 1, agentProvider: 'claude', agentModels: { claude: 'old-choice' },
    }));
    const chat = await open();
    act(() => chat.current.send('edit'));
    expect(agent.api.send.mock.calls[0]?.[0]).toMatchObject({ agentContext: { modelId: '' } });
    await agent.finish('done');
  });

  it('keeps a temporary model in this chat and restores the settings default in a new chat', async () => {
    patchGlobalSettings({ agentProvider: 'claude', agentDefaultModels: { claude: 'saved', codex: 'other' } });
    const chat = await open();
    expect(chat.current.model).toBe('saved');
    act(() => chat.current.chooseModel('temporary'));
    act(() => chat.current.send('edit'));
    expect(agent.api.send.mock.calls[0]?.[0]).toMatchObject({ agentContext: { modelId: 'temporary' } });
    await agent.finish('done');
    expect(readGlobalSettings().agentDefaultModels).toEqual({ claude: 'saved', codex: 'other' });
    act(() => chat.current.newChat());
    act(() => chat.current.send('again'));
    expect(agent.api.send.mock.calls[1]?.[0]).toMatchObject({ agentContext: { modelId: 'saved' } });
    await agent.finish('done');
  });

  it('wait in line and go out one after the other', async () => {
    const chat = await open();
    act(() => chat.current.send('one'));
    act(() => chat.current.send('two'));
    act(() => chat.current.send('three', 'explore'));
    expect(chat.current.queue.map((m) => m.text)).toEqual(['two', 'three']);
    expect(agent.prompts()).toEqual(['one']);
    await agent.finish('done');
    expect(agent.prompts()).toEqual(['one', 'two']);
    await agent.finish('done');
    expect(agent.prompts()).toEqual(['one', 'two', 'three']);
    expect(agent.api.send.mock.calls[2]![0].agentMode).toBe('explore');
    expect(chat.current.queue).toEqual([]);
  });

  it.each(['cancelled', 'failed'] as const)('are held back when the turn was %s, until the person says so', async (outcome) => {
    const chat = await open();
    act(() => chat.current.send('one'));
    act(() => chat.current.send('two'));
    await agent.finish(outcome);
    expect(agent.prompts()).toEqual(['one']);
    expect(chat.current.held).toBe(true);
    await act(async () => chat.current.resumeQueue());
    expect(agent.prompts()).toEqual(['one', 'two']);
  });

  it('can be handed over at once, and stay in line when that came too late', async () => {
    const chat = await open();
    act(() => chat.current.send('one'));
    act(() => chat.current.send('two'));
    act(() => chat.current.send('three'));
    agent.api.steer.mockResolvedValueOnce(false);
    await act(() => chat.current.sendNow(chat.current.queue[1]!.id));
    expect(chat.current.queue.map((m) => m.text)).toEqual(['three', 'two']);
    await act(() => chat.current.sendNow(chat.current.queue[0]!.id));
    expect(chat.current.queue.map((m) => m.text)).toEqual(['two']);
    expect(agent.api.steer).toHaveBeenLastCalledWith(expect.objectContaining({ prompt: 'three' }));
  });

  it('go back into the box to be changed, with their comments', async () => {
    review.comments = [{ id: 'x', start: 4, text: 'slower' }];
    const chat = await open();
    act(() => chat.current.send('one'));
    act(() => chat.current.send('two'));
    act(() => chat.current.setDraft('typing'));
    act(() => chat.current.editQueued(chat.current.queue[0]!.id));
    expect(chat.current.queue).toEqual([]);
    expect(chat.current.draft).toBe('two\n\ntyping');
    expect(putBack).toHaveBeenCalledWith([{ start: 4, text: 'slower' }]);
  });

  it('keep their comments on the same shot when the cut changes first', async () => {
    review.comments = [{ id: 'x', start: 6, text: 'slower' }];
    const chat = await open();
    act(() => chat.current.send('one'));
    act(() => chat.current.send('two'));
    // The first two seconds are cut off, so everything moves up by two.
    act(() => store.commit((s) => ({ ...s, clips: [{ ...s.clips[0]!, start: 2 }] })));
    await agent.finish('done');
    expect(agent.prompts()[1]).toContain('At 0:04.00: slower');
  });

  it('take the cut and the chat back to before a message', async () => {
    const chat = await open();
    const original = store.getSpec();
    act(() => chat.current.send('make it blue'));
    agent.emit({ type: 'session', sessionId: 's' });
    agent.emit({ type: 'turn', before: '' });
    act(() => store.commit(cut('changed')));
    expect(chat.current.canRewind(0)).toBe(true);
    await agent.finish('done');
    await act(() => chat.current.rewind(0));
    expect(store.getSpec()).toEqual(original);
    expect(chat.current.items).toEqual([]);
    expect(chat.current.draft).toBe('make it blue');
    act(() => store.undo());
    expect(store.getSpec().tracks[0]!.name).toBe('changed');
  });
});
