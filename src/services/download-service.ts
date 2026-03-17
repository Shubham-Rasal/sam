/**
 * Download video from Pexels or YouTube for agent b-roll sourcing.
 * Pexels: uses Pexels API. Set PEXELS_API_KEY in .env.
 * YouTube: spawns yt-dlp (user must install: brew install yt-dlp).
 */

import { createClient } from 'pexels';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';

const PEXELS_API_KEY = process.env.PEXELS_API_KEY;

/**
 * Download a video from Pexels by search query.
 * Returns the local file path. Creates destFolder if needed.
 */
export async function downloadFromPexels(
  query: string,
  destFolder: string
): Promise<string> {
  if (!PEXELS_API_KEY) {
    throw new Error('PEXELS_API_KEY not set. Add it to .env (see .env.example)');
  }

  const client = createClient(PEXELS_API_KEY);
  const result = await client.videos.search({
    query,
    per_page: 5,
    page: 1,
  });

  if ('error' in result) {
    throw new Error(`Pexels API error: ${result.error}`);
  }

  if (!result.videos || result.videos.length === 0) {
    throw new Error(`No Pexels videos found for query: "${query}"`);
  }

  const video = result.videos[0];
  const videoFiles = video.video_files;

  // Prefer HD mp4
  const hdMp4 = videoFiles.find(
    (f) => f.quality === 'hd' && f.link?.endsWith('.mp4')
  );
  const sdMp4 = videoFiles.find(
    (f) => f.quality === 'sd' && f.link?.endsWith('.mp4')
  );
  const anyMp4 = videoFiles.find((f) => f.link?.endsWith('.mp4'));

  const downloadUrl = hdMp4?.link ?? sdMp4?.link ?? anyMp4?.link;
  if (!downloadUrl) {
    throw new Error(`No downloadable video file for Pexels video ${video.id}`);
  }

  await fs.mkdir(destFolder, { recursive: true });
  const safeName = `pexels_${video.id}_${query.replace(/\W+/g, '_').slice(0, 30)}.mp4`;
  const destPath = path.join(destFolder, safeName);

  const response = await fetch(downloadUrl);
  if (!response.ok) {
    throw new Error(`Failed to download Pexels video: ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(destPath, buffer);

  return destPath;
}

/**
 * Download a video from YouTube using yt-dlp.
 * User must have yt-dlp installed (e.g. brew install yt-dlp).
 */
export async function downloadFromYoutube(
  url: string,
  destFolder: string
): Promise<string> {
  await fs.mkdir(destFolder, { recursive: true });

  const outputTemplate = path.join(destFolder, '%(id)s.%(ext)s');

  return new Promise((resolve, reject) => {
    const proc = spawn(
      'yt-dlp',
      [
        '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
        '--merge-output-format', 'mp4',
        '-o', outputTemplate,
        '--no-playlist',
        url,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    let stderr = '';
    proc.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    proc.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`yt-dlp failed (${code}): ${stderr.slice(-500)}`));
        return;
      }
      // yt-dlp prints the final filename to stdout; we infer from destFolder
      const files = fsSync.readdirSync(destFolder);
      const mp4 = files.find((f: string) => f.endsWith('.mp4'));
      if (mp4) {
        resolve(path.join(destFolder, mp4));
      } else {
        reject(new Error('yt-dlp completed but no .mp4 file found'));
      }
    });

    proc.on('error', (err) => {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        reject(
          new Error(
            'yt-dlp not found. Install it: brew install yt-dlp (macOS) or pip install yt-dlp'
          )
        );
      } else {
        reject(err);
      }
    });
  });
}
