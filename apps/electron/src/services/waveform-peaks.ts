/**
 * Loudness of an audio or video file for the timeline waveforms (audio:getWaveformChunk IPC).
 *
 * A file is measured once, in parts of two minutes, and each part is kept on disk. Every clip cut
 * from the file draws from the same parts, so splitting and trimming never read the media again.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { app } from 'electron';
import { PEAKS_PER_SECOND, WAVEFORM_CHUNK_SECONDS } from '../shared/waveform';

const CACHE_VERSION = 'v5';
/** A part takes one core about a third of a second, so a long file is ready sooner on half the cores. */
const MAX_CONCURRENT_DECODES = Math.min(8, Math.max(2, Math.floor(os.availableParallelism() / 2)));
/** Plenty for loudness, and five times less data to go through than the original sound. */
const SAMPLE_RATE = 8000;
const SAMPLES_PER_PEAK = SAMPLE_RATE / PEAKS_PER_SECOND;

const inFlight = new Map<string, Promise<Float32Array>>();
let active = 0;
const waiting: Array<() => void> = [];

/** Loudness (RMS, 0–1) of each hundredth of a second of 16-bit mono sound. */
export function peaksFromPcm(pcm: Buffer): Float32Array {
  const samples = Math.floor(pcm.length / 2);
  const peaks = new Float32Array(Math.ceil(samples / SAMPLES_PER_PEAK));
  for (let i = 0; i < peaks.length; i++) {
    const from = i * SAMPLES_PER_PEAK;
    const to = Math.min(samples, from + SAMPLES_PER_PEAK);
    let sum = 0;
    for (let j = from; j < to; j++) {
      const v = pcm.readInt16LE(j * 2) / 32768;
      sum += v * v;
    }
    peaks[i] = Math.sqrt(sum / (to - from));
  }
  return peaks;
}

/** Peaks of part number `index` of a file. Empty past its end, or when it has no sound. */
export async function getWaveformChunk(ffmpegBinary: string, filePath: string, index: number): Promise<Float32Array> {
  const st = await fs.stat(filePath).catch(() => null);
  if (!st || !Number.isInteger(index) || index < 0) return new Float32Array(0);
  const key = crypto
    .createHash('sha256')
    .update([CACHE_VERSION, filePath, st.mtimeMs, st.size, index].join('|'))
    .digest('hex');
  const running = inFlight.get(key);
  if (running) return running;
  const job = readOrMeasure(ffmpegBinary, filePath, index, key).finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

async function readOrMeasure(ffmpegBinary: string, filePath: string, index: number, key: string): Promise<Float32Array> {
  const dir = path.join(app.getPath('userData'), 'waveform-cache');
  const cachePath = path.join(dir, `${key}.f32`);
  const cached = await fs.readFile(cachePath).catch(() => null);
  if (cached && cached.length % 4 === 0) {
    const copy = new Uint8Array(cached);
    return new Float32Array(copy.buffer);
  }

  if (active >= MAX_CONCURRENT_DECODES) await new Promise<void>((resolve) => waiting.push(resolve));
  active += 1;
  try {
    const pcm = await decodePcm(ffmpegBinary, filePath, index);
    const peaks = peaksFromPcm(pcm);
    // A waveform that cannot be kept is measured again next time; it is still shown now.
    try {
      await fs.mkdir(dir, { recursive: true });
      const tmp = `${cachePath}.${process.pid}.tmp`;
      await fs.writeFile(tmp, Buffer.from(peaks.buffer));
      await fs.rename(tmp, cachePath);
    } catch (err) {
      console.warn('[waveform] could not store peaks:', err);
    }
    return peaks;
  } finally {
    active -= 1;
    waiting.shift()?.();
  }
}

/** A file without sound gives an empty buffer. Any other failure rejects, so it is never kept as silence. */
function decodePcm(ffmpegBinary: string, filePath: string, index: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const out: Buffer[] = [];
    const errors: Buffer[] = [];
    const proc = spawn(
      ffmpegBinary || 'ffmpeg',
      [
        '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-ss', String(index * WAVEFORM_CHUNK_SECONDS),
        '-t', String(WAVEFORM_CHUNK_SECONDS),
        '-i', filePath,
        '-vn', '-sn', '-dn', '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', '-',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    proc.stdout.on('data', (d: Buffer) => out.push(d));
    proc.stderr.on('data', (d: Buffer) => errors.push(d));
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) return resolve(Buffer.concat(out));
      const text = Buffer.concat(errors).toString('utf-8').replace(/\s+/g, ' ').trim().slice(0, 400);
      if (/does not contain any stream|matches no streams/i.test(text)) return resolve(Buffer.alloc(0));
      reject(new Error(`ffmpeg exit ${code} (${filePath}): ${text || 'no stderr'}`));
    });
  });
}
