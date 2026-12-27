/**
 * Keeps the results of slow work on a media file (transcripts, silence) on disk, so asking the same
 * question about the same file again is instant. A file that changed has a new key.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { app } from 'electron';

const VERSION = 1;
const running = new Map<string, Promise<unknown>>();

export async function cachedMediaResult<T>(
  kind: string,
  mediaPath: string,
  params: unknown,
  compute: () => Promise<T>
): Promise<T> {
  const st = await fs.stat(mediaPath).catch(() => null);
  if (!st) return compute();
  const key = crypto
    .createHash('sha256')
    .update(JSON.stringify([VERSION, kind, mediaPath, st.mtimeMs, st.size, params]))
    .digest('hex');
  // Two requests for the same thing share one run.
  const same = running.get(key) as Promise<T> | undefined;
  if (same) return same;
  const job = readOrCompute(`${kind}-${key}.json`, compute).finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

async function readOrCompute<T>(name: string, compute: () => Promise<T>): Promise<T> {
  const dir = path.join(app.getPath('userData'), 'media-results');
  const file = path.join(dir, name);
  try {
    return (JSON.parse(await fs.readFile(file, 'utf-8')) as { result: T }).result;
  } catch {
    // Not kept yet.
  }
  const result = await compute();
  try {
    await fs.mkdir(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ result }));
    await fs.rename(tmp, file);
  } catch (err) {
    console.warn('[media-results] could not store a result:', err);
  }
  return result;
}
