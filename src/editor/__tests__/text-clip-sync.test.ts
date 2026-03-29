import { describe, expect, it } from 'vitest';
import { applyTextClipUpdates } from '../text-clip-sync';
import type { TextClip } from '../types';

const base: TextClip = {
  id: 't1',
  trackId: 'tr1',
  start: 0,
  end: 4,
  mode: 'word_timed',
  text: 'one two three',
  words: [
    { text: 'one', start: 0, end: 1 },
    { text: 'two', start: 1, end: 2 },
    { text: 'three', start: 2, end: 4 },
  ],
};

describe('applyTextClipUpdates', () => {
  it('updates timed word strings when text changes and count matches', () => {
    const next = applyTextClipUpdates(base, { text: 'alpha beta gamma' });
    expect(next.text).toBe('alpha beta gamma');
    expect(next.words?.map((w) => w.text).join(' ')).toBe('alpha beta gamma');
    expect(next.words?.[0]?.start).toBe(0);
    expect(next.words?.[2]?.end).toBe(4);
  });

  it('redistributes timings when word count changes', () => {
    const next = applyTextClipUpdates(base, { text: 'only' });
    expect(next.words?.length).toBe(1);
    expect(next.words?.[0]?.text).toBe('only');
    expect(next.words?.[0]?.start).toBe(0);
    expect(next.words?.[0]?.end).toBe(4);
  });

  it('clears words when switching to block mode', () => {
    const next = applyTextClipUpdates(base, { mode: 'block', text: 'plain' });
    expect(next.mode).toBe('block');
    expect(next.words).toBeUndefined();
    expect(next.text).toBe('plain');
  });

  it('does not override explicit words from agent', () => {
    const w = [{ text: 'x', start: 0, end: 4 }];
    const next = applyTextClipUpdates(base, { text: 'ignored', words: w });
    expect(next.words).toEqual(w);
  });
});
