import type { AudioClip, Clip, EditSpec, TextClip } from './types';
import {
  getOrCreateAudioTrackForVideoTrack,
  normalizeSpec,
} from './spec-utils';

export const TIMELINE_CLIP_TRANSFER_MIME = 'application/x-sam-timeline-clip';

export type TimelineTransferSource = 'main' | 'playground';

export type TimelineClipTransferPayload =
  | { source: TimelineTransferSource; kind: 'video'; clip: Clip; linkedAudio?: AudioClip }
  | { source: TimelineTransferSource; kind: 'audio'; clip: AudioClip }
  | { source: TimelineTransferSource; kind: 'text'; clip: TextClip };

function genId(): string {
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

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

/**
 * Insert payload at drop position. `trackId` is the target video/audio/text track from the drop zone.
 */
export function insertTransferPayloadIntoSpec(
  spec: EditSpec,
  p: TimelineClipTransferPayload,
  trackId: string,
  timelineStart: number
): EditSpec {
  const t0 = Math.max(0, timelineStart);

  if (p.kind === 'video') {
    const clip = p.clip as Clip;
    const oldTl = clip.timelineStart;
    const delta = t0 - oldTl;
    const newVid = genId();
    const nextClip: Clip = {
      ...clip,
      id: newVid,
      trackId,
      timelineStart: t0,
    };
    let nextSpec: EditSpec = {
      ...spec,
      clips: [...spec.clips, nextClip],
    };
    if (p.linkedAudio) {
      const { audioTrackId, tracks: tr } = getOrCreateAudioTrackForVideoTrack(nextSpec, trackId);
      const a = p.linkedAudio;
      const newAid = genId();
      const nextA: AudioClip = {
        ...a,
        id: newAid,
        trackId: audioTrackId,
        start: a.start + delta,
        end: a.end + delta,
        linkedClipId: newVid,
      };
      nextSpec = {
        ...nextSpec,
        tracks: tr,
        audioClips: [...(nextSpec.audioClips ?? []), nextA],
      };
    }
    return normalizeSpec(nextSpec);
  }

  if (p.kind === 'audio') {
    const a = p.clip as AudioClip;
    const dur = Math.max(0.001, a.end - a.start);
    const newAid = genId();
    const nextA: AudioClip = {
      ...a,
      id: newAid,
      trackId,
      start: t0,
      end: t0 + dur,
    };
    return normalizeSpec({
      ...spec,
      audioClips: [...(spec.audioClips ?? []), nextA],
    });
  }

  const tc = p.clip as TextClip;
  const dur = Math.max(0.001, tc.end - tc.start);
  const newId = genId();
  const nextT: TextClip = {
    ...tc,
    id: newId,
    trackId,
    start: t0,
    end: t0 + dur,
  };
  return normalizeSpec({
    ...spec,
    textClips: [...(spec.textClips ?? []), nextT],
  });
}
