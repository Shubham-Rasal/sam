import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';

vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => '/' } }));

import { applyAgentEvent, readStoredItems, type AgentEvent, type ChatItem } from '../../shared/agent-chat';
import { buildAgentInstructions } from '../agent-instructions';
import { agentEnvironment, noteKeyAddedBySam, resolveCommand } from '../agent-env';
import { latestChat, listChats, saveTurn } from '../agent-session-store';
import { readClaudeAuth } from '../agent-status';
import { createClaudeReader } from '../claude-agent';
import { createOpenCodeReader, openCodeTools, readOpenCodeMessages } from '../opencode-agent';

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

describe('OpenCode events', () => {
  const S = 'ses_1';
  const part = (p: object) => ({ type: 'message.part.updated', properties: { sessionID: S, part: p } });

  it('separates thoughts from answers, though both arrive as "text"', () => {
    const c = collect();
    const read = createOpenCodeReader(S, c.emit);
    const delta = (partID: string, d: string) => ({ type: 'message.part.delta', properties: { sessionID: S, partID, field: 'text', delta: d } });
    read({ type: 'message.updated', properties: { sessionID: S, info: { id: 'u', role: 'user' } } });
    read(part({ id: 'p0', messageID: 'u', type: 'text', text: 'my own question' }));
    read(part({ id: 'p1', messageID: 'a', type: 'reasoning', text: '' }));
    read(delta('p1', 'Hmm'));
    read(part({ id: 'p1', messageID: 'a', type: 'reasoning', text: 'Hmm' }));
    read(part({ id: 'p2', messageID: 'a', type: 'text', text: '' }));
    read(delta('p2', 'Hello'));
    read(part({ id: 'p2', messageID: 'a', type: 'text', text: 'Hello' }));
    read({ type: 'message.part.delta', properties: { sessionID: 'other', partID: 'x', field: 'text', delta: 'not mine' } });
    expect(c.items()).toEqual([
      { kind: 'reasoning', text: 'Hmm' },
      { kind: 'text', text: 'Hello' },
    ]);
    expect(read({ type: 'session.idle', properties: { sessionID: S } })).toBe('idle');
  });

  it('passes on approval requests and errors', () => {
    const c = collect();
    const read = createOpenCodeReader(S, c.emit);
    read({ type: 'permission.asked', properties: { id: 'per_1', sessionID: S, permission: 'bash', patterns: ['ls'], metadata: {}, always: [] } });
    expect(c.events[0]).toEqual({ type: 'permission', permission: { id: 'per_1', sessionId: S, title: 'Run a command?', detail: 'ls' } });
    const error = read({ type: 'session.error', properties: { sessionID: S, error: { name: 'APIError', data: { message: 'This API key has expired.' } } } });
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('This API key has expired.');
  });

  it('turns every changing tool off in Plan mode and on again in Edit', () => {
    expect(openCodeTools('explore')).toMatchObject({ sam_editor_delete_clip: false, sam_editor_batch_edit: false, question: false });
    expect(openCodeTools('edit')).toMatchObject({ sam_editor_delete_clip: true, sam_editor_batch_edit: true, question: false });
    expect(openCodeTools('explore')).not.toHaveProperty('sam_editor_get_timeline');
  });

  it('reads a saved chat', () => {
    expect(
      readOpenCodeMessages([
        { info: { role: 'user' }, parts: [{ type: 'text', text: 'cut it' }] },
        {
          info: { role: 'assistant' },
          parts: [
            { type: 'tool', callID: 'c', tool: 'sam_editor_split_at_time', state: { status: 'completed', input: { time: 2 }, output: 'ok' } },
            { type: 'text', text: 'Cut.' },
          ],
        },
      ])
    ).toMatchObject([{ kind: 'user' }, { kind: 'tool', name: 'split_at_time', status: 'completed' }, { kind: 'text' }]);
  });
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
      saveTurn(dir, 'claude', 'a', [{ kind: 'user', text: 'first' }], 'r1'),
      saveTurn(dir, 'codex', 'b', [{ kind: 'user', text: 'other agent' }], undefined),
      saveTurn(dir, 'claude', 'a', [{ kind: 'user', text: 'second' }], 'r2'),
    ]);
    expect(await listChats(dir, 'claude')).toMatchObject([{ id: 'a', title: 'first' }]);
    expect((await latestChat(dir, 'claude')).items).toHaveLength(2);
    expect(await latestChat(dir, 'opencode')).toEqual({ sessionId: '', items: [] });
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
