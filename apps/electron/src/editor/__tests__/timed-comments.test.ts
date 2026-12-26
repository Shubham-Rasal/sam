import { describe, expect, it } from 'vitest';
import { describeWhen, formatClock, messageTitle, readMessage, writeMessage } from '../../shared/timed-comments';
import { followRange, followTime } from '../follow-edits';
import { removeRange } from '../timeline-ops';
import type { Clip, EditSpec } from '../types';

describe('comments inside a message', () => {
  const comments = [
    { start: 72.4, end: 75, text: 'slower' },
    { start: 3.0333, text: 'cut   this\nword' },
  ];

  it('are written in time order and read back', () => {
    const message = writeMessage('  Tighten it ', comments);
    expect(message).toBe(
      'Tighten it\n\nComments on the video:\n- At 0:03.03: cut this word\n- From 1:12.40 to 1:15.00: slower'
    );
    expect(readMessage(message)).toEqual({
      text: 'Tighten it',
      comments: [{ start: 3.03, text: 'cut this word' }, { start: 72.4, end: 75, text: 'slower' }],
    });
  });

  it('can be the whole message, and then name the chat', () => {
    const message = writeMessage('', comments);
    expect(readMessage(message).text).toBe('');
    expect(messageTitle(message)).toBe('cut this word');
    expect(messageTitle('Hello\n there')).toBe('Hello there');
  });

  it('leave ordinary text alone', () => {
    for (const text of ['hi', 'x\n\nComments on the video:\nnot a list', 'Comments on the video:\n- maybe']) {
      expect(readMessage(text)).toEqual({ text, comments: [] });
    }
    expect(writeMessage('hi', [])).toBe('hi');
  });

  it('rounds without ever showing 60 seconds', () => {
    expect(formatClock(59.999)).toBe('1:00.00');
    expect(formatClock(3725, 0)).toBe('1:02:05');
    expect(describeWhen({ start: 12.4, end: 60 })).toBe('0:12.4 – 1:00');
  });
});

describe('comments follow the shot', () => {
  const clip = (id: string, at: number, start: number, end: number, extra: Partial<Clip> = {}): Clip => ({
    id, trackId: 'v1', videoPath: '/a.mp4', start, end, timelineStart: at, ...extra,
  });
  const spec = (...clips: Clip[]): EditSpec => ({
    tracks: [{ id: 'v1', type: 'video', name: 'Video 1', order: 0 } as EditSpec['tracks'][number]],
    clips, captions: [], overlays: [],
  });
  const whole = spec(clip('a', 0, 0, 20));

  it('when something earlier is cut out', () => {
    const cut = removeRange(whole, 2, 5, { ripple: true });
    expect(followTime(10, whole, cut)).toBeCloseTo(7);
    expect(followTime(1, whole, cut)).toBeCloseTo(1);
    // The moment itself is gone: the cut is where it was.
    expect(followTime(3, whole, cut)).toBeCloseTo(2);
    // Undo brings it back.
    expect(followTime(7, cut, whole)).toBeCloseTo(10);
  });

  it('when the speed changes', () => {
    expect(followTime(10, whole, spec(clip('a', 0, 0, 20, { speed: 2 })))).toBeCloseTo(5);
  });

  it('stays put when nothing it belongs to moved', () => {
    const c = { start: 4, end: 6 };
    expect(followRange(c, whole, whole)).toBe(c);
    expect(followTime(30, whole, whole)).toBe(20);
  });

  it('keeps only the start of a stretch that was cut out', () => {
    const cut = removeRange(whole, 2, 8, { ripple: true });
    const moved = followRange({ start: 3, end: 6 }, whole, cut);
    expect(moved.start).toBeCloseTo(2);
    expect(moved.end).toBeUndefined();
  });
});
