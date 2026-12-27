// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const dirs = vi.hoisted(() => ({ userData: '' }));
vi.mock('electron', () => ({ app: { getPath: () => dirs.userData } }));

import { cachedMediaResult } from '../media-result-cache';
import { detectSilenceRegions, measureSilenceLevel } from '../silence-detection';
import { peaksFromPcm } from '../waveform-peaks';

let root = '';
beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'sam-media-cache-'));
  dirs.userData = root;
});
afterAll(() => fs.rm(root, { recursive: true, force: true }));

describe('results kept per media file', () => {
  it('does the work once, and again when the file or the question changes', async () => {
    const file = path.join(root, 'a.mp4');
    await fs.writeFile(file, 'one');
    const work = vi.fn(async () => [{ text: 'hello', start: 0, end: 1 }]);
    const [a, b] = await Promise.all([
      cachedMediaResult('transcript', file, ['m', 0, 5], work),
      cachedMediaResult('transcript', file, ['m', 0, 5], work),
    ]);
    expect(a).toEqual(b);
    expect(await cachedMediaResult('transcript', file, ['m', 0, 5], work)).toEqual(a);
    expect(work).toHaveBeenCalledTimes(1);
    await cachedMediaResult('transcript', file, ['m', 0, 9], work);
    expect(work).toHaveBeenCalledTimes(2);
    await fs.writeFile(file, 'changed');
    await cachedMediaResult('transcript', file, ['m', 0, 5], work);
    expect(work).toHaveBeenCalledTimes(3);
  });

  it('does not keep a failure', async () => {
    const file = path.join(root, 'b.mp4');
    await fs.writeFile(file, 'x');
    await expect(cachedMediaResult('silence', file, [], () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(await cachedMediaResult('silence', file, [], async () => 7)).toBe(7);
  });
});

describe('loudness of a file', () => {
  it('gives a hundred values per second', () => {
    const pcm = Buffer.alloc(8000 * 2 * 2);
    for (let i = 8000; i < 16000; i++) pcm.writeInt16LE(i % 2 ? 16384 : -16384, i * 2);
    const peaks = peaksFromPcm(pcm);
    expect(peaks).toHaveLength(200);
    expect(peaks[50]).toBe(0);
    expect(peaks[150]).toBeCloseTo(0.5, 4);
  });
});

describe('silence in a file', () => {
  it('is not known when ffmpeg was stopped halfway', async () => {
    const file = path.join(root, 'stopped.mp4');
    const ffmpeg = path.join(root, 'ffmpeg');
    await fs.writeFile(file, '');
    await fs.writeFile(ffmpeg, '#!/bin/sh\necho "silence_start: 1" >&2\necho "silence_end: 2" >&2\nkill -9 $$\n', { mode: 0o755 });
    await expect(detectSilenceRegions(ffmpeg, { filePath: file })).rejects.toThrow('SIGKILL');
    await expect(measureSilenceLevel(ffmpeg, file)).rejects.toThrow('SIGKILL');
  });
});
