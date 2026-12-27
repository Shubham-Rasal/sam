import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AgentPicker } from '../AgentPicker';

const chat = vi.hoisted(() => ({
  provider: 'codex',
  status: { state: 'ready' },
  statuses: [{ kind: 'codex', state: 'ready' }],
  model: 'current',
  models: [
    { id: 'current', label: 'Current' },
    { id: 'legacy-v1', label: 'Older', note: 'Local', more: true },
  ],
  options: {},
  chooseModel: vi.fn(),
  chooseProvider: vi.fn(),
  addModel: vi.fn(),
}));

vi.mock('../useAgentChat', () => ({
  AGENT_NAMES: { codex: 'Codex', claude: 'Claude Code' },
  useAgentChat: () => chat,
}));

function openPicker() {
  const onClose = vi.fn();
  render(<AgentPicker anchor={{ current: document.body }} onClose={onClose} />);
  return onClose;
}

it('finds older models by ID and note and selects the result with Enter', () => {
  const close = openPicker();
  const input = screen.getByRole('searchbox');
  expect(screen.queryByText('Older')).toBeNull();
  fireEvent.change(input, { target: { value: 'LOCAL v1' } });
  expect(screen.getByText('Older')).toBeVisible();
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(chat.chooseModel).toHaveBeenCalledWith('legacy-v1');
  expect(close).toHaveBeenCalled();
});

it('moves focus from search to the results and keeps custom model entry available', () => {
  openPicker();
  const input = screen.getByRole('searchbox');
  fireEvent.keyDown(input, { key: 'ArrowUp' });
  expect(screen.getByRole('radio', { name: 'Current' })).toHaveFocus();
  fireEvent.change(input, { target: { value: 'unknown' } });
  expect(screen.getByText('No matching models')).toBeVisible();
  fireEvent.click(screen.getByText('Add a model by name'));
  const name = screen.getByLabelText('Model name');
  fireEvent.change(name, { target: { value: 'new-model' } });
  fireEvent.click(screen.getByText('Add'));
  expect(chat.addModel).toHaveBeenCalledWith('new-model');
});
