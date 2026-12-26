import type { AudioClip, Clip } from './types';

/** Composition / Remotion frame rate — must match MainComposition and PlayerPanel. */
export const TIMELINE_FPS = 30;

/**
 * Source-file time range for an audio clip, using the same frame rounding as Remotion
 * ({@link MainComposition} Audio sequence). Use this for waveforms so peaks line up with playback.
 */
export function getAudioClipWaveformTrimSeconds(clip: AudioClip): {
  trimStartSec: number;
  /** Exclusive end time in the source file (seconds). */
  trimEndSecExclusive: number;
} {
  const trimBeforeSec = clip.trimBefore ?? 0;
  const speed = clip.speed != null && clip.speed > 0 ? clip.speed : 1;
  const trimAfterSec = clip.trimAfter ?? trimBeforeSec + (clip.end - clip.start) * speed;
  const trimBeforeFrames = Math.round(trimBeforeSec * TIMELINE_FPS);
  const trimAfterFrames = Math.round(trimAfterSec * TIMELINE_FPS);
  return {
    trimStartSec: trimBeforeFrames / TIMELINE_FPS,
    trimEndSecExclusive: trimAfterFrames / TIMELINE_FPS,
  };
}

/**
 * Split a standalone audio clip at a timeline time `splitAt` (seconds).
 * Updates `trimBefore` / `trimAfter` so source duration matches timeline duration (required by
 * {@link MainComposition} and waveforms); omitting this leaves both halves pointing at the full
 * source and causes overlapping playback and duplicated waveforms.
 */
export function splitAudioClipAtTimeline(audio: AudioClip, splitAt: number): [AudioClip, AudioClip] | null {
  if (splitAt <= audio.start || splitAt >= audio.end) return null;
  const id1 = `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const id2 = `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const trimBefore0 = audio.trimBefore ?? 0;
  const timelineDur = audio.end - audio.start;
  const trimAfter0 = audio.trimAfter ?? trimBefore0 + timelineDur;
  const splitAtSource = trimBefore0 + (splitAt - audio.start);
  const first: AudioClip = {
    ...audio,
    id: id1,
    end: splitAt,
    trimBefore: trimBefore0,
    trimAfter: splitAtSource,
    linkedClipId: undefined,
  };
  const second: AudioClip = {
    ...audio,
    id: id2,
    start: splitAt,
    trimBefore: splitAtSource,
    trimAfter: trimAfter0,
    linkedClipId: undefined,
  };
  return [first, second];
}

/** Raster images suitable for timeline + FFmpeg (no SVG – needs separate pipeline). */
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;

const VIDEO_EXT = /\.(mp4|webm|ogg|mov|avi|mkv|m4v|wmv)$/i;

const AUDIO_EXT = /\.(mp3|wav|aac|m4a|m4b|flac|opus|wma|aiff|aif)$/i;

/** Detect image paths by extension (works in main + renderer). */
export function isImageMediaPath(filePath: string): boolean {
  const base = filePath.split(/[/\\]/).pop() ?? filePath;
  return IMAGE_EXT.test(base);
}

export function isVideoMediaPath(filePath: string): boolean {
  const base = filePath.split(/[/\\]/).pop() ?? filePath;
  return VIDEO_EXT.test(base);
}

export function isAudioMediaPath(filePath: string): boolean {
  const base = filePath.split(/[/\\]/).pop() ?? filePath;
  return AUDIO_EXT.test(base);
}

/** Files that can be placed on the timeline (when Electron preload helpers are unavailable). */
export function isTimelineMediaPath(filePath: string): boolean {
  return isImageMediaPath(filePath) || isVideoMediaPath(filePath) || isAudioMediaPath(filePath);
}

export function isImageClip(clip: Clip): boolean {
  return clip.mediaType === 'image' || (clip.mediaType !== 'video' && isImageMediaPath(clip.videoPath));
}

/** Timeline duration in seconds (source trim length / playback speed). */
export function getClipTimelineDurationSec(clip: Clip): number {
  const srcDur = Math.max(0, clip.end - clip.start);
  const speed = clip.speed != null && clip.speed > 0 ? clip.speed : 1;
  return srcDur / speed;
}

/** End time on the timeline (seconds). */
export function getClipTimelineEndSec(clip: Clip): number {
  return clip.timelineStart + getClipTimelineDurationSec(clip);
}

/** Compare absolute media paths across OS slash styles and casing. */
export function mediaPathsEqual(a: string, b: string): boolean {
  return a.replace(/\\/g, '/').toLowerCase() === b.replace(/\\/g, '/').toLowerCase();
}
