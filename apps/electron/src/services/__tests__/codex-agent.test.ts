import { describe, expect, it } from 'vitest';

import { applyAgentEvent, type AgentEvent, type ChatItem } from '../../shared/agent-chat';
import { buildCodexArgs, createCodexReader } from '../codex-agent';

/** Lines printed by codex-cli 0.179.0. */
const run = (lines: unknown[]) => {
  const events: AgentEvent[] = [];
  const reader = createCodexReader((e) => events.push(e));
  lines.forEach((l) => reader.read(typeof l === 'string' ? l : JSON.stringify(l)));
  return { events, reader, items: events.reduce(applyAgentEvent, [] as ChatItem[]) };
};

describe('Codex output', () => {
  it('shows the answer and the steps in the order they happened', () => {
    const { items, reader } = run([
      { type: 'thread.started', thread_id: 'thread-1' },
      { type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: 'I’ll look first.', phase: 'commentary' } },
      { type: 'item.started', item: { id: 'item_1', type: 'tool_call', tool: 'exec' } },
      { type: 'item.started', item: { id: 'item_2', type: 'mcp_tool_call', server: 'sam_editor', tool: 'seek_to', arguments: { time: 3 }, status: 'in_progress' } },
      { type: 'item.completed', item: { id: 'item_2', type: 'mcp_tool_call', server: 'sam_editor', tool: 'seek_to', arguments: { time: 3 }, result: { content: [{ type: 'text', text: '{"ok":true}' }] }, error: null, status: 'completed' } },
      { type: 'item.completed', item: { id: 'item_1', type: 'tool_call', tool: 'exec' } },
      { type: 'item.completed', item: { id: 'item_3', type: 'agent_message', text: 'Done.', phase: 'final_answer' } },
      { type: 'turn.completed', usage: {} },
    ]);
    expect(items.map((i) => i.kind)).toEqual(['text', 'tool', 'text']);
    expect(items[1]).toMatchObject({ name: 'seek_to', status: 'completed', input: { time: 3 }, output: '{"ok":true}' });
    expect(reader.threadId()).toBe('thread-1');
    expect(reader.failure()).toBeUndefined();
  });

  it('reports a refused tool and a failed command', () => {
    const { items } = run([
      { type: 'item.completed', item: { id: 'a', type: 'mcp_tool_call', tool: 'seek_to', result: null, error: { message: 'needs approval' }, status: 'failed' } },
      { type: 'item.completed', item: { id: 'b', type: 'command_execution', command: "/bin/zsh -lc 'false'", aggregated_output: '', exit_code: 1, status: 'failed' } },
    ]);
    expect(items[0]).toMatchObject({ status: 'error', error: 'needs approval' });
    expect(items[1]).toMatchObject({ name: 'shell', status: 'error', input: { command: 'false' } });
  });

  it('gives a readable reason when the turn fails, and ignores reconnects and log lines', () => {
    const { reader, events } = run([
      'WARNING: something about plugins',
      { type: 'error', message: 'Reconnecting... 1/5' },
      { type: 'turn.failed', error: { message: '{"type":"error","error":{"message":"The model is not supported."}}' } },
    ]);
    expect(events).toEqual([]);
    expect(reader.failure()).toBe('The model is not supported.');
  });

  it('gives Codex the editor tools and leaves the model alone unless one is chosen', () => {
    const args = buildCodexArgs({ modelId: '', mode: 'edit', instructions: 'Say "hi"\nplease' });
    expect(args).not.toContain('--model');
    expect(args).toContain('mcp_servers.sam_editor.url="http://127.0.0.1:7824/mcp"');
    expect(args).toContain('mcp_servers.sam_editor.default_tools_approval_mode="approve"');
    expect(args).toContain('developer_instructions="Say \\"hi\\"\\nplease"');
    const plan = buildCodexArgs({ modelId: 'gpt-6.2-sol', mode: 'explore', instructions: '', resumeId: 't1' });
    expect(plan.slice(0, 3)).toEqual(['exec', 'resume', 't1']);
    expect(plan).toContain('sandbox_mode="read-only"');
    expect(plan.join(' ')).toContain('mode=explore');
  });
});
