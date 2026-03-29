import { describe, expect, it } from 'vitest';
import { createDefaultTracks, deleteTrackFromSpec, canDeleteTrack } from '../spec-utils';
import type { EditSpec } from '../types';

const baseSpec: EditSpec = {
  tracks: createDefaultTracks(),
  clips: [],
  captions: [],
  overlays: [],
  textClips: [],
  audioClips: [],
};

describe('deleteTrackFromSpec', () => {
  it('refuses last video track', () => {
    const r = deleteTrackFromSpec(baseSpec, 'track_video_0');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/last video/i);
  });

  it('removes a second video track and clips on it', () => {
    const spec: EditSpec = {
      ...baseSpec,
      tracks: [
        ...createDefaultTracks(),
        { id: 'track_video_1', type: 'video', name: 'Video 2', order: 1 },
      ],
      clips: [
        {
          id: 'c1',
          trackId: 'track_video_1',
          videoPath: '/x/a.mp4',
          start: 0,
          end: 5,
          timelineStart: 0,
        },
      ],
    };
    const r = deleteTrackFromSpec(spec, 'track_video_1');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.spec.clips).toHaveLength(0);
      expect(getVideoTrackIds(r.spec)).not.toContain('track_video_1');
    }
  });

  it('removes linked audio when deleting a video track with those clips', () => {
    const spec: EditSpec = {
      ...baseSpec,
      tracks: [
        ...createDefaultTracks(),
        { id: 'track_video_1', type: 'video', name: 'Video 2', order: 1 },
      ],
      clips: [
        {
          id: 'v1',
          trackId: 'track_video_1',
          videoPath: '/x/a.mp4',
          start: 0,
          end: 5,
          timelineStart: 0,
        },
      ],
      audioClips: [
        {
          id: 'a1',
          trackId: 'track_audio_0',
          audioPath: '/x/a.mp4',
          start: 0,
          end: 5,
          linkedClipId: 'v1',
        },
      ],
    };
    const r = deleteTrackFromSpec(spec, 'track_video_1');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.spec.audioClips ?? []).toHaveLength(0);
    }
  });
});

describe('canDeleteTrack', () => {
  it('is false for the only video track', () => {
    expect(canDeleteTrack(baseSpec, 'track_video_0')).toBe(false);
  });

  it('is true for a second video track', () => {
    const spec: EditSpec = {
      ...baseSpec,
      tracks: [
        ...createDefaultTracks(),
        { id: 'track_video_1', type: 'video', name: 'Video 2', order: 1 },
      ],
    };
    expect(canDeleteTrack(spec, 'track_video_1')).toBe(true);
  });
});

function getVideoTrackIds(spec: EditSpec): string[] {
  return (spec.tracks ?? []).filter((t) => t.type === 'video').map((t) => t.id);
}
