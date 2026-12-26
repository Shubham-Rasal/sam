import { describe, expect, it } from 'vitest';
import { getAudioClipWaveformTrimSeconds } from '../media-utils';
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
    // 0.05 s is 1.5 frames at 30 fps, which rounds up to 2; 1.05 s is 31.5, which rounds to 32.
    expect(trimStartSec).toBeCloseTo(0.066667, 5);
    expect(trimEndSecExclusive).toBeCloseTo(1.066667, 5);
  });
});
