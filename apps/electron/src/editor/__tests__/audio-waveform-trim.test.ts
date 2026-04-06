import { describe, expect, it } from 'vitest';
import {
  getAudioClipWaveformTrimSeconds,
  splitAudioClipAtTimeline,
  TIMELINE_FPS,
} from '../media-utils';
import type { AudioClip } from '../types';

describe('getAudioClipWaveformTrimSeconds', () => {
  it('matches Remotion frame rounding (MainComposition)', () => {
    const clip: AudioClip = {
      id: 'a1',
      trackId: 'at1',
      audioPath: '/x.wav',
      start: 0,
      end: 1,
      trimBefore: 0.05,
    };
    const { trimStartSec, trimEndSecExclusive } = getAudioClipWaveformTrimSeconds(clip);
    const tb = Math.round((clip.trimBefore ?? 0) * TIMELINE_FPS);
    const ta = Math.round(((clip.trimBefore ?? 0) + (clip.end - clip.start)) * TIMELINE_FPS);
    expect(trimStartSec).toBe(tb / TIMELINE_FPS);
    expect(trimEndSecExclusive).toBe(ta / TIMELINE_FPS);
    expect(trimEndSecExclusive - trimStartSec).toBe((ta - tb) / TIMELINE_FPS);
  });
});

describe('splitAudioClipAtTimeline', () => {
  it('keeps source trim length equal to timeline length for each half', () => {
    const base: AudioClip = {
      id: 'a1',
      trackId: 'at1',
      audioPath: '/x.wav',
      start: 10,
      end: 20,
      trimBefore: 2,
      trimAfter: 12,
    };
    const pair = splitAudioClipAtTimeline(base, 14);
    expect(pair).not.toBeNull();
    const [first, second] = pair!;
    expect(first.start).toBe(10);
    expect(first.end).toBe(14);
    expect(first.trimBefore).toBe(2);
    expect(first.trimAfter).toBe(6);
    expect(first.end - first.start).toBeCloseTo(first.trimAfter! - first.trimBefore!);

    expect(second.start).toBe(14);
    expect(second.end).toBe(20);
    expect(second.trimBefore).toBe(6);
    expect(second.trimAfter).toBe(12);
    expect(second.end - second.start).toBeCloseTo(second.trimAfter! - second.trimBefore!);
  });
});
