import type { AudioClip, Clip, EditSpec, TextClip } from './types';
import { getClipTimelineDurationSec } from './media-utils';
import { normalizeSpec } from './spec-utils';
import { isVideoRangeUsed, pasteItems, shiftTextClip, type TimelineClipboard } from './timeline-ops';

export const TIMELINE_CLIP_TRANSFER_MIME = 'application/x-sam-timeline-clip';

export type TimelineTransferSource = 'main' | 'playground';

export type TimelineClipTransferPayload =
  | { source: TimelineTransferSource; kind: 'video'; clip: Clip; linkedAudio?: AudioClip }
  | { source: TimelineTransferSource; kind: 'audio'; clip: AudioClip }
  | { source: TimelineTransferSource; kind: 'text'; clip: TextClip };

export function serializeTimelineClipTransfer(p: TimelineClipTransferPayload): string {
  return JSON.stringify(p);
}

export function parseTimelineClipTransfer(raw: string): TimelineClipTransferPayload | null {
  try {
    const p = JSON.parse(raw) as TimelineClipTransferPayload;
    if (!p || (p.source !== 'main' && p.source !== 'playground')) return null;
    if (p.kind === 'video' && p.clip && 'videoPath' in p.clip) return p;
    if (p.kind === 'audio' && p.clip && 'audioPath' in p.clip) return p;
    if (p.kind === 'text' && p.clip && 'text' in p.clip) return p;
  } catch {
    /* ignore */
  }
  return null;
}

/** Remove transferred clip(s) from spec (by id). */
export function removeTransferPayloadFromSpec(
  spec: EditSpec,
  p: TimelineClipTransferPayload
): EditSpec {
  if (p.kind === 'video') {
    const vid = p.clip;
    let next: EditSpec = {
      ...spec,
      clips: spec.clips.filter((c) => c.id !== vid.id),
    };
    const linked = p.linkedAudio;
    if (linked) {
      next = {
        ...next,
        audioClips: (next.audioClips ?? []).filter((a) => a.id !== linked.id),
      };
    }
    return normalizeSpec(next);
  }
  if (p.kind === 'audio') {
    return normalizeSpec({
      ...spec,
      audioClips: (spec.audioClips ?? []).filter((a) => a.id !== p.clip.id),
    });
  }
  return normalizeSpec({
    ...spec,
    textClips: (spec.textClips ?? []).filter((t) => t.id !== p.clip.id),
  });
}

/** Insert the payload at the drop position, on the track it was dropped on. */
export function insertTransferPayloadIntoSpec(
  spec: EditSpec,
  p: TimelineClipTransferPayload,
  trackId: string,
  timelineStart: number
): { spec: EditSpec; ids: string[] } {
  const origin = p.kind === 'video' ? p.clip.timelineStart : p.clip.start;
  const audio = p.kind === 'audio' ? { ...p.clip, trackId } : p.kind === 'video' ? p.linkedAudio : undefined;
  const board: TimelineClipboard = {
    clips: p.kind === 'video' ? [{ ...p.clip, trackId, timelineStart: 0 }] : [],
    audioClips: audio ? [{ ...audio, start: audio.start - origin, end: audio.end - origin }] : [],
    textClips: p.kind === 'text' ? [{ ...shiftTextClip(p.clip, -origin), trackId }] : [],
    length: p.kind === 'video' ? getClipTimelineDurationSec(p.clip) : p.clip.end - p.clip.start,
  };
  const occupied = board.clips.length > 0 && isVideoRangeUsed(spec, trackId, timelineStart, timelineStart + board.length);
  return pasteItems(spec, board, timelineStart, occupied ? 'insert' : 'overwrite');
}
