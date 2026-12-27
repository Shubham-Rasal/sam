import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';

import { frameTimeoutMs, noSpaceMessage, totalFileSize } from '../export-limits';

it('gives a frame longer when there is more footage to copy', () => {
  expect(frameTimeoutMs(0)).toBe(60_000);
  // 15 GB at 400 MB/s is 38 s, and at 30 MB/s it is more than 8 minutes.
  expect(frameTimeoutMs(15e9)).toBeGreaterThan(500_000);
  expect(Number.isInteger(frameTimeoutMs(12_345))).toBe(true);
});

it('blames the disk only when the copy did not fit', () => {
  expect(noSpaceMessage(1e9, 2e9)).toBeNull();
  expect(noSpaceMessage(15e9, Infinity)).toBeNull();
  expect(noSpaceMessage(15e9, 3.2e9)).toContain('15.0 GB');
});

it('adds up the files and skips the ones that are gone', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sam-size-'));
  try {
    await writeFile(path.join(dir, 'a'), 'abc');
    await writeFile(path.join(dir, 'b'), 'de');
    expect(await totalFileSize([path.join(dir, 'a'), path.join(dir, 'b'), path.join(dir, 'gone')])).toBe(5);
  } finally {
    await rm(dir, { recursive: true });
  }
});
