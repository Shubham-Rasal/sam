import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { ChatItem } from '../../shared/agent-chat';
import { describeStep, groupSteps, readOutput, stepMedia, summarizeSteps, type StepEntry, type StepItem } from '../agent-steps';
import { MediaViewerProvider } from '../ChatMedia';
import { Steps } from '../ChatSteps';

let next = 0;
const tool = (name: string, rest: Partial<StepItem> = {}): StepItem => ({ kind: 'tool', id: `t${next++}`, name, status: 'completed', ...rest });
const frame = (n: number) =>
  tool('extract_frame', { input: { path: '/p/a.mp4', timeSeconds: n }, output: JSON.stringify({ path: `/p/f${n}.jpg`, timeSeconds: n, success: true }) });
const entries = (items: ChatItem[]) => items.map((item, index) => ({ item, index })) as StepEntry[];

describe('steps in words', () => {
  it('groups tool calls and thoughts in a row, and leaves messages and plans apart', () => {
    const plan = tool('propose_plan', { input: { title: 'x', steps: ['a'] } });
    const blocks = groupSteps([
      { kind: 'user', text: 'hi' }, frame(0), { kind: 'reasoning', text: 'hm' }, frame(1), { kind: 'text', text: 'ok' }, frame(2), plan,
    ]);
    expect(blocks.map((b) => ('steps' in b ? b.steps.length : b.item.kind))).toEqual(['user', 3, 'text', 1, 'tool']);
  });

  it('sums up what was done', () => {
    const steps = [
      frame(0), frame(1), tool('Read', { input: { file_path: '/p/x.jpg' } }), tool('Bash', { input: { command: 'ls' } }),
      tool('move_clip'), tool('move_clip'), tool('get_timeline'), tool('get_timeline'),
    ];
    expect(summarizeSteps(steps)).toBe('Looked at 3 pictures, ran a command, moved 2 clips, looked at the timeline');
    expect(describeStep('extract_frame', { path: '/p/a.mp4', timeSeconds: 62 }, true)).toBe('Looked at 1:02 of a.mp4');
  });

  it('finds pictures and video a step looked at or made, not the ones that went in', () => {
    const paths = (item: StepItem) => stepMedia(item).map((m) => `${m.kind} ${m.path}`);
    expect(paths(frame(3))).toEqual(['image /p/f3.jpg']);
    expect(paths(tool('Read', { input: { file_path: '/p/x.PNG' } }))).toEqual(['image /p/x.PNG']);
    expect(paths(tool('extract_video_clip', { output: '{"path":"/p/c.mp4"}' }))).toEqual(['video /p/c.mp4']);
    // The answer names the file that was examined, not a new one.
    for (const name of ['find_silent_sections', 'get_media_info', 'get_transcript', 'transcribe_clip']) {
      expect(paths(tool(name, { output: '{"path":"/p/source.mp4"}' }))).toEqual([]);
    }
    expect(paths(tool('shot', { images: ['/p/s.png'] }))).toEqual(['image /p/s.png']);
    expect(paths(tool('add_clip', { input: { path: '/p/x.jpg' }, output: '{"ok":true}' }))).toEqual([]);
    expect(paths(tool('Read', { input: { file_path: '/p/x.jpg' }, status: 'error' }))).toEqual([]);
  });

  it('reads an answer as rows, and shortened JSON as text', () => {
    expect(readOutput('{"ok":true,"clipCount":6,"specHash":"x"}').fields).toEqual([{ label: 'Clip count', value: '6' }]);
    expect(readOutput('{"a": "b\n… (shortened)')).toEqual({ fields: null, text: '{"a": "b\n… (shortened)' });
  });
});

describe('steps in the chat', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; };
    Object.assign(window, { electronAPI: { getFileUrl: (p: string) => `asset://local${p}` } });
  });
  afterEach(() => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });
  const ui = (items: ChatItem[], live = false) => (
    <MediaViewerProvider>
      <Steps steps={entries(items)} live={live} />
    </MediaViewerProvider>
  );

  it('folds several steps into one line, with their pictures still in view', () => {
    render(ui([frame(0), frame(1), tool('Bash', { input: { command: 'ls' }, status: 'error', error: 'nope' })]));
    const head = screen.getByRole('button', { name: /Looked at 2 pictures, ran a command/ });
    expect(head).toHaveAttribute('aria-expanded', 'false');
    expect(head).toHaveTextContent('1 failed');
    expect(screen.getAllByRole('button', { name: /^Open f/ })).toHaveLength(2);
    fireEvent.click(head);
    fireEvent.click(screen.getByRole('button', { name: /Ran a command · failed/ }));
    expect(screen.getByText('nope')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Open f/ })).toHaveLength(2);
  });

  it('shows what is happening now while the agent works', () => {
    render(ui([frame(0), tool('move_clip', { input: { timelineStart: 90 }, status: 'running' })], true));
    expect(screen.getByRole('button', { name: /Moving a clip to 1:30.*2 steps/ })).toBeInTheDocument();
  });

  it('stays open when more steps join one that was opened', () => {
    const first = tool('Bash', { input: { command: 'ls' }, output: 'a.mp4' });
    const { rerender } = render(ui([first], true));
    fireEvent.click(screen.getByRole('button', { name: /Ran a command/ }));
    rerender(ui([first, tool('get_timeline')], true));
    expect(screen.getByText('a.mp4')).toBeInTheDocument();
  });

  it('opens a picture in full and goes through the others', () => {
    render(ui([frame(0), frame(1)]));
    fireEvent.click(screen.getByRole('button', { name: 'Open f0.jpg' }));
    const viewer = screen.getByRole('dialog');
    expect(within(viewer).getByRole('img')).toHaveAttribute('src', expect.stringContaining('/p/f0.jpg'));
    fireEvent.keyDown(viewer, { key: 'ArrowRight' });
    expect(within(viewer).getByRole('img')).toHaveAttribute('src', expect.stringContaining('/p/f1.jpg'));
    expect(within(viewer).getByRole('button', { name: 'Next' })).toBeDisabled();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('leaves out a picture whose file is gone', () => {
    const { container } = render(ui([frame(0)]));
    fireEvent.error(container.querySelector('img')!);
    expect(screen.queryByRole('button', { name: /^Open f/ })).not.toBeInTheDocument();
  });
});
