import { describe, expect, it, vi } from 'vitest';
import { slicePeaks } from '../AudioWaveform';
import { audioFadeGain } from '../compositions/MainComposition';
import { createEditStore } from '../edit-store';
import { isTypingTarget, matchShortcut } from '../editor-shortcuts';
import { createDefaultTracks } from '../spec-utils';
import type { EditSpec } from '../types';

describe('shortcuts', () => {
  it('keeps Command combinations apart from the bare letters', () => {
    expect(matchShortcut({ key: 's' })).toBe('split');
    expect(matchShortcut({ key: 's', metaKey: true })).toBe('save');
    expect(matchShortcut({ key: 'k' })).toBe('shuttle-stop');
    expect(matchShortcut({ key: 'k', metaKey: true })).toBe('split');
    expect(matchShortcut({ key: 'c', metaKey: true })).toBe('copy');
    expect(matchShortcut({ key: 'Z', metaKey: true, shiftKey: true })).toBe('redo');
    expect(matchShortcut({ key: 'Backspace', shiftKey: true })).toBe('ripple-delete');
  });
  it('understands Option on a Mac, where it types symbols', () => {
    expect(matchShortcut({ key: 'ß', code: 'KeyS', altKey: true })).toBe('split-all');
  });
  it('ignores combinations it does not own', () => {
    expect(matchShortcut({ key: 'i', metaKey: true })).toBeNull();
    expect(matchShortcut({ key: 'q', metaKey: true })).toBeNull();
  });
  it('leaves text fields alone but not sliders', () => {
    const range = Object.assign(document.createElement('input'), { type: 'range' });
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true);
    expect(isTypingTarget(document.createElement('input'))).toBe(true);
    expect(isTypingTarget(range)).toBe(false);
  });
});

describe('undo history', () => {
  const spec: EditSpec = { tracks: createDefaultTracks(), clips: [], captions: [], overlays: [] };
  const caption = (text: string) => (s: EditSpec) => ({
    ...s,
    textClips: [{ id: 'c', trackId: 'track_text_0', mode: 'block' as const, text, start: 0, end: 1 }],
  });

  it('makes one undo step out of a drag', () => {
    vi.useFakeTimers();
    const store = createEditStore(spec);
    for (const t of ['a', 'b', 'c']) store.commit(caption(t), { coalesceKey: 'drag' });
    vi.advanceTimersByTime(2000);
    store.commit(caption('d'), { coalesceKey: 'drag' });
    store.undo();
    expect(store.getSpec().textClips![0]!.text).toBe('c');
    store.undo();
    expect(store.getSpec().textClips ?? []).toHaveLength(0);
    vi.useRealTimers();
  });
  it('adds no step when nothing changed', () => {
    const store = createEditStore(spec);
    store.commit((s) => s);
    store.commit(caption('a'));
    store.undo();
    expect(store.getSpec().textClips ?? []).toHaveLength(0);
  });
});

describe('sound', () => {
  it('fades in and out', () => {
    expect(audioFadeGain(0, 90, 30, 30)).toBe(0);
    expect(audioFadeGain(15, 90, 30, 30)).toBeCloseTo(0.5, 1);
    expect(audioFadeGain(45, 90, 30, 30)).toBe(1);
    expect(audioFadeGain(89, 90, 30, 30)).toBeLessThan(0.1);
  });
  it('cuts the visible part out of a loaded waveform', () => {
    const loaded = { from: 0, to: 10, peaks: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] } as Parameters<typeof slicePeaks>[0];
    expect(slicePeaks(loaded, 2, 5)).toEqual([2, 3, 4]);
  });
});
