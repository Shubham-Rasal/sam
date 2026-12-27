import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { applyAgentEvent, type AgentAnswers, type AgentEvent, type ChatItem } from '../../shared/agent-chat';
import { normalizeAgentContext } from '../agent-provider';
import { codexProvider } from '../codex-agent';

/**
 * A stand-in for `codex app-server`. It asks a question as a message and, unless told to go on working,
 * ends its turn right away. Then it repeats whatever it is told next.
 */
const FAKE_CODEX = `#!/usr/bin/env node
const send = (m) => process.stdout.write(JSON.stringify(m) + '\\n');
const note = (method, params) => send({ method, params: { threadId: 't', ...params } });
const say = (id, text) => note('item/completed', { item: { type: 'agentMessage', id, text } });
const end = (status = 'completed') => note('turn/completed', { turn: { id: 'turn', status } });
let turns = 0;
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  const text = (params.input ?? []).map((i) => i.text).join(' ');
  if (method === 'thread/start') return send({ id, result: { thread: { id: 't' } } });
  if (method === 'turn/steer') { send({ id, result: {} }); say('s', 'steered: ' + text); return end(); }
  if (method === 'turn/start') {
    send({ id, result: { turn: { id: 'turn' + ++turns } } });
    if (turns > 1) { say('m' + turns, 'next turn: ' + text); return end(); }
    note('item/completed', { item: { type: 'agentMessage', id: 'q', text: 'Color? Red, Blue', questions: [{ title: 'Color?', options: ['Red', 'Blue'] }] } });
    if (!text.includes('keep going')) end();
    return;
  }
  send({ id, result: {} });
});
`;

let folder = '';
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sam-codex-'));
  fs.writeFileSync(path.join(folder, 'codex'), FAKE_CODEX, { mode: 0o755 });
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

async function chat(prompt: string, onQuestion: (id: string) => void) {
  let items: ChatItem[] = [];
  const result = await codexProvider.runAgent({
    prompt,
    note: '',
    images: [],
    sessionId: '',
    workspaceFolder: folder,
    agentMode: 'edit',
    instructions: '',
    ctx: normalizeAgentContext({ providerKind: 'codex', codexBinaryPath: path.join(folder, 'codex') }),
    emit: (event: AgentEvent) => {
      items = applyAgentEvent(items, event);
      // Later, so Codex's turn is over (or not) by the time the person answers.
      if (event.type === 'question') setTimeout(() => onQuestion(event.question.id), 50);
    },
  });
  return { result, items };
}
const answer = (answers: AgentAnswers) => (id: string): void => void codexProvider.answerQuestion('', id, answers);

it('starts Codex again with the answer when it stopped after asking', async () => {
  const { items } = await chat('ask me', answer([['Blue']]));
  expect(items).toMatchObject([
    { kind: 'answers', answers: [{ question: 'Color?', answer: 'Blue' }] },
    { kind: 'text', text: 'next turn: Color?\nBlue\n\n' },
  ]);
});

it('hands the answer over at once when Codex is still working', async () => {
  const { items } = await chat('ask me and keep going', answer([['Red']]));
  expect(items.at(-1)).toMatchObject({ kind: 'text', text: 'steered: Color?\nRed\n\n' });
});

it('leaves the question in the chat when it is skipped', async () => {
  const { items, result } = await chat('ask me', answer(null));
  expect(items).toMatchObject([{ kind: 'text', text: 'Color? Red, Blue\n\n' }]);
  expect(result).toEqual({ cancelled: false });
});

it('can be stopped while Codex is still starting', async () => {
  const running = chat('ask me', () => undefined);
  await codexProvider.cancelAgent();
  const { items, result } = await running;
  expect(items).toEqual([]);
  expect(result).toEqual({ cancelled: true });
});

it('can be stopped while a question is open', async () => {
  const { result } = await chat('ask me', () => void codexProvider.cancelAgent());
  expect(result).toEqual({ cancelled: true });
});
