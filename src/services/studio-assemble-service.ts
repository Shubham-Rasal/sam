/**
 * Assemble a slideshow MP4 from ordered image paths (main process, fluent-ffmpeg).
 */

import ffmpeg from 'fluent-ffmpeg';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

export interface AssembleSlideshowOptions {
  secondsPerImage?: number;
  fps?: number;
  width?: number;
  height?: number;
  ffmpegPath: string;
}

function extForMime(mimeHint: string | undefined): string {
  const m = (mimeHint ?? '').toLowerCase();
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg';
  if (m.includes('webp')) return '.webp';
  return '.png';
}

/**
 * Encode each image as a fixed-duration video segment, then concat with stream copy.
 */
export async function assembleStudioSlideshow(
  imagePaths: string[],
  outputPath: string,
  options: AssembleSlideshowOptions
): Promise<void> {
  if (imagePaths.length === 0) {
    throw new Error('assembleStudioSlideshow: no images');
  }

  const secondsPerImage = options.secondsPerImage ?? 3;
  const fps = options.fps ?? 30;
  const width = options.width ?? 1280;
  const height = options.height ?? 720;
  ffmpeg.setFfmpegPath(options.ffmpegPath);

  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'sam-studio-'));
  const segmentPaths: string[] = [];

  try {
    for (let i = 0; i < imagePaths.length; i++) {
      const src = imagePaths[i];
      await fs.access(src);
      const segPath = path.join(tmpRoot, `seg_${i}.mp4`);
      segmentPaths.push(segPath);

      await new Promise<void>((resolve, reject) => {
        ffmpeg(src)
          .inputOptions(['-loop', '1'])
          .outputOptions([
            '-t',
            String(secondsPerImage),
            '-vf',
            `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
            '-r',
            String(fps),
            '-c:v',
            'libx264',
            '-pix_fmt',
            'yuv420p',
          ])
          .on('end', () => resolve())
          .on('error', (err: Error) => reject(err))
          .save(segPath);
      });
    }

    const listPath = path.join(tmpRoot, 'concat.txt');
    const listBody = segmentPaths
      .map((p) => {
        const normalized = p.replace(/\\/g, '/');
        return `file '${normalized.replace(/'/g, "'\\''")}'`;
      })
      .join('\n');
    await fs.writeFile(listPath, listBody, 'utf8');

    await new Promise<void>((resolve, reject) => {
      ffmpeg()
        .input(listPath)
        .inputOptions(['-f', 'concat', '-safe', '0'])
        .outputOptions(['-c', 'copy'])
        .on('end', () => resolve())
        .on('error', (err: Error) => reject(err))
        .save(outputPath);
    });
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
  }
}

export { extForMime };
