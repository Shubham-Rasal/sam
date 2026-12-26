import { describe, expect, it } from 'vitest';

import { compactTimeline } from '../../mcp/compact-timeline';

describe('timeline for agents', () => {
  it('names each file once and stays valid JSON', () => {
    const clip = (id: string, extra = {}) => ({ id, videoPath: '/a/long/path/A.mp4', mediaType: 'video', start: 0, end: 2, ...extra });
    const text = compactTimeline(
      JSON.stringify({
        spec: {
          tracks: [{ id: 't', type: 'audio', muted: true }],
          clips: [clip('c0'), clip('c1', { speed: 2 })],
          audioClips: [{ id: 's0', audioPath: '/a/long/path/A.mp4', volume: 1, start: 0 }],
          textClips: [],
        },
        currentTime: 3,
      })
    );
    expect(JSON.parse(text)).toEqual({
      files: { file1: '/a/long/path/A.mp4' },
      currentTime: 3,
      tracks: [{ id: 't', type: 'audio', muted: true }],
      clips: [
        { id: 'c0', file: 'file1', start: 0, end: 2 },
        { id: 'c1', file: 'file1', start: 0, end: 2, speed: 2 },
      ],
      audioClips: [{ id: 's0', file: 'file1', start: 0 }],
    });
  });
});
