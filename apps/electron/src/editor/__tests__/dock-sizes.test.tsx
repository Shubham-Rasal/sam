import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import type { DockviewApi } from 'dockview';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetAppliedSizes, loadAppliedSizes } from '../dock-layout-persistence';
import { EditorLayout, type EditorLayoutProps } from '../EditorLayout';

/** The sizes the timeline and the media panel were given after the arrangement was restored or built. */
let resized: object[] = [];
let api: DockviewApi;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  resized = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const watch = (ready: DockviewApi) => {
  api = ready;
  api.onDidAddPanel((panel) => {
    if (panel.id === 'timeline' || panel.id === 'clipbin') {
      const { setSize } = panel.group.api;
      panel.group.api.setSize = (size) => {
        resized.push(size);
        setSize.call(panel.group.api, size);
      };
    }
  });
};

const layout = (props: Partial<EditorLayoutProps>) => (
  <EditorLayout
    panelVisibility={{ ai: true, media: true, transcript: true, timeline: true }}
    mediaWidth={260}
    timelineHeight={340}
    onDockApiReady={watch}
    leftPanel={null}
    centerPanel={null}
    propertiesPanel={null}
    transport={null}
    timeline={null}
    {...props}
  />
);

/** Changes the arrangement and waits until it has been saved. */
const save = async () => {
  await act(() => vi.advanceTimersByTimeAsync(3000));
  await act(async () => {
    const playground = api.getPanel('playground');
    if (playground) playground.api.close();
    else api.addPanel({ id: 'playground', component: 'playground' });
    await vi.advanceTimersByTimeAsync(1000);
  });
};

it('applies a size changed while the editor was closed, once', async () => {
  render(layout({}));
  await save();
  expect(loadAppliedSizes()).toEqual({ mediaWidth: 260, timelineHeight: 340 });
  cleanup();
  expect(resized).toEqual([{ height: 340 }, { width: 260 }]);
  resized = [];

  render(layout({}));
  expect(resized).toEqual([]);
  cleanup();

  render(layout({ timelineHeight: 450 }));
  expect(resized).toEqual([{ height: 450 }]);
  await save();
  cleanup();

  render(layout({ timelineHeight: 450 }));
  expect(resized).toEqual([{ height: 450 }]);
});

it('applies sizes while the editor is open, and waits for a hidden panel', () => {
  const visibility = { ai: true, media: false, transcript: true, timeline: true };
  const { rerender } = render(layout({ panelVisibility: visibility }));
  resized = [];
  rerender(layout({ panelVisibility: visibility, timelineHeight: 450, mediaWidth: 300 }));
  expect(resized).toEqual([{ height: 450 }]);
  rerender(layout({ timelineHeight: 450, mediaWidth: 300 }));
  expect(resized).toEqual([{ height: 450 }, { width: 300 }]);
});

it('puts dragged dividers back after a reset, with the editor open or closed', async () => {
  const { rerender } = render(layout({}));
  await save();
  resized = [];
  rerender(layout({ sizesResetSeq: 1 }));
  expect(resized).toEqual([{ height: 340 }, { width: 260 }]);
  await save();
  cleanup();
  resized = [];
  forgetAppliedSizes();
  render(layout({}));
  expect(resized).toEqual([{ height: 340 }, { width: 260 }]);
});
