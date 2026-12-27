import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';

vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => '/' } }));

import { applyAgentEvent, readStoredItems, supportedOptions, type AgentEvent, type ChatItem } from '../../shared/agent-chat';
import { toolsForMode } from '../../mcp/bridge-mcp';
import { buildAgentInstructions, editorMcpUrl } from '../agent-instructions';
import { agentEnvironment, noteKeyAddedBySam, resolveCommand } from '../agent-env';
import { getResumePoint, latestChat, listChats, rewindChat, saveTurn, writeResumePoint } from '../agent-session-store';
import type { AgentMode } from '../agent-provider';
import { readClaudeAuth } from '../agent-status';
import { createClaudeReader, readClaudeQuestions } from '../claude-agent';

const collect = () => {
  const events: AgentEvent[] = [];
  return { events, emit: (e: AgentEvent): void => void events.push(e), items: (): ChatItem[] => events.reduce(applyAgentEvent, [] as ChatItem[]) };
};

describe('conversation', () => {
  it('keeps two calls of the same tool apart', () => {
    const items = (
      [
        { type: 'tool', id: '1', name: 'split_at_time', status: 'running', input: { time: 1 } },
        { type: 'tool', id: '2', name: 'split_at_time', status: 'running', input: { time: 2 } },
        { type: 'tool', id: '1', name: '', status: 'completed', output: 'ok' },
      ] as AgentEvent[]
    ).reduce(applyAgentEvent, [] as ChatItem[]);
    expect(items).toMatchObject([
      { id: '1', name: 'split_at_time', status: 'completed', input: { time: 1 }, output: 'ok' },
      { id: '2', status: 'running' },
    ]);
  });

  it('keeps what was said before an error, and leaves nothing spinning', () => {
    const items = (
      [
        { type: 'text', delta: 'Working on it' },
        { type: 'tool', id: '1', name: 'x', status: 'running' },
        { type: 'error', message: 'No network' },
      ] as AgentEvent[]
    ).reduce(applyAgentEvent, [] as ChatItem[]);
    expect(items.map((i) => i.kind)).toEqual(['text', 'tool', 'error']);
    expect(items[1]).toMatchObject({ status: 'error' });
  });

  it('reads chats saved by older versions', () => {
    expect(
      readStoredItems([
        { role: 'user', text: 'hi' },
        { role: 'assistant', text: '(thought)\nhmm\n\nHello' },
        { role: 'tool', text: '✓ x', toolName: 'x', toolStatus: 'completed' },
      ]).map((i) => i.kind)
    ).toEqual(['user', 'reasoning', 'text', 'tool']);
  });
});

describe('Claude Code messages', () => {
  const read = (messages: unknown[]) => {
    const c = collect();
    const reader = createClaudeReader(c.emit);
    const failures = messages.map((m) => reader(m as SDKMessage)).filter(Boolean);
    return { items: c.items(), failures };
  };
  const delta = (text: string) => ({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });

  it('completes tools, and does not repeat streamed text', () => {
    const { items } = read([
      delta('Let me '),
      delta('look.'),
      {
        type: 'assistant',
        message: {
          content: [
            { type: 'text', text: 'Let me look.' },
            { type: 'tool_use', id: 't1', name: 'mcp__sam_editor__get_timeline', input: {} },
          ],
        },
      },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: '{}' }] }] } },
      delta('Three clips.'),
    ]);
    expect(items).toEqual([
      { kind: 'text', text: 'Let me look.' },
      { kind: 'tool', id: 't1', name: 'get_timeline', status: 'completed', output: '{}' },
      { kind: 'text', text: 'Three clips.' },
    ]);
  });

  it('treats a "successful" result that carries an error as a failure', () => {
    const { failures } = read([{ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' }]);
    expect(failures).toEqual(['Not logged in · Please run /login']);
  });
});

describe('Claude Code extras', () => {
  it('keeps pictures a tool gives back, but not a copy of a picture file it read', () => {
    const c = collect();
    const kept: string[] = [];
    const read = createClaudeReader(c.emit, (data, type) => {
      kept.push(`${type}:${data}`);
      return '/p/.sam/chat-images/a.png';
    });
    const picture = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } };
    const call = (id: string, name: string, input: object) =>
      read({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } } as unknown as SDKMessage);
    const result = (id: string) =>
      read({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: [picture] }] } } as unknown as SDKMessage);
    call('a', 'Read', { file_path: '/p/x.jpg' });
    result('a');
    call('b', 'mcp__browser__screenshot', {});
    result('b');
    expect(kept).toEqual(['image/png:AAAA']);
    expect(c.items()[0]).not.toHaveProperty('images');
    expect(c.items()[1]).toMatchObject({ status: 'completed', images: ['/p/.sam/chat-images/a.png'] });
  });

  it('tells how full the chat is, using the size of the model that answered', () => {
    const c = collect();
    const read = createClaudeReader(c.emit);
    const usage = { input_tokens: 10, cache_read_input_tokens: 900, cache_creation_input_tokens: 80, output_tokens: 10 };
    read({ type: 'assistant', message: { model: 'claude-test-1', usage, content: [] } } as unknown as SDKMessage);
    read({
      type: 'result', subtype: 'success',
      modelUsage: { 'claude-small': { contextWindow: 5 }, 'claude-test-1[1m]': { contextWindow: 10000 } },
    } as unknown as SDKMessage);
    expect(c.events[c.events.length - 1]).toEqual({ type: 'usage', usage: { used: 1000, max: 10000 } });
  });

  it('warns once when the plan runs low', () => {
    const c = collect();
    const read = createClaudeReader(c.emit);
    const news = { type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.92 } };
    read(news as unknown as SDKMessage);
    read(news as unknown as SDKMessage);
    expect(c.items()).toEqual([{ kind: 'notice', text: '92% of your 5-hour limit is used.' }]);
  });

  it('shows what a helper is doing in its own row', () => {
    const c = collect();
    const read = createClaudeReader(c.emit);
    read({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Task', input: { prompt: 'x' } }] } } as unknown as SDKMessage);
    read({ type: 'system', subtype: 'task_progress', tool_use_id: 't', description: 'Reading the transcript' } as unknown as SDKMessage);
    expect(c.items()).toMatchObject([{ kind: 'tool', id: 't', status: 'running', note: 'Reading the transcript' }]);
  });

  it('reads its questions', () => {
    expect(
      readClaudeQuestions({ questions: [{ question: 'Shape?', header: 'Shape', multiSelect: false, options: [{ label: '9:16', description: 'Reels' }] }] })
    ).toEqual([{ id: '0', header: 'Shape', question: 'Shape?', multiple: false, options: [{ label: '9:16', description: 'Reels' }] }]);
  });
});

describe('model settings', () => {
  it('leaves out what the model cannot do', () => {
    const model = { id: 'm', label: 'M', efforts: [{ id: 'low' }] };
    expect(supportedOptions({ effort: 'max', fast: true, thinking: false }, model)).toEqual({});
    expect(supportedOptions({ effort: 'low', fast: true }, { ...model, fast: true })).toEqual({ effort: 'low', fast: true });
    expect(supportedOptions({ effort: 'low' }, undefined)).toEqual({});
  });
});

it('offers the plan only in Plan mode, and nothing there that changes the video', () => {
  const offered = (mode: AgentMode) => toolsForMode(new URL(editorMcpUrl(mode)).searchParams.get('mode')).map((t) => t.name);
  expect(offered('explore')).toContain('propose_plan');
  expect(offered('explore')).not.toContain('delete_clip');
  expect(offered('edit')).toContain('delete_clip');
  expect(offered('edit')).not.toContain('propose_plan');
});

describe('finding and starting agents', () => {
  let dir: string;
  const PATH = process.env.PATH;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-agents-'));
  });
  afterEach(() => {
    process.env.PATH = PATH;
    delete process.env.CLAUDECODE;
    delete process.env.ANTHROPIC_API_KEY;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('finds commands on PATH and by full path, and only if they can run', () => {
    fs.writeFileSync(path.join(dir, 'agent'), '#!/bin/sh\n', { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'notes'), '', { mode: 0o644 });
    process.env.PATH = dir;
    expect(resolveCommand('agent')).toBe(path.join(dir, 'agent'));
    expect(resolveCommand(path.join(dir, 'agent'))).toBe(path.join(dir, 'agent'));
    expect(resolveCommand('notes')).toBeNull();
    expect(resolveCommand('missing')).toBeNull();
  });

  it('does not let a key from SAM’s settings replace the person’s own sign-in', () => {
    process.env.ANTHROPIC_API_KEY = 'from-settings';
    process.env.CLAUDECODE = '1';
    noteKeyAddedBySam('ANTHROPIC_API_KEY');
    expect(agentEnvironment({ withoutSamKeys: true }).ANTHROPIC_API_KEY).toBeUndefined();
    expect(agentEnvironment().ANTHROPIC_API_KEY).toBe('from-settings');
    expect(agentEnvironment().CLAUDECODE).toBeUndefined();
  });

  it('reads the sign-in state', () => {
    expect(readClaudeAuth('{"loggedIn":true,"subscriptionType":"max"}')).toEqual({ signedIn: true, account: 'Claude Max' });
    expect(readClaudeAuth('{"loggedIn":false}')).toEqual({ signedIn: false });
    expect(readClaudeAuth('nonsense')).toEqual({ signedIn: null });
  });

  it('keeps turns saved at the same moment, with the first message as title', async () => {
    await Promise.all([
      saveTurn(dir, 'claude', 'a', [{ kind: 'user', text: 'first' }], { id: 'r1' }),
      saveTurn(dir, 'codex', 'b', [{ kind: 'user', text: 'other agent' }], undefined),
      saveTurn(dir, 'claude', 'a', [{ kind: 'user', text: 'second' }], { id: 'r2', at: 's2' }),
    ]);
    expect(await listChats(dir, 'claude')).toMatchObject([{ id: 'a', title: 'first' }]);
    expect((await latestChat(dir, 'claude')).items).toHaveLength(2);
  });

  it('goes back to before a message, for the person and for the agent', async () => {
    const say = (text: string, before: string): ChatItem[] => [{ kind: 'user', text, before }, { kind: 'text', text: `did ${text}` }];
    const before = writeResumePoint({ id: 'thread', at: 'turn1' });
    // Handed over while the agent worked, so it did not start a turn.
    const first: ChatItem[] = [...say('one', ''), { kind: 'user', text: 'and quickly' }];
    await saveTurn(dir, 'codex', 'a', first, { id: 'thread', at: 'turn1' });
    await saveTurn(dir, 'codex', 'a', say('two', before), { id: 'thread', at: 'turn2' });
    expect((await rewindChat(dir, 'a', 1, before)).items).toEqual(first);
    expect(await getResumePoint(dir, 'a')).toEqual({ id: 'thread', at: 'turn1', rewound: true });
    // Before the first message there is nothing to remember.
    expect((await rewindChat(dir, 'a', 0, '')).items).toEqual([]);
    expect(await getResumePoint(dir, 'a')).toBeUndefined();
  });

  it('sets a damaged file aside before saving over it', async () => {
    const sam = path.join(dir, '.sam');
    fs.mkdirSync(sam, { recursive: true });
    fs.writeFileSync(path.join(sam, 'agent-sessions.json'), '{ cut off');
    await saveTurn(dir, 'claude', 'a', [{ kind: 'user', text: 'first' }], undefined);
    const [backup, ...rest] = fs.readdirSync(sam).filter((name) => name.endsWith('.bak.json'));
    expect(rest).toEqual([]);
    expect(fs.readFileSync(path.join(sam, backup!), 'utf-8')).toBe('{ cut off');
    expect(fs.readFileSync(path.join(sam, 'agent-sessions.json'), 'utf-8')).not.toContain('unreadable');
  });
});

describe('what the agent is told', () => {
  const editor = {
    workspaceFolder: '/p', currentTime: 0, durationSec: 12, clipCount: 1, selectedIds: [] as string[], aspectRatio: '9:16', mediaPaths: ['/p/a.mp4'],
  };

  it('names the shape, the files and how comments work', () => {
    const text = buildAgentInstructions('edit', editor);
    expect(text).toContain('9:16');
    expect(text).toContain('  - /p/a.mp4');
    expect(text).toContain('Comments on the video');
  });

  it('does not repeat a huge library in every message', () => {
    const mediaPaths = Array.from({ length: 300 }, (_, i) => `/p/${i}.mp4`);
    const text = buildAgentInstructions('edit', { ...editor, mediaPaths });
    expect(text).toContain('and 260 more');
    expect(text).not.toContain('/p/299.mp4');
  });
});

describe('chat titles', () => {
  it('come from the first comment when nothing else was typed', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-title-'));
    const text = 'Comments on the video:\n- At 0:03.00: cut this word';
    await saveTurn(folder, 'claude', 'c1', [{ kind: 'user', text }], undefined);
    expect((await listChats(folder, 'claude'))[0]?.title).toBe('cut this word');
    fs.rmSync(folder, { recursive: true, force: true });
  });
});
