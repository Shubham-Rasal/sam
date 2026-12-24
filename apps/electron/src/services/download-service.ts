/**
 * Download video from Pexels for agent b-roll sourcing.
 * Set PEXELS_API_KEY in .env.
 */

import { createClient } from 'pexels';
import path from 'node:path';
import fs from 'node:fs/promises';


export interface PexelsVideoResult {
  id: number;
  url: string;
  image: string;
  duration: number;
  user: { name: string; url: string };
}

/**
 * Search Pexels for stock footage. Returns metadata only (no download).
 */
export async function searchPexels(
  query: string,
  perPage = 10
): Promise<{ videos: PexelsVideoResult[]; page: number; per_page: number; total_results: number }> {
  if (!process.env.PEXELS_API_KEY) {
    throw new Error('PEXELS_API_KEY not set. Add it to .env (see .env.example)');
  }

  const client = createClient(process.env.PEXELS_API_KEY);
  const result = await client.videos.search({
    query,
    per_page: Math.min(perPage, 20),
    page: 1,
  });

  if ('error' in result) {
    throw new Error(`Pexels API error: ${result.error}`);
  }

  const videos = (result.videos ?? []).map((v) => ({
    id: v.id,
    url: v.url,
    image: v.image,
    duration: v.duration,
    user: v.user,
  }));

  return {
    videos,
    page: result.page ?? 1,
    per_page: result.per_page ?? perPage,
    total_results: result.total_results ?? 0,
  };
}

/**
 * Download a specific Pexels video by ID.
 * Returns the local file path. Creates destFolder if needed.
 */
export async function downloadPexelsById(
  videoId: number,
  destFolder: string
): Promise<string> {
  if (!process.env.PEXELS_API_KEY) {
    throw new Error('PEXELS_API_KEY not set. Add it to .env (see .env.example)');
  }

  const client = createClient(process.env.PEXELS_API_KEY);
  const video = await client.videos.show({ id: videoId });

  if (!video || !video.video_files?.length) {
    throw new Error(`No Pexels video found for id: ${videoId}`);
  }

  const videoFiles = video.video_files;
  const hdMp4 = videoFiles.find(
    (f) => f.quality === 'hd' && f.link?.endsWith('.mp4')
  );
  const sdMp4 = videoFiles.find(
    (f) => f.quality === 'sd' && f.link?.endsWith('.mp4')
  );
  const anyMp4 = videoFiles.find((f) => f.link?.endsWith('.mp4'));

  const downloadUrl = hdMp4?.link ?? sdMp4?.link ?? anyMp4?.link;
  if (!downloadUrl) {
    throw new Error(`No downloadable video file for Pexels video ${videoId}`);
  }

  await fs.mkdir(destFolder, { recursive: true });
  const safeName = `pexels_${videoId}.mp4`;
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
 * Download a video from Pexels by search query.
 * Returns the local file path. Creates destFolder if needed.
 */
export async function downloadFromPexels(
  query: string,
  destFolder: string
): Promise<string> {
  if (!process.env.PEXELS_API_KEY) {
    throw new Error('PEXELS_API_KEY not set. Add it to .env (see .env.example)');
  }

  const client = createClient(process.env.PEXELS_API_KEY);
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
