import type { Clip } from './types';

/** Raster images suitable for timeline + FFmpeg (no SVG – needs separate pipeline). */
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;

/** Detect image paths by extension (works in main + renderer). */
export function isImageMediaPath(filePath: string): boolean {
  const base = filePath.split(/[/\\]/).pop() ?? filePath;
  return IMAGE_EXT.test(base);
}

export function isImageClip(clip: Clip): boolean {
  return clip.mediaType === 'image' || (clip.mediaType !== 'video' && isImageMediaPath(clip.videoPath));
}
