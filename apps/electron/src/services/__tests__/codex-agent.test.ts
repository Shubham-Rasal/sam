import { describe, expect, it } from 'vitest';

import { applyAgentEvent, type AgentEvent, type ChatItem } from '../../shared/agent-chat';
import { buildCodexArgs, createCodexReader, readCodexLimits, type CodexTurnEnd } from '../codex-agent';

/** Notifications as `codex app-server` 0.179.0 sends them, for thread "t". */
const run = (messages: Array<[method: string, params: Record<string, unknown>]>) => {
  const events: AgentEvent[] = [];
  const read = createCodexReader('t', (e) => events.push(e));
  let end: CodexTurnEnd | undefined;
  for (const [method, params] of messages) end = read(method, { threadId: 't', ...params }) ?? end;
  return { events, end, items: events.reduce(applyAgentEvent, [] as ChatItem[]) };
};
const done = (item: object): [string, Record<string, unknown>] => ['item/completed', { item }];

describe('Codex notifications', () => {
  it('shows streamed text once, and the steps in the order they happened', () => {
    const call = { id: 'c', type: 'mcpToolCall', server: 'sam_editor', tool: 'seek_to', arguments: { time: 3 } };
    const { items, end } = run([
      ['item/agentMessage/delta', { itemId: 'm1', delta: 'I’ll ' }],
      ['item/agentMessage/delta', { itemId: 'm1', delta: 'look.' }],
      done({ id: 'm1', type: 'agentMessage', text: 'I’ll look.' }),
      ['item/started', { item: { ...call, status: 'inProgress' } }],
      done({ ...call, status: 'completed', result: { content: [{ type: 'text', text: '{"ok":true}' }] }, error: null }),
      done({ id: 'm2', type: 'agentMessage', text: 'Done.' }),
      ['turn/completed', { turn: { id: 'x', status: 'completed', error: null } }],
    ]);
    expect(items).toMatchObject([
      { kind: 'text', text: 'I’ll look.\n\n' },
      { kind: 'tool', name: 'seek_to', status: 'completed', input: { time: 3 }, output: '{"ok":true}' },
      { kind: 'text', text: 'Done.\n\n' },
    ]);
    expect(end).toEqual({ cancelled: false });
  });

  it('shows pictures it looked at, made, or got from a tool', () => {
    const events: AgentEvent[] = [];
    const read = createCodexReader('t', (e) => events.push(e), undefined, (data) => `/kept/${data}.png`);
    const items: Array<Record<string, unknown>> = [
      { id: 'a', type: 'imageView', path: '/p/x.jpg' },
      { id: 'b', type: 'imageGeneration', status: 'completed', revisedPrompt: 'a duck', failure: null, savedPath: '/p/duck.png' },
      { id: 'c', type: 'mcpToolCall', tool: 'shot', status: 'completed', result: { content: [{ type: 'image', data: 'AAAA', mimeType: 'image/png' }] } },
    ];
    for (const item of items) read('item/completed', { threadId: 't', item });
    expect(events).toMatchObject([
      { name: 'view_image', status: 'completed', input: { path: '/p/x.jpg' } },
      { name: 'generate_image', status: 'completed', images: ['/p/duck.png'] },
      { name: 'shot', status: 'completed', images: ['/kept/AAAA.png'] },
    ]);
  });

  it('ignores what helpers say in their own threads', () => {
    const { events, end } = run([
      ['item/agentMessage/delta', { threadId: 'helper', itemId: 'h', delta: 'not for you' }],
      ['turn/completed', { threadId: 'helper', turn: { status: 'completed' } }],
    ]);
    expect(events).toEqual([]);
    expect(end).toBeUndefined();
  });

  it('reports a refused tool and a failed command', () => {
    const { items } = run([
      done({ id: 'a', type: 'mcpToolCall', tool: 'seek_to', result: null, error: { message: 'needs approval' }, status: 'failed' }),
      done({ id: 'b', type: 'commandExecution', command: "/bin/zsh -lc 'false'", aggregatedOutput: '', exitCode: 1, status: 'failed' }),
    ]);
    expect(items[0]).toMatchObject({ status: 'error', error: 'needs approval' });
    expect(items[1]).toMatchObject({ name: 'shell', status: 'error', input: { command: 'false' } });
  });

  it('gives a readable reason when the turn fails, and tells about a retry without failing', () => {
    const { end, items } = run([
      ['error', { error: { message: 'stream disconnected' }, willRetry: true }],
      ['turn/completed', { turn: { status: 'failed', error: { message: '{"type":"error","error":{"message":"The model is not supported."}}' } } }],
    ]);
    expect(items).toEqual([{ kind: 'notice', text: 'Codex is not answering. Trying again.' }]);
    expect(end).toEqual({ cancelled: false, failure: 'The model is not supported.' });
    expect(run([['turn/completed', { turn: { status: 'interrupted' } }]]).end).toEqual({ cancelled: true });
  });

  it('hands over questions that come as a message, with their choices', () => {
    const asked: unknown[] = [];
    const events: AgentEvent[] = [];
    const read = createCodexReader('t', (e) => events.push(e), (questions, text) => asked.push([questions, text]));
    const item = { id: 'q', type: 'agentMessage', text: 'Which color?\n- Red\n- Blue', questions: [{ title: 'Which color?', options: ['Red', 'Blue'] }] };
    read('item/completed', { threadId: 't', item });
    expect(events).toEqual([]);
    expect(asked).toEqual([
      [[{ id: 'q-0', header: '', question: 'Which color?', multiple: false, options: [{ label: 'Red' }, { label: 'Blue' }] }], item.text],
    ]);
  });

  it('tells how full the chat is and how much of the plan is used', () => {
    const { events } = run([
      ['thread/tokenUsage/updated', { tokenUsage: { last: { totalTokens: 5000 }, total: { totalTokens: 90000 }, modelContextWindow: 200000 } }],
    ]);
    expect(events).toEqual([{ type: 'usage', usage: { used: 5000, max: 200000 } }]);
    expect(
      readCodexLimits({ primary: { usedPercent: 2, windowDurationMins: 300, resetsAt: 10 }, secondary: { usedPercent: 40, windowDurationMins: 10080, resetsAt: null } })
    ).toEqual([{ label: '5-hour limit', usedPercent: 2, resetsAt: 10000 }, { label: 'weekly limit', usedPercent: 40 }]);
  });

  it('gives Codex the editor tools, and only the harmless ones in Plan mode', () => {
    expect(buildCodexArgs('edit')).toContain('mcp_servers.sam_editor.url="http://127.0.0.1:7824/mcp"');
    expect(buildCodexArgs('edit')).toContain('mcp_servers.sam_editor.default_tools_approval_mode="approve"');
    expect(buildCodexArgs('explore').join(' ')).toContain('mode=explore');
  });
});
