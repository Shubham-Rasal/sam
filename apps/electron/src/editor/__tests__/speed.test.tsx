/**
 * Guards for what keeps a long edit fast: unchanged items keep their object, a file is measured
 * once however many clips are cut from it, and only what plays near a frame is mounted.
 */
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isInFrameWindow } from '../compositions/MainComposition';
import { createEditStore } from '../edit-store';
import { normalizeSpec } from '../spec-utils';
import { Timeline } from '../Timeline';
import type { EditSpec } from '../types';
import { clearWaveformRendererCache, forgetPeaks, getClipPeaks, loadClipPeaks, preloadPeaks } from '../waveform-store';
import { PEAKS_PER_CHUNK, WAVEFORM_CHUNK_SECONDS } from '../../shared/waveform';

const drawn = vi.hoisted(() => ({ count: 0 }));
vi.mock('../TimelineItems', () => {
  const Item = (): null => {
    drawn.count += 1;
    return null;
  };
  return { VideoItem: Item, AudioItem: Item, TextItem: Item };
});

function longEdit(count: number): EditSpec {
  return normalizeSpec({
    tracks: [],
    clips: Array.from({ length: count }, (_, i) => ({
      id: `v${i}`, trackId: 'track_video_0', videoPath: '/a.mp4', mediaType: 'video', start: i, end: i + 1, timelineStart: i,
    })),
    audioClips: [],
    textClips: Array.from({ length: count }, (_, i) => ({
      id: `t${i}`, trackId: 'track_text_0', mode: 'block', text: `line ${i}`, start: i, end: i + 1,
    })),
    captions: [],
    overlays: [],
  } as unknown as EditSpec);
}

describe('unchanged items', () => {
  it('keep their object through an edit', () => {
    const store = createEditStore(longEdit(5));
    const before = store.getSpec();
    store.commit((s) => ({ ...s, textClips: s.textClips!.map((t) => (t.id === 't2' ? { ...t, text: 'new' } : t)) }));
    const after = store.getSpec();
    expect(after.textClips![2]).not.toBe(before.textClips![2]);
    for (const i of [0, 1, 3, 4]) expect(after.textClips![i]).toBe(before.textClips![i]);
    expect(after.clips[0]).toBe(before.clips[0]);
  });

  it('come back after the agent’s change is undone', () => {
    const store = createEditStore(longEdit(3));
    const before = store.getSpec();
    store.pushAgentSnapshot();
    store.commit((s) => ({ ...s, clips: [] }));
    store.agentUndo();
    expect(store.getSpec().clips).toEqual(before.clips);
  });
});

describe('timeline', () => {
  it('leaves the clips alone when only the playhead moves', () => {
    const spec = longEdit(200);
    const onChange = (): void => undefined;
    const ui = (time: number) => (
      <Timeline spec={spec} onChange={onChange} totalDuration={200} currentTime={time} pixelsPerSecond={20} timelineTransferSource="main" />
    );
    const { rerender } = render(ui(0));
    expect(drawn.count).toBeGreaterThan(20);
    drawn.count = 0;
    act(() => rerender(ui(1)));
    expect(drawn.count).toBe(0);
  });
});

describe('waveforms', () => {
  afterEach(() => {
    clearWaveformRendererCache();
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('read each part of a file once for every clip cut from it', async () => {
    const getWaveformChunk = vi.fn(async ({ index }: { index: number }) => new Float32Array(PEAKS_PER_CHUNK).fill(index + 1));
    (window as unknown as { electronAPI: unknown }).electronAPI = { getWaveformChunk };
    const file = '/a.mp4';
    expect(getClipPeaks(file, 10, 20)).toBeNull();
    await Promise.all([loadClipPeaks(file, 10, 20), loadClipPeaks(file, 30, 40)]);
    expect(getClipPeaks(file, 12, 15)).toHaveLength(300);
    expect(getWaveformChunk).toHaveBeenCalledTimes(1);
    const seam = WAVEFORM_CHUNK_SECONDS;
    await loadClipPeaks(file, seam - 5, seam + 5);
    expect(getWaveformChunk).toHaveBeenCalledTimes(2);
    const across = getClipPeaks(file, seam - 5, seam + 5)!;
    expect(across[0]).toBeCloseTo(0.5);
    expect(across[999]).toBe(1);
  });

  it('load ahead for the whole edit without reading anything twice', async () => {
    const getWaveformChunk = vi.fn(async () => new Float32Array(PEAKS_PER_CHUNK).fill(1));
    (window as unknown as { electronAPI: unknown }).electronAPI = { getWaveformChunk };
    const clips = Array.from({ length: 50 }, (_, i) => ({ filePath: '/c.mp4', from: i * 5, to: i * 5 + 5 }));
    await preloadPeaks(clips);
    await preloadPeaks(clips);
    expect(getWaveformChunk).toHaveBeenCalledTimes(Math.ceil(250 / WAVEFORM_CHUNK_SECONDS));
    expect(getClipPeaks('/c.mp4', 200, 201)).toHaveLength(100);
  });

  it('try again after a file could not be read', async () => {
    const getWaveformChunk = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue(new Float32Array(100).fill(1));
    (window as unknown as { electronAPI: unknown }).electronAPI = { getWaveformChunk };
    await expect(loadClipPeaks('/d.mp4', 0, 1)).rejects.toThrow('busy');
    expect(getClipPeaks('/d.mp4', 0, 1)).toBeNull();
    await loadClipPeaks('/d.mp4', 0, 1);
    expect(getClipPeaks('/d.mp4', 0, 1)?.[0]).toBe(1);
  });

  it('keep the new sound of a file that was written again while it was read', async () => {
    const answers: ((peaks: Float32Array) => void)[] = [];
    const getWaveformChunk = vi.fn(() => new Promise<Float32Array>((resolve) => answers.push(resolve)));
    (window as unknown as { electronAPI: unknown }).electronAPI = { getWaveformChunk };
    // Half of each file is loud, so the scaled peaks tell the two apart.
    const half = (loudFirst: boolean) => Float32Array.from({ length: 100 }, (_, i) => (i < 50 === loudFirst ? 1 : 0));
    const first = loadClipPeaks('/e.mp4', 0, 1);
    forgetPeaks('/e.mp4');
    const second = loadClipPeaks('/e.mp4', 0, 1);
    answers[1]!(half(false));
    await second;
    answers[0]!(half(true));
    await first;
    expect(getClipPeaks('/e.mp4', 0, 1)?.[0]).toBe(0);

    // The old answer coming first must neither be kept nor make a third read start.
    forgetPeaks('/e.mp4');
    const third = loadClipPeaks('/e.mp4', 0, 1);
    forgetPeaks('/e.mp4');
    const fourth = loadClipPeaks('/e.mp4', 0, 1);
    answers[2]!(half(true));
    await third;
    expect(getClipPeaks('/e.mp4', 0, 1)).toBeNull();
    const joined = loadClipPeaks('/e.mp4', 0, 1);
    expect(getWaveformChunk).toHaveBeenCalledTimes(4);
    answers[3]!(half(false));
    await Promise.all([fourth, joined]);
    expect(getClipPeaks('/e.mp4', 0, 1)?.[0]).toBe(0);
  });

  it('show silence past the end of a file', async () => {
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      getWaveformChunk: async () => new Float32Array(100).fill(0.5),
    };
    const file = '/b.mp4';
    await loadClipPeaks(file, 0, 2);
    const peaks = getClipPeaks(file, 0, 2)!;
    expect(peaks[50]).toBe(1);
    expect(peaks[150]).toBe(0);
  });
});

describe('what the picture mounts', () => {
  it('has every clip ready a second before it starts and until it ends', () => {
    for (const [from, duration] of [[0, 30], [85, 10], [89, 1], [90, 45], [119, 2], [400, 900]] as const) {
      for (let frame = Math.max(0, from - 30); frame < from + duration; frame++) {
        expect(isInFrameWindow(from, duration, Math.floor(frame / 90))).toBe(true);
      }
    }
    expect(isInFrameWindow(3000, 30, 0)).toBe(false);
    expect(isInFrameWindow(0, 30, 5)).toBe(false);
  });
});
