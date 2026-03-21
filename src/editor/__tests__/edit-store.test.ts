import { describe, it, expect } from 'vitest';
import { createEditStore } from '../edit-store';
import { createDefaultTracks } from '../spec-utils';
import type { EditSpec } from '../types';

const emptySpec: EditSpec = {
  tracks: createDefaultTracks(),
  clips: [],
  captions: [],
  overlays: [],
  textClips: [],
};

describe('createEditStore', () => {
  it('commits and updates spec', () => {
    const store = createEditStore(emptySpec);
    expect(store.getSpec().clips.length).toBe(0);
    store.commit((prev) => ({
      ...prev,
      clips: [
        {
          id: 'c1',
          trackId: 'track_video_0',
          videoPath: '/v.mp4',
          start: 0,
          end: 10,
          timelineStart: 0,
        },
      ],
    }));
    expect(store.getSpec().clips.length).toBe(1);
    expect(store.getSpec().clips[0]!.id).toBe('c1');
  });

  it('undo and redo', () => {
    const store = createEditStore(emptySpec);
    store.commit((p) => ({
      ...p,
      clips: [
        {
          id: 'a',
          trackId: 'track_video_0',
          videoPath: '/a.mp4',
          start: 0,
          end: 5,
          timelineStart: 0,
        },
      ],
    }));
    store.commit((p) => ({
      ...p,
      clips: [
        ...p.clips,
        {
          id: 'b',
          trackId: 'track_video_0',
          videoPath: '/b.mp4',
          start: 0,
          end: 5,
          timelineStart: 5,
        },
      ],
    }));
    expect(store.getSpec().clips.length).toBe(2);
    store.undo();
    expect(store.getSpec().clips.length).toBe(1);
    store.redo();
    expect(store.getSpec().clips.length).toBe(2);
  });

  it('agent undo restores snapshot', () => {
    const store = createEditStore(emptySpec);
    store.commit((p) => ({
      ...p,
      clips: [
        {
          id: 'x',
          trackId: 'track_video_0',
          videoPath: '/x.mp4',
          start: 0,
          end: 1,
          timelineStart: 0,
        },
      ],
    }));
    store.pushAgentSnapshot();
    store.commit((p) => ({
      ...p,
      clips: [
        ...p.clips,
        {
          id: 'y',
          trackId: 'track_video_0',
          videoPath: '/y.mp4',
          start: 0,
          end: 1,
          timelineStart: 1,
        },
      ],
    }));
    expect(store.getSpec().clips.length).toBe(2);
    store.agentUndo();
    expect(store.getSpec().clips.length).toBe(1);
    expect(store.getSpec().clips[0]!.id).toBe('x');
  });

  it('loadProject resets history', () => {
    const store = createEditStore(emptySpec);
    store.commit((p) => ({
      ...p,
      clips: [
        {
          id: 'z',
          trackId: 'track_video_0',
          videoPath: '/z.mp4',
          start: 0,
          end: 1,
          timelineStart: 0,
        },
      ],
    }));
    store.loadProject(emptySpec);
    expect(store.getSpec().clips.length).toBe(0);
    expect(store.getCanUndo()).toBe(false);
  });
});
