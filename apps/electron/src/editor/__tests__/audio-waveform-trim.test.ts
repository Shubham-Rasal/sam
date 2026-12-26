import { describe, expect, it } from 'vitest';
import {
  getAudioClipWaveformTrimSeconds,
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
