import { spawn } from 'node:child_process';

/** Duration in seconds (ffprobe). */
export function getMediaDurationSec(mediaPath: string): Promise<number | null> {
  return new Promise((resolve) => {
    const proc = spawn('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      mediaPath,
    ]);
    let stdout = '';
    proc.stdout?.on('data', (d) => {
      stdout += d.toString();
    });
    proc.on('close', (code) => {
      if (code !== 0) {
        console.warn('[media-duration] ffprobe failed:', mediaPath, 'code', code);
        resolve(null);
        return;
      }
      const duration = parseFloat(stdout.trim());
      resolve(Number.isNaN(duration) ? null : duration);
    });
    proc.on('error', (err) => {
      console.warn('[media-duration] ffprobe error:', mediaPath, err);
      resolve(null);
    });
  });
}