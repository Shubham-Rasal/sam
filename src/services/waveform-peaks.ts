/**
 * Main-process waveform peak generation with disk cache (used by audio:getWaveformPeaks IPC).
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { app } from 'electron';

const CACHE_VERSION = 'v3';

function getCacheDir(): string {
  return path.join(app.getPath('userData'), 'waveform-cache');
}

function cacheKey(filePath: string, mtimeMs: number, parts: (string | number)[]): string {
  const h = crypto.createHash('sha256');
  h.update(CACHE_VERSION);
  h.update('|');
  h.update(filePath);
  h.update('|');
  h.update(String(mtimeMs));
  for (const p of parts) {
    h.update('|');
    h.update(String(p));
  }
  return h.digest('hex');
}

export async function getWaveformPeaksCached(
  ffmpegBinary: string,
  payload: {
    filePath: string;
    trimStartSec: number;
    trimEndSecExclusive: number;
    timelineDurationSec: number;
    barCount: number;
  }
): Promise<number[]> {
  const { filePath, trimStartSec, trimEndSecExclusive, timelineDurationSec, barCount } = payload;
  const st = await fs.stat(filePath).catch(() => null);
  if (!st) {
    throw new Error('Waveform: file not found');
  }
  const key = cacheKey(filePath, st.mtimeMs, [
    trimStartSec,
    trimEndSecExclusive,
    timelineDurationSec,
    barCount,
  ]);
  const cacheDir = getCacheDir();
  const cachePath = path.join(cacheDir, `${key}.json`);
  try {
    const raw = await fs.readFile(cachePath, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length === barCount && parsed.every((x) => typeof x === 'number')) {
      return parsed as number[];
    }
  } catch {
    /* miss */
  }

  const peaks = await computePeaksFromFfmpeg(
    ffmpegBinary,
    filePath,
    trimStartSec,
    trimEndSecExclusive,
    timelineDurationSec,
    barCount
  );
  await fs.mkdir(cacheDir, { recursive: true });
  const tmp = `${cachePath}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(peaks), 'utf-8');
  await fs.rename(tmp, cachePath).catch(() => fs.writeFile(cachePath, JSON.stringify(peaks), 'utf-8'));
  return peaks;
}

async function computePeaksFromFfmpeg(
  ffmpegBinary: string,
  filePath: string,
  trimStartSec: number,
  trimEndSecExclusive: number,
  timelineDurationSec: number,
  barCount: number
): Promise<number[]> {
  const D_source = Math.max(0, trimEndSecExclusive - trimStartSec);
  const D_timeline = Math.max(timelineDurationSec, 1e-9);
  if (D_source <= 0 || barCount <= 0) {
    return Array(barCount).fill(0);
  }

  const ff = ffmpegBinary || 'ffmpeg';
  const buf = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const proc = spawn(
      ff,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-ss',
        String(trimStartSec),
        '-i',
        filePath,
        '-t',
        String(D_source),
        '-vn',
        '-ac',
        '1',
        '-ar',
        '44100',
        '-f',
        'f32le',
        '-',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    proc.stdout?.on('data', (d: Buffer) => chunks.push(d));
    proc.stderr?.on('data', () => undefined);
    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`ffmpeg exited ${code}`));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
    proc.on('error', reject);
  });

  const floatCount = Math.floor(buf.length / 4);
  const channel = new Float32Array(buf.buffer, buf.byteOffset, floatCount);

  const bars: number[] = [];
  for (let i = 0; i < barCount; i++) {
    const u0 = (i / barCount) * D_timeline;
    const u1 = ((i + 1) / barCount) * D_timeline;
    // `channel` already starts at trimStartSec because ffmpeg applies `-ss`/`-t`.
    // Map each timeline bar into this trimmed buffer's local [0..D_source] range.
    const s0 = (u0 / D_timeline) * D_source;
    const s1 = (u1 / D_timeline) * D_source;
    const barStart = Math.floor(s0 * 44100);
    let barEnd = Math.min(Math.floor(s1 * 44100), channel.length);
    if (barEnd <= barStart && barStart < channel.length) {
      barEnd = Math.min(barStart + 1, channel.length);
    }
    let sumSq = 0;
    let count = 0;
    for (let j = barStart; j < barEnd; j++) {
      const v = Math.abs(channel[j] ?? 0);
      sumSq += v * v;
      count += 1;
    }
    bars.push(count > 0 ? Math.sqrt(sumSq / count) : 0);
  }

  const sorted = [...bars].sort((a, b) => a - b);
  const p95Idx = Math.floor(sorted.length * 0.95);
  const p95 = Math.max(sorted[p95Idx] ?? sorted[0] ?? 0.001, 0.001);
  return bars.map((b) => Math.min(1, b / p95));
}

/** Clear old cache entries (optional housekeeping). */
export async function pruneWaveformCache(maxFiles = 5000): Promise<void> {
  const dir = getCacheDir();
  if (!fsSync.existsSync(dir)) return;
  const entries = await fs.readdir(dir);
  if (entries.length <= maxFiles) return;
  const toRemove = entries.slice(0, entries.length - maxFiles);
  for (const f of toRemove) {
    await fs.unlink(path.join(dir, f)).catch(() => undefined);
  }
}
