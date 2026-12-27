import { chmod, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let dir = '';
vi.mock('electron', () => ({ app: { getPath: () => dir } }));

import { getWaveformChunk } from '../waveform-peaks';

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'sam-waveform-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

async function peaksWith(stderr: string): Promise<Float32Array> {
  const ffmpeg = path.join(dir, 'ffmpeg');
  await writeFile(ffmpeg, `#!/bin/sh\necho "${stderr}" >&2\nexit 1\n`);
  await chmod(ffmpeg, 0o755);
  return getWaveformChunk(ffmpeg, ffmpeg, 0);
}

const savedFiles = () => readdir(path.join(dir, 'waveform-cache')).catch(() => []);

it('does not save a failed run as silence', async () => {
  await expect(peaksWith('Resource temporarily unavailable')).rejects.toThrow('Resource temporarily unavailable');
  expect(await savedFiles()).toEqual([]);
});

it('saves a flat waveform for a file without sound', async () => {
  expect(await peaksWith('Output file does not contain any stream')).toHaveLength(0);
  expect(await savedFiles()).toHaveLength(1);
});
