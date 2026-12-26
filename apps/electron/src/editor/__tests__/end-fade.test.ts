import { describe, expect, it } from 'vitest';
import { getEndFadeFrames } from '../compositions/MainComposition';
import type { Clip, ClipTransition } from '../types';

const clip = (outTransition?: ClipTransition): Clip => ({
  id: 'a',
  trackId: 'v',
  videoPath: '/a.mp4',
  start: 0,
  end: 2,
  timelineStart: 0,
  outTransition,
});

describe('fade at the end of a cut', () => {
  it('goes to black for as long as it was asked to', () => {
    expect(getEndFadeFrames(clip({ type: 'fade', durationSeconds: 1.2 }))).toBe(36);
  });
  it('never lasts longer than the clip', () => {
    expect(getEndFadeFrames(clip({ type: 'fade', durationSeconds: 5 }))).toBe(60);
  });
  it('leaves the end alone for a transition that needs a next clip', () => {
    expect(getEndFadeFrames(clip({ type: 'crossfade', durationSeconds: 1 }))).toBe(0);
    expect(getEndFadeFrames(clip())).toBe(0);
  });
});
