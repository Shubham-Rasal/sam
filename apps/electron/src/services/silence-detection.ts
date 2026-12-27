/**
 * FFmpeg-based silence detection for the main process (IPC + bridge use).
 */
import { spawn } from 'node:child_process';
import fsSync from 'node:fs';

const NO_SOUND = 'This file has no sound, so there are no pauses to find.';

/** Stopped halfway: what ffmpeg found so far is not the whole answer, and the answer is kept on disk. */
const stopped = (signal: NodeJS.Signals | null) =>
  new Error(`ffmpeg was stopped before it had read the whole file (${signal})`);

export interface SilenceDetectOptions {
  filePath: string;
  noiseThresholdDb?: number;   // default -30
  minSilenceDuration?: number; // default 0.5
  clipStart?: number;          // trim start in source (seconds)
  clipEnd?: number;            // trim end in source (seconds)
}

export interface SilenceRegion {
  start: number;   // source-file seconds
  end: number;     // source-file seconds
  duration: number;
}

/**
 * Detect silence regions in a media file using ffmpeg's silencedetect filter.
 * Returns regions expressed in source-file seconds (same coordinate system as Clip.start/end).
 */
export async function detectSilenceRegions(
  ffmpegBinary: string,
  opts: SilenceDetectOptions
): Promise<SilenceRegion[]> {
  const {
    filePath,
    noiseThresholdDb = -30,
    minSilenceDuration = 0.5,
    clipStart = 0,
    clipEnd,
  } = opts;

  if (!fsSync.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const duration = clipEnd != null ? clipEnd - clipStart : undefined;

  const args: string[] = [
    '-hide_banner',
    '-loglevel', 'info',
  ];

  if (clipStart > 0) {
    args.push('-ss', String(clipStart));
  }

  args.push('-i', filePath);

  if (duration != null && duration > 0) {
    args.push('-t', String(duration));
  }

  args.push(
    '-vn',
    '-af', `silencedetect=noise=${noiseThresholdDb}dB:d=${minSilenceDuration}`,
    '-f', 'null',
    '-'
  );

  const ff = ffmpegBinary || 'ffmpeg';

  return new Promise((resolve, reject) => {
    const proc = spawn(ff, args);
    const stderrChunks: Buffer[] = [];

    proc.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
    proc.stdout.resume(); // drain stdout (it's /dev/null output but let's be safe)

    proc.on('error', reject);
    proc.on('close', (code, signal) => {
      if (code === null) {
        reject(stopped(signal));
        return;
      }
      const stderr = Buffer.concat(stderrChunks).toString('utf-8');
      const regions: SilenceRegion[] = [];

      let pendingStart: number | null = null;

      for (const line of stderr.split('\n')) {
        // silence_start: 3.5
        const startMatch = /silence_start:\s*(-?[\d.]+)/.exec(line);
        if (startMatch) {
          // Convert relative time (from -ss offset) back to source-file seconds. ffmpeg can report a
          // start slightly below zero for silence at the very beginning.
          pendingStart = Math.max(0, parseFloat(startMatch[1])) + clipStart;
          continue;
        }

        // silence_end: 5.2 | silence_duration: 1.7
        const endMatch = /silence_end:\s*([\d.]+)/.exec(line);
        if (endMatch && pendingStart !== null) {
          const end = parseFloat(endMatch[1]) + clipStart;
          const duration = end - pendingStart;
          if (duration > 0) {
            regions.push({ start: pendingStart, end, duration });
          }
          pendingStart = null;
        }
      }

      // Some ffmpeg versions exit non-zero with -f null, but the silencedetect output is still there.
      if (code && regions.length === 0) {
        if (/does not contain any stream/i.test(stderr)) {
          reject(new Error(NO_SOUND));
          return;
        }
        reject(new Error(stderr.trim().split('\n').pop() || `ffmpeg exited ${code}`));
        return;
      }
      resolve(regions);
    });
  });
}

/**
 * The level that separates pauses from speech, from the peak level (dB) of each short window of a recording:
 * just above the room noise, but always well below the voice.
 */
export function pickSilenceLevel(peaks: number[]): number {
  if (!peaks.length) return -30;
  const sorted = [...peaks].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
  const voice = at(0.8);
  return Math.round(Math.max(-60, Math.min(voice - 12, Math.max(voice - 22, at(0.1) + 8))));
}

/** The level under which this file is silent, dB: a fixed one misses every pause in a noisy room. */
export async function measureSilenceLevel(ffmpegBinary: string, filePath: string): Promise<number> {
  const RATE = 8000;
  const WINDOW = RATE / 20;
  const peaks: number[] = [];
  await new Promise<void>((resolve, reject) => {
    const proc = spawn(ffmpegBinary, ['-v', 'error', '-i', filePath, '-map', '0:a:0', '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-']);
    let rest = Buffer.alloc(0);
    let err = '';
    proc.stdout.on('data', (chunk: Buffer) => {
      rest = Buffer.concat([rest, chunk]);
      let at = 0;
      for (; at + WINDOW * 2 <= rest.length; at += WINDOW * 2) {
        let peak = 0;
        for (let i = 0; i < WINDOW; i++) peak = Math.max(peak, Math.abs(rest.readInt16LE(at + i * 2)));
        peaks.push(20 * Math.log10(peak / 32768 + 1e-5));
      }
      rest = rest.subarray(at);
    });
    proc.stderr.on('data', (chunk) => (err += String(chunk)));
    proc.on('error', reject);
    proc.on('close', (code, signal) => {
      if (code === null) reject(stopped(signal));
      else if (code) reject(new Error(/matches no streams/.test(err) ? NO_SOUND : err.trim()));
      else resolve();
    });
  });
  return pickSilenceLevel(peaks);
}
