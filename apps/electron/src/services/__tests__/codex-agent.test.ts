import { describe, expect, it } from 'vitest';

import { parseCodexJsonLine } from '../codex-agent';

describe('parseCodexJsonLine', () => {
  it('parses JSONL codex events with a type field', () => {
    const line = '{"type":"thread.started","thread_id":"abc-123"}';
    const parsed = parseCodexJsonLine(line);
    expect(parsed.kind).toBe('json');
    if (parsed.kind !== 'json') return;
    expect(parsed.event.type).toBe('thread.started');
    expect(parsed.event.thread_id).toBe('abc-123');
  });

  it('returns text for non-JSON lines', () => {
    const parsed = parseCodexJsonLine('plain text');
    expect(parsed).toEqual({ kind: 'text', text: 'plain text' });
  });

  it('returns text for JSON without event type', () => {
    const parsed = parseCodexJsonLine('{"message":"oops"}');
    expect(parsed).toEqual({ kind: 'text', text: '{"message":"oops"}' });
  });
});
