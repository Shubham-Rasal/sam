import { getClipTimelineEndSec } from './media-utils';
import { getMainVideoTrack } from './spec-utils';
import { getTimelineLength } from './timeline-ops';
import type { Clip, EditSpec } from './types';

const EPS = 1e-3;

const speedOf = (clip: Clip) => (clip.speed && clip.speed > 0 ? clip.speed : 1);

/** The picture seen at `time`: the main track first, because overlays come and go on top of it. */
function shownAt(spec: EditSpec, time: number): Clip | undefined {
  const main = getMainVideoTrack(spec)?.id;
  const here = spec.clips.filter((c) => time >= c.timelineStart - EPS && time < getClipTimelineEndSec(c) + EPS);
  // Exactly on a cut both clips match; the later one is on screen.
  const latest = (clips: Clip[]) => clips.sort((a, b) => b.timelineStart - a.timelineStart)[0];
  return latest(here.filter((c) => c.trackId === main)) ?? latest(here);
}

/**
 * Where a moment of the video is after an edit. Cutting something out earlier moves everything behind
 * it, and a comment is about the shot, not about the number on the clock.
 */
export function followTime(time: number, before: EditSpec, after: EditSpec): number {
  const clip = shownAt(before, time);
  const stay = Math.min(time, getTimelineLength(after));
  if (!clip) return stay;

  // A still has no moments of its own, so only the same clip will do.
  const still = clip.mediaType === 'image';
  const source = clip.start + (time - clip.timelineStart) * speedOf(clip);
  const best = after.clips
    .filter((c) => (still ? c.id === clip.id : c.mediaType !== 'image' && c.videoPath === clip.videoPath))
    .map((c) => {
      // If the exact moment was cut out, the nearest one that is left stands in for it.
      const kept = Math.max(c.start, Math.min(source, c.end));
      const at = c.timelineStart + (kept - c.start) / speedOf(c);
      return { at, missing: Math.round(Math.abs(kept - source) * 1000), moved: Math.abs(at - time) };
    })
    .sort((a, b) => a.missing - b.missing || a.moved - b.moved)[0];
  return best?.at ?? stay;
}

/** The same for a stretch. If the edit tore it apart, the comment keeps only its start. */
export function followRange<T extends { start: number; end?: number }>(item: T, before: EditSpec, after: EditSpec): T {
  const start = followTime(item.start, before, after);
  if (item.end == null) return start === item.start ? item : { ...item, start };
  const end = followTime(item.end, before, after);
  if (start === item.start && end === item.end) return item;
  return { ...item, start, end: end - start > EPS ? end : undefined };
}
