/**
 * Timeline editing operations.
 *
 * Every edit the UI, the keyboard and the agent can make goes through these pure functions, so a
 * trim is the same trim wherever it came from. They share three rules:
 *
 *  - Linked picture and sound stay in sync: an edit to one side is applied to the other.
 *  - Playback speed is respected: timeline length = source length / speed.
 *  - Cut points land on whole frames.
 */
import type { AudioClip, Clip, EditSpec, TextClip, Track } from './types';
import type { SilenceRegion } from '../services/silence-detection';
import { TIMELINE_FPS, getClipTimelineDurationSec, getClipTimelineEndSec, isImageClip } from './media-utils';
import { getAudioTracks, getTextTracks, getVideoTracks, isTrackLocked } from './spec-utils';

export type ItemKind = 'video' | 'audio' | 'text';
export type Edge = 'left' | 'right';
export type SourceDurationLookup = (path: string) => number | undefined;

export interface TimelineItem {
  kind: ItemKind;
  id: string;
  trackId: string;
  start: number;
  end: number;
}

export const FRAME = 1 / TIMELINE_FPS;
/** Two times closer than this are the same cut point. */
const EPS = FRAME / 4;

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 8;

export function snapToFrame(sec: number): number {
  return Math.round(sec * TIMELINE_FPS) / TIMELINE_FPS;
}

let idCounter = 0;
export function newItemId(): string {
  idCounter += 1;
  return `id_${Date.now()}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function speedOf(item: { speed?: number }): number {
  return item.speed != null && item.speed > 0 ? item.speed : 1;
}

function audioSource(a: AudioClip): { from: number; to: number } {
  const from = a.trimBefore ?? 0;
  return { from, to: a.trimAfter ?? from + (a.end - a.start) * speedOf(a) };
}

// ---------------------------------------------------------------------------
// Reading the timeline
// ---------------------------------------------------------------------------

export function getTimelineItems(spec: EditSpec): TimelineItem[] {
  return [
    ...spec.clips.map((c) => ({
      kind: 'video' as const,
      id: c.id,
      trackId: c.trackId,
      start: c.timelineStart,
      end: getClipTimelineEndSec(c),
    })),
    ...(spec.audioClips ?? []).map((a) => ({
      kind: 'audio' as const,
      id: a.id,
      trackId: a.trackId,
      start: a.start,
      end: a.end,
    })),
    ...(spec.textClips ?? []).map((t) => ({
      kind: 'text' as const,
      id: t.id,
      trackId: t.trackId,
      start: t.start,
      end: t.end,
    })),
  ];
}

export function findItem(spec: EditSpec, id: string): TimelineItem | undefined {
  return getTimelineItems(spec).find((i) => i.id === id);
}

/** Ids of the items tied to `id` through a picture/sound link (not including `id`). */
export function getLinkedIds(spec: EditSpec, id: string): string[] {
  const audio = (spec.audioClips ?? []).find((a) => a.id === id);
  if (audio?.linkedClipId) {
    const videoId = audio.linkedClipId;
    const siblings = (spec.audioClips ?? [])
      .filter((a) => a.linkedClipId === videoId && a.id !== id)
      .map((a) => a.id);
    return spec.clips.some((c) => c.id === videoId) ? [videoId, ...siblings] : siblings;
  }
  return (spec.audioClips ?? []).filter((a) => a.linkedClipId === id).map((a) => a.id);
}

export function withLinked(spec: EditSpec, ids: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    out.add(id);
    for (const l of getLinkedIds(spec, id)) out.add(l);
  }
  return out;
}

/** Items that can be edited: expands links, then drops any linked group that touches a locked track. */
function editable(spec: EditSpec, ids: Iterable<string>, linked = true): Set<string> {
  const trackOf = new Map(getTimelineItems(spec).map((i) => [i.id, i.trackId]));
  const out = new Set<string>();
  for (const id of ids) {
    const group = linked ? [id, ...getLinkedIds(spec, id)] : [id];
    const known = group.filter((g) => trackOf.has(g));
    if (known.length === 0 || known.some((g) => isTrackLocked(spec, trackOf.get(g)!))) continue;
    known.forEach((g) => out.add(g));
  }
  return out;
}

function mapItems(
  spec: EditSpec,
  ids: Set<string>,
  fn: {
    video?: (c: Clip) => Clip;
    audio?: (a: AudioClip) => AudioClip;
    text?: (t: TextClip) => TextClip;
  }
): EditSpec {
  return {
    ...spec,
    clips: fn.video ? spec.clips.map((c) => (ids.has(c.id) ? fn.video!(c) : c)) : spec.clips,
    audioClips: fn.audio
      ? (spec.audioClips ?? []).map((a) => (ids.has(a.id) ? fn.audio!(a) : a))
      : spec.audioClips,
    textClips: fn.text
      ? (spec.textClips ?? []).map((t) => (ids.has(t.id) ? fn.text!(t) : t))
      : spec.textClips,
  };
}

function dropItems(spec: EditSpec, ids: Set<string>): EditSpec {
  return {
    ...spec,
    clips: spec.clips.filter((c) => !ids.has(c.id)),
    audioClips: (spec.audioClips ?? []).filter((a) => !ids.has(a.id)),
    textClips: (spec.textClips ?? []).filter((t) => !ids.has(t.id)),
  };
}

export function shiftTextClip(t: TextClip, delta: number): TextClip {
  return {
    ...t,
    start: t.start + delta,
    end: t.end + delta,
    ...(t.words
      ? { words: t.words.map((w) => ({ ...w, start: w.start + delta, end: w.end + delta })) }
      : {}),
  };
}

function shiftItems(spec: EditSpec, ids: Set<string>, delta: number): EditSpec {
  if (ids.size === 0 || Math.abs(delta) < 1e-9) return spec;
  return mapItems(spec, ids, {
    video: (c) => ({ ...c, timelineStart: Math.max(0, c.timelineStart + delta) }),
    audio: (a) => ({ ...a, start: a.start + delta, end: a.end + delta }),
    text: (t) => shiftTextClip(t, delta),
  });
}

// ---------------------------------------------------------------------------
// Snapping
// ---------------------------------------------------------------------------

/** Every edge on every track, plus any extra times (playhead, in/out). */
export function getSnapTargets(
  spec: EditSpec,
  excludeIds: Set<string>,
  extra: (number | null | undefined)[] = []
): number[] {
  const out = new Set<number>([0]);
  for (const i of getTimelineItems(spec)) {
    if (excludeIds.has(i.id)) continue;
    out.add(i.start);
    out.add(i.end);
  }
  for (const e of extra) if (e != null && e >= 0) out.add(e);
  return [...out].sort((a, b) => a - b);
}

/** Nearest snap for any of `edges`. Returns the shift to apply and the time that was hit. */
export function findSnap(
  edges: number[],
  targets: number[],
  thresholdSec: number
): { delta: number; at: number } | null {
  let best: { delta: number; at: number } | null = null;
  for (const e of edges) {
    for (const t of targets) {
      const delta = t - e;
      if (Math.abs(delta) > thresholdSec) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { delta, at: t };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Split
// ---------------------------------------------------------------------------

function isInside(time: number, start: number, end: number): boolean {
  return time > start + EPS && time < end - EPS;
}

function splitAudio(a: AudioClip, time: number): [AudioClip, AudioClip] {
  const src = audioSource(a);
  const at = src.from + (time - a.start) * speedOf(a);
  return [
    { ...a, end: time, trimBefore: src.from, trimAfter: at, fadeOutDuration: undefined },
    { ...a, id: newItemId(), start: time, trimBefore: at, trimAfter: src.to, fadeInDuration: undefined },
  ];
}

function splitText(t: TextClip, time: number): [TextClip, TextClip] {
  const first: TextClip = { ...t, end: time };
  const second: TextClip = { ...t, id: newItemId(), start: time, animation: undefined };
  if (t.words?.length) {
    const before = t.words.filter((w) => (w.start + w.end) / 2 < time);
    const after = t.words.filter((w) => (w.start + w.end) / 2 >= time);
    if (before.length > 0 && after.length > 0) {
      first.words = before;
      first.text = before.map((w) => w.text).join(' ');
      second.words = after;
      second.text = after.map((w) => w.text).join(' ');
    }
  }
  return [first, second];
}

/**
 * Split one item (and the picture/sound linked to it) at a timeline time. The left piece keeps the
 * original id; `rightId` is the new piece of the item that was asked for.
 */
export function splitItem(
  spec: EditSpec,
  id: string,
  atSec: number
): { spec: EditSpec; rightId: string } | null {
  const time = snapToFrame(atSec);
  const item = findItem(spec, id);
  if (!item || !isInside(time, item.start, item.end) || !editable(spec, [id]).has(id)) return null;

  if (item.kind === 'text') {
    let rightId = '';
    const textClips = (spec.textClips ?? []).flatMap((t) => {
      if (t.id !== id) return [t];
      const pieces = splitText(t, time);
      rightId = pieces[1].id;
      return pieces;
    });
    return { spec: { ...spec, textClips }, rightId };
  }

  const audio = (spec.audioClips ?? []).find((a) => a.id === id);
  const videoId = item.kind === 'video' ? id : audio?.linkedClipId;
  const video = videoId ? spec.clips.find((c) => c.id === videoId) : undefined;

  let rightVideoId: string | null = null;
  let clips = spec.clips;
  if (video && isInside(time, video.timelineStart, getClipTimelineEndSec(video))) {
    const newId = newItemId();
    rightVideoId = newId;
    const cutSource = video.start + (time - video.timelineStart) * speedOf(video);
    clips = spec.clips.flatMap((c) =>
      c.id !== video.id
        ? [c]
        : [
            { ...c, end: cutSource, outTransition: undefined },
            { ...c, id: newId, start: cutSource, timelineStart: time },
          ]
    );
  }

  let rightAudioId: string | null = null;
  const audioClips = (spec.audioClips ?? []).flatMap((a) => {
    const partOfEdit = a.id === id || (video != null && a.linkedClipId === video.id);
    if (!partOfEdit) return [a];
    if (isInside(time, a.start, a.end)) {
      const [l, r] = splitAudio(a, time);
      if (a.id === id) rightAudioId = r.id;
      return [l, { ...r, linkedClipId: a.linkedClipId ? (rightVideoId ?? undefined) : undefined }];
    }
    // The sound does not reach the cut (J/L cut): it follows whichever half it sits under.
    return [rightVideoId && a.start >= time - EPS ? { ...a, linkedClipId: rightVideoId } : a];
  });

  return {
    spec: { ...spec, clips, audioClips },
    rightId: (item.kind === 'video' ? rightVideoId : rightAudioId) ?? id,
  };
}

/** Split several items at one time. With no ids, splits everything on unlocked tracks. */
export function splitItemsAt(
  spec: EditSpec,
  ids: Iterable<string> | null,
  atSec: number
): { spec: EditSpec; rightIds: string[] } {
  const wanted = ids ? [...ids] : getTimelineItems(spec).map((i) => i.id);
  let next = spec;
  const rightIds: string[] = [];
  for (const id of wanted) {
    const r = splitItem(next, id, atSec);
    if (!r) continue; // Already split through its link, locked, or not under the cut.
    next = r.spec;
    rightIds.push(r.rightId);
  }
  return { spec: next, rightIds };
}

// ---------------------------------------------------------------------------
// Trim
// ---------------------------------------------------------------------------

export interface TrimOptions {
  /** Also trim the linked picture/sound. Turn off for a J or L cut. Default true. */
  linked?: boolean;
  /** Move everything after the edit so no gap is left or overwritten. */
  ripple?: boolean;
  /** Length of the media file, so a clip can never be stretched past its last frame. */
  sourceDurationOf?: SourceDurationLookup;
}

/** Range of shifts (seconds) that one edge can take without leaving its media or hitting a neighbour. */
function edgeLimits(
  spec: EditSpec,
  item: TimelineItem,
  edge: Edge,
  opts: TrimOptions
): { min: number; max: number } {
  const length = item.end - item.start;
  let min = edge === 'left' ? -Infinity : FRAME - length;
  let max = edge === 'left' ? length - FRAME : Infinity;

  if (item.kind === 'video') {
    const c = spec.clips.find((x) => x.id === item.id)!;
    if (!isImageClip(c)) {
      if (edge === 'left') min = Math.max(min, -c.start / speedOf(c));
      else {
        const src = opts.sourceDurationOf?.(c.videoPath);
        if (src != null && src > 0) max = Math.min(max, Math.max(0, (src - c.end) / speedOf(c)));
      }
    }
  } else if (item.kind === 'audio') {
    const a = (spec.audioClips ?? []).find((x) => x.id === item.id)!;
    const s = audioSource(a);
    if (edge === 'left') min = Math.max(min, -s.from / speedOf(a));
    else {
      const src = opts.sourceDurationOf?.(a.audioPath);
      if (src != null && src > 0) max = Math.min(max, Math.max(0, (src - s.to) / speedOf(a)));
    }
  }

  if (!opts.ripple) {
    if (edge === 'left') min = Math.max(min, -item.start);
    for (const n of getTimelineItems(spec)) {
      if (n.id === item.id || n.trackId !== item.trackId) continue;
      if (edge === 'left' && n.end <= item.start + EPS) min = Math.max(min, n.end - item.start);
      if (edge === 'right' && n.start >= item.end - EPS) max = Math.min(max, n.start - item.end);
    }
  }
  return { min: Math.min(min, 0), max: Math.max(max, 0) };
}

function applyEdgeDelta(spec: EditSpec, ids: Set<string>, edge: Edge, delta: number): EditSpec {
  return mapItems(spec, ids, {
    video: (c) => {
      if (isImageClip(c)) {
        const length = getClipTimelineDurationSec(c) + (edge === 'left' ? -delta : delta);
        return {
          ...c,
          end: c.start + length * speedOf(c),
          timelineStart: edge === 'left' ? c.timelineStart + delta : c.timelineStart,
        };
      }
      return edge === 'left'
        ? {
            ...c,
            start: Math.max(0, c.start + delta * speedOf(c)),
            timelineStart: c.timelineStart + delta,
          }
        : { ...c, end: c.end + delta * speedOf(c) };
    },
    audio: (a) => {
      const s = audioSource(a);
      return edge === 'left'
        ? {
            ...a,
            start: a.start + delta,
            trimBefore: Math.max(0, s.from + delta * speedOf(a)),
            trimAfter: s.to,
          }
        : { ...a, end: a.end + delta, trimBefore: s.from, trimAfter: s.to + delta * speedOf(a) };
    },
    text: (t) => (edge === 'left' ? { ...t, start: t.start + delta } : { ...t, end: t.end + delta }),
  });
}

/** Drag one edge of an item to `toSec`. The edge stops at the end of the media or at a neighbour. */
export function trimItemEdge(
  spec: EditSpec,
  id: string,
  edge: Edge,
  toSec: number,
  opts: TrimOptions = {}
): EditSpec {
  const item = findItem(spec, id);
  if (!item) return spec;
  const linked = opts.linked !== false;
  const ids = editable(spec, [id], linked);
  if (!ids.has(id)) return spec;

  let min = -Infinity;
  let max = Infinity;
  for (const i of getTimelineItems(spec)) {
    if (!ids.has(i.id)) continue;
    const l = edgeLimits(spec, i, edge, opts);
    min = Math.max(min, l.min);
    max = Math.min(max, l.max);
  }
  const from = edge === 'left' ? item.start : item.end;
  const delta = Math.min(max, Math.max(min, snapToFrame(toSec) - from));
  if (Math.abs(delta) < 1e-6) return spec;

  const trimmed = applyEdgeDelta(spec, ids, edge, delta);
  if (!opts.ripple) return trimmed;

  if (edge === 'right') return shiftAfter(trimmed, item.trackId, item.end, delta, ids);
  // Ripple from the head: the clip keeps its place and what follows closes up.
  return shiftAfter(shiftItems(trimmed, ids, -delta), item.trackId, item.end, -delta, ids);
}

// ---------------------------------------------------------------------------
// Moving time: ripples, gaps
// ---------------------------------------------------------------------------

/** True when another video track shows something during [from, to). */
function hasOtherPicture(spec: EditSpec, trackId: string, from: number, to: number): boolean {
  return spec.clips.some(
    (c) =>
      c.trackId !== trackId &&
      c.timelineStart < to - EPS &&
      getClipTimelineEndSec(c) > from + EPS
  );
}

/**
 * Shift what starts at or after `time`. Normally every unlocked track moves together so overlays,
 * music and captions keep their place against the picture. A video track where closing up would
 * push a clip onto another one is left where it is.
 */
function shiftAfter(
  spec: EditSpec,
  originTrackId: string,
  time: number,
  delta: number,
  exclude: Set<string> = new Set(),
  onlyTrack = false
): EditSpec {
  if (Math.abs(delta) < 1e-9) return spec;
  const items = getTimelineItems(spec).filter((i) => !exclude.has(i.id));
  const ids = new Set<string>();
  const byTrack = new Map<string, TimelineItem[]>();
  for (const i of items) byTrack.set(i.trackId, [...(byTrack.get(i.trackId) ?? []), i]);

  for (const [trackId, list] of byTrack) {
    if (isTrackLocked(spec, trackId)) continue;
    if (onlyTrack && trackId !== originTrackId) continue;
    const after = list.filter((i) => i.start >= time - EPS);
    if (after.length === 0) continue;
    if (delta < 0 && trackId !== originTrackId && after[0]!.kind === 'video') {
      const first = Math.min(...after.map((i) => i.start));
      const blockedAt = Math.max(0, ...list.filter((i) => i.start < time - EPS).map((i) => i.end));
      if (first + delta < blockedAt - EPS) continue;
    }
    after.forEach((i) => ids.add(i.id));
  }

  // Linked sound goes wherever its picture went (and stays if the picture stayed).
  for (const a of spec.audioClips ?? []) {
    if (!a.linkedClipId || exclude.has(a.id)) continue;
    if (ids.has(a.linkedClipId)) ids.add(a.id);
    else if (spec.clips.some((c) => c.id === a.linkedClipId)) ids.delete(a.id);
  }
  return shiftItems(spec, ids, delta);
}

/** Remove [from, to) from a text item and close it up; null when nothing readable is left. */
function cutTextRange(t: TextClip, from: number, to: number): TextClip | null {
  const length = to - from;
  if (t.end <= from + EPS) return t;
  if (t.start >= to - EPS) return shiftTextClip(t, -length);
  const start = Math.min(t.start, from);
  const end = t.end <= to ? from : t.end - length;
  const clampedStart = t.start >= from ? from : start;
  if (end - clampedStart < FRAME * 2) return null;
  const next: TextClip = { ...t, start: clampedStart, end };
  if (t.words?.length) {
    const words = t.words
      .filter((w) => {
        const mid = (w.start + w.end) / 2;
        return mid < from || mid >= to;
      })
      .map((w) => {
        const shift = (w.start + w.end) / 2 >= to ? length : 0;
        return {
          ...w,
          start: Math.max(clampedStart, w.start - shift),
          end: Math.min(end, w.end - shift),
        };
      });
    if (words.length === 0) return null;
    next.words = words;
    next.text = words.map((w) => w.text).join(' ');
  }
  return next;
}

/** Close the empty slot [from, to) on a video track. */
function closeSlot(
  spec: EditSpec,
  trackId: string,
  from: number,
  to: number,
  cutText: boolean
): EditSpec {
  const length = to - from;
  if (length < EPS) return spec;
  if (hasOtherPicture(spec, trackId, from, to)) {
    // Another layer still covers this time, so only this track closes up.
    return shiftAfter(spec, trackId, to, -length, new Set(), true);
  }
  if (!cutText) return shiftAfter(spec, trackId, to, -length);
  const isLockedText = (t: TextClip) => isTrackLocked(spec, t.trackId);
  const handled = new Set((spec.textClips ?? []).filter((t) => !isLockedText(t)).map((t) => t.id));
  const shifted = shiftAfter(spec, trackId, to, -length, handled);
  return {
    ...shifted,
    textClips: (shifted.textClips ?? []).flatMap((t) => {
      if (isLockedText(t)) return [t];
      const cut = cutTextRange(t, from, to);
      return cut ? [cut] : [];
    }),
  };
}

/** Find the empty space around `time` on a track. Null when the time is covered or nothing follows. */
export function findGapAt(
  spec: EditSpec,
  trackId: string,
  time: number
): { start: number; end: number } | null {
  const items = getTimelineItems(spec).filter((i) => i.trackId === trackId);
  if (items.some((i) => time >= i.start && time < i.end)) return null;
  const start = Math.max(0, ...items.filter((i) => i.end <= time + EPS).map((i) => i.end));
  const nextStarts = items.filter((i) => i.start > time).map((i) => i.start);
  if (nextStarts.length === 0) return null;
  const end = Math.min(...nextStarts);
  return end - start > EPS ? { start, end } : null;
}

export function closeGapAt(spec: EditSpec, trackId: string, time: number): EditSpec {
  const gap = findGapAt(spec, trackId, time);
  if (!gap || isTrackLocked(spec, trackId)) return spec;
  const isVideo = spec.tracks.find((t) => t.id === trackId)?.type === 'video';
  return isVideo
    ? closeSlot(spec, trackId, gap.start, gap.end, false)
    : shiftAfter(spec, trackId, gap.end, gap.start - gap.end, new Set(), true);
}

/** Remove every gap on a video track, first to last. */
export function closeAllGaps(spec: EditSpec, trackId: string): EditSpec {
  let next = spec;
  let cursor = 0;
  for (let guard = 0; guard < 2000; guard++) {
    const clips = next.clips
      .filter((c) => c.trackId === trackId)
      .sort((a, b) => a.timelineStart - b.timelineStart);
    const following = clips.find((c) => c.timelineStart > cursor + EPS);
    const covering = clips.filter((c) => c.timelineStart <= cursor + EPS);
    const reach = Math.max(cursor, ...covering.map(getClipTimelineEndSec));
    if (reach > cursor + EPS) {
      cursor = reach;
      continue;
    }
    if (!following) return next;
    const closed = closeGapAt(next, trackId, cursor);
    if (closed === next) return next;
    next = closed;
  }
  return next;
}

/** Make room at `time`: whatever starts there or later moves right on every unlocked track. */
function openSlot(spec: EditSpec, trackId: string, time: number, length: number): EditSpec {
  return shiftAfter(spec, trackId, time, length);
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export function deleteItems(
  spec: EditSpec,
  ids: Iterable<string>,
  opts: { linked?: boolean } = {}
): EditSpec {
  const gone = editable(spec, ids, opts.linked !== false);
  if (gone.size === 0) return spec;
  const next = dropItems(spec, gone);
  return {
    ...next,
    audioClips: (next.audioClips ?? []).map((a) =>
      a.linkedClipId && gone.has(a.linkedClipId) ? { ...a, linkedClipId: undefined } : a
    ),
  };
}

/** Delete and close the space that is left. Captions over the removed picture go with it. */
export function rippleDelete(spec: EditSpec, ids: Iterable<string>): EditSpec {
  const gone = editable(spec, ids);
  if (gone.size === 0) return spec;
  const removed = getTimelineItems(spec).filter((i) => gone.has(i.id));
  let next = dropItems(spec, gone);

  const slots = removed.filter((i) => i.kind === 'video').sort((a, b) => b.start - a.start);
  if (slots.length > 0) {
    const closed: { start: number; end: number }[] = [];
    for (const s of slots) {
      // Two stacked clips removed over the same time close that time only once.
      if (closed.some((c) => s.start < c.end - EPS && s.end > c.start + EPS)) continue;
      next = closeSlot(next, s.trackId, s.start, s.end, true);
      closed.push(s);
    }
    return next;
  }
  // Sound or text only: close up that track unless it carries sound that is locked to picture.
  for (const s of removed.sort((a, b) => b.start - a.start)) {
    const linkedFollows = (next.audioClips ?? []).some(
      (a) => a.trackId === s.trackId && a.linkedClipId && a.start >= s.end - EPS
    );
    if (!linkedFollows) next = shiftAfter(next, s.trackId, s.end, s.start - s.end, new Set(), true);
  }
  return next;
}

/** Cut [from, to) out of every unlocked track, closing the space unless `ripple` is false. */
export function removeRange(
  spec: EditSpec,
  fromSec: number,
  toSec: number,
  opts: { ripple?: boolean } = {}
): EditSpec {
  const from = snapToFrame(Math.max(0, Math.min(fromSec, toSec)));
  const to = snapToFrame(Math.max(fromSec, toSec));
  if (to - from < EPS) return spec;
  let next = splitItemsAt(spec, null, from).spec;
  next = splitItemsAt(next, null, to).spec;
  const inside = getTimelineItems(next)
    .filter((i) => i.start >= from - EPS && i.end <= to + EPS && !isTrackLocked(next, i.trackId))
    .map((i) => i.id);
  next = dropItems(next, new Set(inside));
  if (opts.ripple === false) return next;
  const after = new Set(
    getTimelineItems(next)
      .filter((i) => i.start >= to - EPS && !isTrackLocked(next, i.trackId))
      .map((i) => i.id)
  );
  return shiftItems(next, after, from - to);
}

/** The timeline between two points as its own spec starting at zero (used to export a range). */
export function sliceSpec(spec: EditSpec, fromSec: number, toSec: number): EditSpec {
  const locks = new Map(spec.tracks.map((t) => [t.id, t.locked]));
  const open: EditSpec = { ...spec, tracks: spec.tracks.map((t) => ({ ...t, locked: false })) };
  const end = Math.max(toSec, ...getTimelineItems(open).map((i) => i.end)) + 1;
  let next = removeRange(open, toSec, end, { ripple: false });
  if (fromSec > EPS) next = removeRange(next, 0, fromSec);
  return { ...next, tracks: next.tracks.map((t) => ({ ...t, locked: locks.get(t.id) })) };
}

/** Trim a clip's head or tail to the playhead and close the space. */
export function trimToTime(spec: EditSpec, ids: Iterable<string>, timeSec: number, side: Edge): EditSpec {
  const time = snapToFrame(timeSec);
  let next = spec;
  const done = new Set<string>();
  for (const id of ids) {
    if (done.has(id)) continue;
    [id, ...getLinkedIds(next, id)].forEach((x) => done.add(x));
    const item = findItem(next, id);
    if (!item || !isInside(time, item.start, item.end)) continue;
    if (item.kind === 'text') {
      next = trimItemEdge(next, id, side, time);
      continue;
    }
    const cut = splitItem(next, id, time);
    if (!cut) continue;
    if (side === 'right') {
      next = rippleDelete(cut.spec, [cut.rightId]);
      continue;
    }
    // Drop the head but let the remaining piece keep the original id, so it stays selected.
    next = renameItems(rippleDelete(cut.spec, [id]), new Map([[cut.rightId, id]]));
  }
  return next;
}

function renameItems(spec: EditSpec, names: Map<string, string>): EditSpec {
  const n = (id: string) => names.get(id) ?? id;
  return {
    ...spec,
    clips: spec.clips.map((c) => ({ ...c, id: n(c.id) })),
    audioClips: (spec.audioClips ?? []).map((a) => ({
      ...a,
      id: n(a.id),
      ...(a.linkedClipId ? { linkedClipId: n(a.linkedClipId) } : {}),
    })),
    textClips: (spec.textClips ?? []).map((t) => ({ ...t, id: n(t.id) })),
  };
}

// ---------------------------------------------------------------------------
// Placing and moving
// ---------------------------------------------------------------------------

/** Clear [from, to) on one video track, trimming or splitting whatever is there (sound included). */
export function overwriteVideoRange(
  spec: EditSpec,
  trackId: string,
  from: number,
  to: number,
  keep: Set<string> = new Set()
): EditSpec {
  let next = spec;
  const hit = spec.clips.filter(
    (c) =>
      c.trackId === trackId &&
      !keep.has(c.id) &&
      c.timelineStart < to - EPS &&
      getClipTimelineEndSec(c) > from + EPS
  );
  for (const c of hit) {
    let targetId = c.id;
    if (isInside(from, c.timelineStart, getClipTimelineEndSec(c))) {
      const r = splitItem(next, targetId, from);
      if (r) {
        next = r.spec;
        targetId = r.rightId;
      }
    }
    const rest = findItem(next, targetId);
    if (rest && isInside(to, rest.start, rest.end)) {
      const r = splitItem(next, targetId, to);
      if (r) next = r.spec;
    }
    next = deleteItems(next, [targetId]);
  }
  return next;
}

function tracksOfKind(spec: EditSpec, kind: ItemKind): Track[] {
  if (kind === 'video') return getVideoTracks(spec);
  return kind === 'audio' ? getAudioTracks(spec) : getTextTracks(spec);
}

export interface MoveOptions {
  /** Rows to move by, for items of `trackKind` only. */
  trackDelta?: number;
  trackKind?: ItemKind;
  /** Move the linked picture/sound too. Default true. */
  linked?: boolean;
}

/** Slide items in time and optionally to other rows. Picture that is landed on is overwritten. */
export function moveItems(
  spec: EditSpec,
  ids: Iterable<string>,
  deltaSec: number,
  opts: MoveOptions = {}
): EditSpec {
  const moving = editable(spec, ids, opts.linked !== false);
  if (moving.size === 0) return spec;
  const items = getTimelineItems(spec).filter((i) => moving.has(i.id));
  const earliest = Math.min(...items.map((i) => i.start));
  const delta = Math.max(-earliest, deltaSec);

  let trackDelta = opts.trackDelta ?? 0;
  const kind = opts.trackKind ?? 'video';
  const rows = tracksOfKind(spec, kind);
  const rowOf = new Map(rows.map((t, i) => [t.id, i]));
  if (trackDelta !== 0) {
    const indexes = items.filter((i) => i.kind === kind).map((i) => rowOf.get(i.trackId) ?? 0);
    if (indexes.length === 0) trackDelta = 0;
    else {
      trackDelta = Math.max(-Math.min(...indexes), trackDelta);
      trackDelta = Math.min(rows.length - 1 - Math.max(...indexes), trackDelta);
      if (indexes.some((i) => rows[i + trackDelta]?.locked)) trackDelta = 0;
    }
  }
  if (Math.abs(delta) < 1e-6 && trackDelta === 0) return spec;

  let next = shiftItems(spec, moving, delta);
  if (trackDelta !== 0) {
    const retarget = <T extends { trackId: string }>(x: T): T => ({
      ...x,
      trackId: rows[(rowOf.get(x.trackId) ?? 0) + trackDelta]!.id,
    });
    next = mapItems(next, moving, { [kind]: retarget });
  }
  for (const c of next.clips.filter((x) => moving.has(x.id))) {
    next = overwriteVideoRange(next, c.trackId, c.timelineStart, getClipTimelineEndSec(c), moving);
  }
  return separateFollowingSound(next, moving, new Set(ids));
}

/** Sound that came along with its picture takes a free row instead of covering what is already there. */
function separateFollowingSound(spec: EditSpec, moving: Set<string>, direct: Set<string>): EditSpec {
  let next = spec;
  for (const { id } of (spec.audioClips ?? []).filter((a) => moving.has(a.id) && !direct.has(a.id))) {
    const sounds = next.audioClips ?? [];
    const a = sounds.find((x) => x.id === id)!;
    const covered = sounds.some(
      (x) => x.id !== id && x.trackId === a.trackId && x.start < a.end - EPS && x.end > a.start + EPS
    );
    if (!covered) continue;
    const free = findFreeAudioTrack(next, a.start, a.end);
    next = {
      ...next,
      tracks: free.tracks,
      audioClips: sounds.map((x) => (x.id === id ? { ...x, trackId: free.trackId } : x)),
    };
  }
  return next;
}

/**
 * Reorder: lift one clip out, close the space, and insert it at the cut nearest to `atSec`.
 * Captions and separate sound that sit inside the clip travel with it.
 */
export function reorderClip(spec: EditSpec, clipId: string, atSec: number): { spec: EditSpec; at: number } {
  const clip = spec.clips.find((c) => c.id === clipId);
  if (!clip || !editable(spec, [clipId]).has(clipId)) return { spec, at: atSec };
  const from = clip.timelineStart;
  const to = getClipTimelineEndSec(clip);
  const length = to - from;
  const cuts = new Set<number>([from]);
  for (const c of spec.clips) {
    if (c.trackId !== clip.trackId || c.id === clipId) continue;
    cuts.add(c.timelineStart);
    cuts.add(getClipTimelineEndSec(c));
  }
  const at = [...cuts].reduce((best, c) => (Math.abs(c - atSec) < Math.abs(best - atSec) ? c : best), from);
  if (at >= from - EPS && at <= to + EPS) return { spec, at: from };

  const riders = withLinked(spec, [clipId]);
  if (!hasOtherPicture(spec, clip.trackId, from, to)) {
    for (const i of getTimelineItems(spec)) {
      if (i.kind === 'video' || isTrackLocked(spec, i.trackId)) continue;
      const linkedElsewhere =
        i.kind === 'audio' && getLinkedIds(spec, i.id).some((l) => !riders.has(l));
      if (!linkedElsewhere && i.start >= from - EPS && i.end <= to + EPS) riders.add(i.id);
    }
  }
  const lifted: EditSpec = {
    ...spec,
    clips: spec.clips.filter((c) => riders.has(c.id)),
    audioClips: (spec.audioClips ?? []).filter((a) => riders.has(a.id)),
    textClips: (spec.textClips ?? []).filter((t) => riders.has(t.id)),
  };
  const target = at > from ? at - length : at;
  let next = closeSlot(dropItems(spec, riders), clip.trackId, from, to, false);
  next = openSlot(next, clip.trackId, target, length);
  const placed = shiftItems(lifted, riders, target - from);
  return {
    at,
    spec: {
      ...next,
      clips: [...next.clips, ...placed.clips],
      audioClips: [...(next.audioClips ?? []), ...(placed.audioClips ?? [])],
      textClips: [...(next.textClips ?? []), ...(placed.textClips ?? [])],
    },
  };
}

/** Audio track with nothing playing during [from, to); adds one when they are all busy. */
export function findFreeAudioTrack(
  spec: EditSpec,
  from: number,
  to: number,
  preferredTrackId?: string
): { tracks: Track[]; trackId: string } {
  const rows = getAudioTracks(spec);
  const preferred = rows.find((t) => t.id === preferredTrackId);
  const free = [...(preferred ? [preferred] : []), ...rows].find(
    (t) =>
      !t.locked &&
      !(spec.audioClips ?? []).some(
        (a) => a.trackId === t.id && a.start < to - EPS && a.end > from + EPS
      )
  );
  if (free) return { tracks: spec.tracks, trackId: free.id };
  const track: Track = {
    id: `track_audio_${newItemId()}`,
    type: 'audio',
    name: `Audio ${rows.length + 1}`,
    order: Math.max(-1, ...spec.tracks.map((t) => t.order)) + 1,
  };
  return { tracks: [...spec.tracks, track], trackId: track.id };
}

/** Is any clip on this track between two times? */
export function isVideoRangeUsed(spec: EditSpec, trackId: string, from: number, to: number): boolean {
  return spec.clips.some(
    (c) => c.trackId === trackId && c.timelineStart < to - EPS && getClipTimelineEndSec(c) > from + EPS
  );
}

/**
 * Put a new clip on a video track: over what is there, by pushing it along, or (`exact`) without
 * touching anything else.
 */
export function placeClip(
  spec: EditSpec,
  clip: Clip,
  linkedAudio: AudioClip | null,
  mode: 'overwrite' | 'insert' | 'exact'
): EditSpec {
  const start = snapToFrame(Math.max(0, clip.timelineStart));
  const placed: Clip = { ...clip, timelineStart: start };
  const length = getClipTimelineDurationSec(placed);
  let next = spec;
  if (mode === 'insert') {
    const under = next.clips.find(
      (c) => c.trackId === clip.trackId && isInside(start, c.timelineStart, getClipTimelineEndSec(c))
    );
    if (under) next = splitItem(next, under.id, start)?.spec ?? next;
    next = openSlot(next, clip.trackId, start, length);
  } else if (mode === 'overwrite') {
    next = overwriteVideoRange(next, clip.trackId, start, start + length);
  }
  next = { ...next, clips: [...next.clips, placed] };
  if (linkedAudio) {
    const free = findFreeAudioTrack(next, start, start + length, linkedAudio.trackId);
    const audio: AudioClip = {
      ...linkedAudio,
      trackId: free.trackId,
      linkedClipId: placed.id,
      start,
      end: start + length,
      trimBefore: placed.start,
      trimAfter: placed.end,
      ...(placed.speed != null ? { speed: placed.speed } : {}),
    };
    next = { ...next, tracks: free.tracks, audioClips: [...(next.audioClips ?? []), audio] };
  }
  return next;
}

// ---------------------------------------------------------------------------
// Copy, paste, duplicate
// ---------------------------------------------------------------------------

/** Copied items, with times relative to the first one. */
export interface TimelineClipboard {
  clips: Clip[];
  audioClips: AudioClip[];
  textClips: TextClip[];
  length: number;
}

export function copyItems(spec: EditSpec, ids: Iterable<string>): TimelineClipboard | null {
  const all = withLinked(spec, ids);
  const items = getTimelineItems(spec).filter((i) => all.has(i.id));
  if (items.length === 0) return null;
  const origin = Math.min(...items.map((i) => i.start));
  const shifted = shiftItems(spec, all, -origin);
  return {
    clips: shifted.clips.filter((c) => all.has(c.id)),
    audioClips: (shifted.audioClips ?? []).filter((a) => all.has(a.id)),
    textClips: (shifted.textClips ?? []).filter((t) => all.has(t.id)),
    length: Math.max(...items.map((i) => i.end)) - origin,
  };
}

export function pasteItems(
  spec: EditSpec,
  board: TimelineClipboard,
  atSec: number,
  mode: 'overwrite' | 'insert' = 'overwrite'
): { spec: EditSpec; ids: string[] } {
  const at = snapToFrame(Math.max(0, atSec));
  const names = new Map<string, string>();
  [...board.clips, ...board.audioClips, ...board.textClips].forEach((x) => names.set(x.id, newItemId()));
  const trackFor = (id: string, kind: ItemKind): string | null => {
    const rows = tracksOfKind(spec, kind);
    return (rows.find((t) => t.id === id && !t.locked) ?? rows.find((t) => !t.locked))?.id ?? null;
  };

  const clips = board.clips.flatMap((c) => {
    const trackId = trackFor(c.trackId, 'video');
    return trackId
      ? [{ ...c, id: names.get(c.id)!, trackId, timelineStart: c.timelineStart + at }]
      : [];
  });
  let next = spec;
  if (mode === 'insert' && clips.length > 0) {
    const trackId = clips[0]!.trackId;
    const under = next.clips.find(
      (c) => c.trackId === trackId && isInside(at, c.timelineStart, getClipTimelineEndSec(c))
    );
    if (under) next = splitItem(next, under.id, at)?.spec ?? next;
    next = openSlot(next, trackId, at, board.length);
  }
  for (const c of clips) {
    next = overwriteVideoRange(next, c.trackId, c.timelineStart, getClipTimelineEndSec(c));
  }
  next = { ...next, clips: [...next.clips, ...clips] };
  const pasted = clips.map((c) => c.id);

  for (const a of board.audioClips) {
    const start = a.start + at;
    const end = a.end + at;
    const free = findFreeAudioTrack(next, start, end, a.trackId);
    const id = names.get(a.id)!;
    const linkedClipId = a.linkedClipId ? names.get(a.linkedClipId) : undefined;
    next = {
      ...next,
      tracks: free.tracks,
      audioClips: [
        ...(next.audioClips ?? []),
        { ...a, id, trackId: free.trackId, start, end, linkedClipId },
      ],
    };
    pasted.push(id);
  }
  for (const t of board.textClips) {
    const trackId = trackFor(t.trackId, 'text');
    if (!trackId) continue;
    const id = names.get(t.id)!;
    next = {
      ...next,
      textClips: [...(next.textClips ?? []), { ...shiftTextClip(t, at), id, trackId }],
    };
    pasted.push(id);
  }
  return { spec: next, ids: pasted };
}

/** Copy the items and place the copy straight after them, pushing later clips along. */
export function duplicateItems(spec: EditSpec, ids: Iterable<string>): { spec: EditSpec; ids: string[] } {
  const all = editable(spec, ids);
  const board = copyItems(spec, all);
  if (!board) return { spec, ids: [] };
  const end = Math.max(
    ...getTimelineItems(spec)
      .filter((i) => all.has(i.id))
      .map((i) => i.end)
  );
  return pasteItems(spec, board, end, board.clips.length > 0 ? 'insert' : 'overwrite');
}

// ---------------------------------------------------------------------------
// Clip properties that change timing
// ---------------------------------------------------------------------------

/** Change playback speed. The clip's length changes, its sound follows, and later clips move along. */
export function setClipSpeed(spec: EditSpec, id: string, speed: number): EditSpec {
  const item = findItem(spec, id);
  if (!item || item.kind === 'text') return spec;
  const ids = editable(spec, [id]);
  if (!ids.has(id)) return spec;
  const to = Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
  const current =
    item.kind === 'video'
      ? speedOf(spec.clips.find((c) => c.id === id)!)
      : speedOf((spec.audioClips ?? []).find((a) => a.id === id)!);
  if (Math.abs(current - to) < 1e-6) return spec;
  const scale = current / to;
  const anchor = item.start;

  let next = mapItems(spec, ids, {
    video: (c) => ({
      ...c,
      timelineStart: anchor + (c.timelineStart - anchor) * scale,
      speed: to === 1 ? undefined : to,
    }),
    audio: (a) => {
      const s = audioSource(a);
      const start = Math.max(0, anchor + (a.start - anchor) * scale);
      return {
        ...a,
        start,
        end: start + (a.end - a.start) * scale,
        trimBefore: s.from,
        trimAfter: s.to,
        speed: to === 1 ? undefined : to,
      };
    },
  });
  if (item.kind === 'audio' && ids.size === 1) return next;

  // Captions spoken inside the clip stretch with it.
  const at = (t: number) => anchor + (t - anchor) * scale;
  const inside = new Set(
    (spec.textClips ?? [])
      .filter((t) => t.start >= item.start - EPS && t.end <= item.end + EPS && !isTrackLocked(spec, t.trackId))
      .map((t) => t.id)
  );
  next = mapItems(next, inside, {
    text: (t) => ({
      ...t,
      start: at(t.start),
      end: at(t.end),
      ...(t.words ? { words: t.words.map((w) => ({ ...w, start: at(w.start), end: at(w.end) })) } : {}),
    }),
  });
  const delta = (item.end - item.start) * (scale - 1);
  return shiftAfter(next, item.trackId, item.end, delta, new Set([...ids, ...inside]));
}

/** Tie a video clip to a sound so they are edited together, or untie them when they already are. */
export function toggleLink(spec: EditSpec, ids: Iterable<string>): EditSpec {
  const all = withLinked(spec, ids);
  const isLinked = (a: AudioClip) => Boolean(a.linkedClipId && spec.clips.some((c) => c.id === a.linkedClipId));
  const sounds = (spec.audioClips ?? []).filter((a) => all.has(a.id));
  if (sounds.some(isLinked)) {
    return mapItems(spec, new Set(sounds.map((a) => a.id)), {
      audio: (a) => ({ ...a, linkedClipId: undefined }),
    });
  }
  const pictures = spec.clips.filter((c) => all.has(c.id));
  if (pictures.length !== 1 || sounds.length === 0) return spec;
  return mapItems(spec, new Set(sounds.map((a) => a.id)), {
    audio: (a) => ({ ...a, linkedClipId: pictures[0]!.id }),
  });
}

/** The clip that starts exactly where this one ends, if there is one. */
export function getNextTouchingClip(spec: EditSpec, id: string): Clip | undefined {
  const clip = spec.clips.find((c) => c.id === id);
  if (!clip) return undefined;
  const end = getClipTimelineEndSec(clip);
  return spec.clips.find(
    (c) => c.id !== id && c.trackId === clip.trackId && Math.abs(c.timelineStart - end) < FRAME * 1.5
  );
}

/** Set clip fields directly (inspector, agent) and bring the linked sound along. */
export function patchClip(spec: EditSpec, id: string, updates: Partial<Clip>): EditSpec {
  const before = spec.clips.find((c) => c.id === id);
  if (!before) return spec;
  const after: Clip = { ...before, ...updates, id: before.id };
  const clips = spec.clips.map((c) => (c.id === id ? after : c));
  const moveDelta = after.timelineStart - before.timelineStart;
  const timingChanged =
    after.start !== before.start ||
    after.end !== before.end ||
    after.timelineStart !== before.timelineStart ||
    speedOf(after) !== speedOf(before);
  if (!timingChanged) return { ...spec, clips };
  const audioClips = (spec.audioClips ?? []).map((a) => {
    if (a.linkedClipId !== id) return a;
    const s = audioSource(a);
    const from = Math.max(0, s.from + (after.start - before.start));
    const to = Math.max(from, s.to + (after.end - before.end));
    // Where the sound started relative to the picture (non-zero for J and L cuts).
    const offset = a.start - before.timelineStart;
    const start = Math.max(0, before.timelineStart + moveDelta + offset);
    return {
      ...a,
      start,
      end: start + (to - from) / speedOf(after),
      trimBefore: from,
      trimAfter: to,
      speed: after.speed,
    };
  });
  return { ...spec, clips, audioClips };
}

/** Clips under a time, top row first. */
export function getClipsAt(spec: EditSpec, time: number): Clip[] {
  const rows = getVideoTracks(spec);
  return rows.flatMap((t) =>
    spec.clips.filter(
      (c) => c.trackId === t.id && time >= c.timelineStart - EPS && time < getClipTimelineEndSec(c) - EPS
    )
  );
}

/**
 * What a cut at the playhead applies to: selected items under it, else the chosen track, else the
 * top clip, else whatever is there.
 */
export function getItemsToCut(
  spec: EditSpec,
  time: number,
  selectedIds: Iterable<string>,
  trackId: string | null
): string[] {
  const under = getTimelineItems(spec).filter(
    (i) => isInside(time, i.start, i.end) && !isTrackLocked(spec, i.trackId)
  );
  const selected = new Set(selectedIds);
  const chosen = under.filter((i) => selected.has(i.id));
  if (chosen.length > 0) return chosen.map((i) => i.id);
  const onTrack = under.filter((i) => i.trackId === trackId);
  if (onTrack.length > 0) return onTrack.map((i) => i.id);
  const top = getClipsAt(spec, time).find((c) => under.some((i) => i.id === c.id));
  if (top) return [top.id];
  // Exactly on a cut between clips there is nothing to do; do not fall through to the music below.
  const onCut = spec.clips.some(
    (c) => time > c.timelineStart - FRAME / 2 && time < getClipTimelineEndSec(c) + FRAME / 2
  );
  return onCut ? [] : under.slice(0, 1).map((i) => i.id);
}

/** Length of the edit in seconds; 0 when nothing is on the timeline. */
export function getTimelineLength(spec: EditSpec): number {
  return getTimelineItems(spec).reduce((end, i) => Math.max(end, i.end), 0);
}

/** All cut points in order, for jumping between edits. */
export function getEditPoints(spec: EditSpec): number[] {
  const out: number[] = [];
  for (const t of getTimelineItems(spec).flatMap((i) => [i.start, i.end]).sort((a, b) => a - b)) {
    if (out.length === 0 || t - out[out.length - 1]! > EPS) out.push(t);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Silence removal
// ---------------------------------------------------------------------------

/**
 * Cut silent stretches (given in source seconds) out of a clip. Every remaining piece keeps its own
 * linked sound, and captions, overlays and later clips close up with the picture.
 */
export function applySilenceCuts(
  spec: EditSpec,
  clip: Clip,
  regions: SilenceRegion[],
  paddingSec: number
): EditSpec {
  const MIN_KEEP = 0.05;
  const speed = speedOf(clip);
  const cuts: [number, number][] = [];
  const padded = regions
    .map((r): [number, number] => [
      // Keep some breathing room on both sides of the silence.
      Math.max(clip.start, r.start + paddingSec),
      Math.min(clip.end, r.end - paddingSec),
    ])
    .filter(([a, b]) => b - a >= 0.01)
    .sort((a, b) => a[0] - b[0]);
  for (const [a, b] of padded) {
    const last = cuts[cuts.length - 1];
    if (last && a - last[1] <= MIN_KEEP) last[1] = Math.max(last[1], b);
    else cuts.push([a, b]);
  }

  let next = spec;
  // Last to first, so earlier timeline times stay valid.
  for (const [a, b] of cuts.reverse()) {
    const from = a - clip.start <= MIN_KEEP ? clip.start : a;
    const to = clip.end - b <= MIN_KEEP ? clip.end : b;
    const at = (src: number) => snapToFrame(clip.timelineStart + (src - clip.start) / speed);
    if (from === clip.start && to === clip.end) return rippleDelete(next, [clip.id]);
    let target = clip.id;
    if (to !== clip.end) next = splitItem(next, clip.id, at(to))?.spec ?? next;
    if (from !== clip.start) {
      const head = splitItem(next, clip.id, at(from));
      if (!head) continue;
      next = head.spec;
      target = head.rightId;
    }
    next = rippleDelete(next, [target]);
  }
  return next;
}
