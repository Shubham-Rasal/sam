import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readGlobalSettings } from '../../settings/global-settings';
import { SettingsModal } from '../SettingsModal';

const choose = vi.fn();
vi.mock('../../shell/useTheme', () => ({ useTheme: () => ({ theme: 'system', choose }) }));

const close = vi.fn();
const afterSave = vi.fn();
const setKeys = vi.fn();
const updateContext = vi.fn();
const writeSettings = vi.fn();

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubGlobal('electronAPI', {
    apiKeys: { get: async () => ({ GEMINI_API_KEY: 'example' }), set: setKeys },
    workspace: { readSettings: async () => ({ version: 1 }), getByPath: async () => ({ id: 1 }), updateContext, writeSettings },
  });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  await act(async () => { render(<SettingsModal open workspaceFolder="/example" workspaceId={1} onClose={close} onAfterSave={afterSave} />); });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

const tab = (name: string) => screen.getByRole('tab', { name });

it('discards a pending appearance change on Cancel', () => {
  fireEvent.click(tab('General'));
  fireEvent.click(screen.getByLabelText('Dark'));
  fireEvent.click(screen.getByText('Cancel'));
  expect(choose).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});

it('masks keys after switching tabs and saves only the changed theme', async () => {
  fireEvent.click(tab('API keys'));
  const key = await screen.findByDisplayValue('example');
  fireEvent.click(screen.getByLabelText('Show Gemini key'));
  expect(key).toHaveAttribute('type', 'text');
  fireEvent.keyDown(tab('API keys'), { key: 'ArrowRight' });
  expect(tab('General')).toHaveFocus();
  fireEvent.click(screen.getByLabelText('Light'));
  fireEvent.click(tab('API keys'));
  expect(screen.getByDisplayValue('example')).toHaveAttribute('type', 'password');
  fireEvent.click(screen.getByText('Save'));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(choose).toHaveBeenCalledWith('light');
  expect(setKeys).not.toHaveBeenCalled();
  expect(updateContext).not.toHaveBeenCalled();
  expect(writeSettings).not.toHaveBeenCalled();
});

it('leaves Edit by hand off until it is turned on and saved', async () => {
  fireEvent.click(tab('General'));
  const toggle = screen.getByRole('checkbox', { name: /Edit by hand/ });
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(readGlobalSettings().handEditingEnabled).toBe(false);
  fireEvent.click(screen.getByText('Save'));
  await waitFor(() => expect(close).toHaveBeenCalledOnce());
  expect(readGlobalSettings().handEditingEnabled).toBe(true);
});

it('keeps notes editable when saving fails', async () => {
  updateContext.mockResolvedValue({ success: false, error: 'Write failed' });
  fireEvent.click(tab('Project'));
  const notes = screen.getByRole('textbox');
  await waitFor(() => expect(notes).toBeEnabled());
  fireEvent.change(notes, { target: { value: 'Short cuts' } });
  fireEvent.click(screen.getByText('Save'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Write failed');
  expect(close).not.toHaveBeenCalled();
  expect(notes).toBeEnabled();
  expect(notes).toHaveValue('Short cuts');
});

it('says when the panel sizes were reset, and only then', async () => {
  localStorage.setItem('sam.editorDockLayout.appliedSizes', '{"timelineHeight":450}');
  fireEvent.click(tab('General'));
  fireEvent.click(screen.getByText('Reset panel sizes'));
  expect(localStorage.getItem('sam.editorDockLayout.appliedSizes')).not.toBeNull();
  fireEvent.click(screen.getByText('Save'));
  await waitFor(() => expect(afterSave).toHaveBeenCalledWith(true));
  expect(localStorage.getItem('sam.editorDockLayout.appliedSizes')).toBeNull();
});
