/**
 * FFmpeg-based silence detection for the main process (IPC + bridge use).
 */
import { spawn } from 'node:child_process';
import fsSync from 'node:fs';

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

/** The silent stretches that fall inside a clip and are long enough to cut with this much padding. */
export function silenceWithinClip(
  regions: SilenceRegion[],
  clip: { start: number; end: number },
  paddingSec: number
): SilenceRegion[] {
  return regions
    .map((r) => {
      const start = Math.max(clip.start, r.start);
      const end = Math.min(clip.end, r.end);
      return { start, end, duration: end - start };
    })
    .filter((r) => r.duration - 2 * paddingSec >= 0.01);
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
    proc.on('close', (code) => {
      // ffmpeg exits non-zero with -f null on some versions — that's OK
      if (code !== 0 && code !== null) {
        // Still try to parse — silencedetect output may be present even on non-zero exit
      }

      const stderr = Buffer.concat(stderrChunks).toString('utf-8');
      const regions: SilenceRegion[] = [];

      let pendingStart: number | null = null;

      for (const line of stderr.split('\n')) {
        // silence_start: 3.5
        const startMatch = /silence_start:\s*([\d.]+)/.exec(line);
        if (startMatch) {
          // Convert relative time (from -ss offset) back to source-file seconds
          pendingStart = parseFloat(startMatch[1]) + clipStart;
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

      resolve(regions);
    });
  });
}
