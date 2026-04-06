import type { EditSpec, Track, Clip, AudioClip, TextClip, Caption, Overlay } from './types';
import type { SilenceRegion } from '../services/silence-detection';
import { isImageMediaPath } from './media-utils';
import { migrateTextClipToPreviewLayout } from './text-clip-layout';

export const DEFAULT_VIDEO_TRACK_ID = 'track_video_0';
export const DEFAULT_AUDIO_TRACK_ID = 'track_audio_0';
export const DEFAULT_TEXT_TRACK_ID = 'track_text_0';
export const CAPTIONS_TRACK_ID = 'track_captions_0';

export function createDefaultTracks(): Track[] {
  return [
    { id: DEFAULT_VIDEO_TRACK_ID, type: 'video', name: 'Video 1', order: 0 },
    { id: DEFAULT_AUDIO_TRACK_ID, type: 'audio', name: 'Audio 1', order: 0 },
    { id: DEFAULT_TEXT_TRACK_ID, type: 'text', name: 'Text 1', order: 0 },
  ];
}

/**
 * Normalizes a spec to the track-based model. Migrates legacy specs that lack
 * tracks, trackId, or timelineStart.
 */
export function normalizeSpec(spec: EditSpec): EditSpec {
  let tracks = spec.tracks ?? [];
  const clips = [...(spec.clips ?? [])];
  const audioClips = [...(spec.audioClips ?? [])];
  const textClips = [...(spec.textClips ?? [])];

  // Ensure we have at least default tracks
  if (tracks.length === 0) {
    tracks = createDefaultTracks();
  }

  // Ensure text track exists for text clips
  const hasTextTrack = tracks.some((t) => t.type === 'text');
  if (!hasTextTrack) {
    const maxOrder = Math.max(0, ...tracks.map((t) => t.order));
    tracks = [
      ...tracks,
      { id: DEFAULT_TEXT_TRACK_ID, type: 'text', name: 'Text 1', order: maxOrder + 1 },
    ];
  }

  // Migrate captions and overlays to TextClips on a dedicated Captions track
  const captionsToMigrate = spec.captions ?? [];
  const overlaysToMigrate = spec.overlays ?? [];
  const hasCaptionsTrack = tracks.some((t) => t.id === CAPTIONS_TRACK_ID);
  if ((captionsToMigrate.length > 0 || overlaysToMigrate.length > 0) && !hasCaptionsTrack) {
    const maxOrder = Math.max(-1, ...tracks.map((t) => t.order));
    tracks = [
      ...tracks,
      { id: CAPTIONS_TRACK_ID, type: 'text', name: 'Captions', order: maxOrder + 1 },
    ];
  }
  const captionsTrackId = tracks.find((t) => t.id === CAPTIONS_TRACK_ID)?.id ?? DEFAULT_TEXT_TRACK_ID;
  const migratedFromCaptions: TextClip[] = captionsToMigrate.map((c: Caption) => ({
    id: c.id,
    trackId: captionsTrackId,
    start: c.start,
    end: c.end,
    mode: 'block' as const,
    text: c.text,
    position: c.position,
    align: c.align,
    x: c.x,
    y: c.y,
    fontSize: c.fontSize,
    captionStyle: c.captionStyle,
    fontFamilyId: c.fontFamilyId,
  }));
  const migratedFromOverlays: TextClip[] = overlaysToMigrate.map((o: Overlay) => ({
    id: o.id,
    trackId: captionsTrackId,
    start: o.start,
    end: o.end,
    mode: 'block' as const,
    text: o.text,
    position: o.position ?? (o.type === 'lower-third' ? 'bottom' : 'center'),
    align: o.align,
    x: o.x,
    y: o.y,
    fontSize: o.fontSize,
    captionStyle: o.captionStyle,
    fontFamilyId: o.fontFamilyId,
  }));
  const allTextClips = [...migratedFromCaptions, ...migratedFromOverlays, ...textClips];

  const videoTracks = tracks.filter((t) => t.type === 'video').sort((a, b) => a.order - b.order);
  const audioTracks = tracks.filter((t) => t.type === 'audio').sort((a, b) => a.order - b.order);
  const firstVideoTrackId = videoTracks[0]?.id ?? DEFAULT_VIDEO_TRACK_ID;
  const firstAudioTrackId = audioTracks[0]?.id ?? DEFAULT_AUDIO_TRACK_ID;
  const firstTextTrackId = tracks.find((t) => t.type === 'text')?.id ?? DEFAULT_TEXT_TRACK_ID;

  // Migrate clips: add trackId and timelineStart if missing
  let timelinePos = 0;
  const migratedClips: Clip[] = clips.map((clip) => {
    const legacyClip = clip as Clip & { trackId?: string; timelineStart?: number };
    const trackId = legacyClip.trackId ?? firstVideoTrackId;
    const clipDuration = clip.end - clip.start;
    const timelineStart = legacyClip.timelineStart ?? timelinePos;
    timelinePos = timelineStart + clipDuration;
    const mediaType =
      clip.mediaType ??
      (isImageMediaPath(clip.videoPath) ? ('image' as const) : ('video' as const));
    return {
      ...clip,
      trackId,
      timelineStart,
      mediaType,
    };
  });

  // Migrate audioClips: add trackId if missing
  const migratedAudioClips: AudioClip[] = audioClips.map((ac) => {
    const legacy = ac as AudioClip & { trackId?: string };
    return {
      ...ac,
      trackId: legacy.trackId ?? firstAudioTrackId,
    };
  });

  // Migrate textClips: add trackId if missing; picture layout (previewX/Y) from legacy fields
  const migratedTextClips: TextClip[] = allTextClips.map((tc) => {
    const legacy = tc as TextClip & { trackId?: string };
    return migrateTextClipToPreviewLayout({
      ...tc,
      trackId: legacy.trackId ?? firstTextTrackId,
    });
  });

  return {
    ...spec,
    tracks,
    clips: migratedClips,
    captions: [],
    overlays: [],
    audioClips: migratedAudioClips,
    textClips: migratedTextClips,
  };
}

export function getVideoTracks(spec: EditSpec): Track[] {
  return (spec.tracks ?? []).filter((t) => t.type === 'video').sort((a, b) => a.order - b.order);
}

/**
 * Video tracks in order for compositing: first = back, last = front.
 * Timeline lists tracks top-to-bottom via {@link getVideoTracks} (lower `order` at top).
 * React stacks later siblings on top, so we reverse for preview/export so the top timeline row wins overlaps.
 */
export function getVideoTracksCompositionOrder(spec: EditSpec): Track[] {
  const tracks = getVideoTracks(spec);
  return [...tracks].reverse();
}

export function getAudioTracks(spec: EditSpec): Track[] {
  return (spec.tracks ?? []).filter((t) => t.type === 'audio').sort((a, b) => a.order - b.order);
}

/**
 * Returns the audio track ID that corresponds to the given video track (by index).
 * Video track 1 → Audio track 1, Video track 2 → Audio track 2, etc.
 * Creates the audio track if it doesn't exist.
 */
export function getOrCreateAudioTrackForVideoTrack(
  spec: EditSpec,
  videoTrackId: string
): { audioTrackId: string; tracks: Track[] } {
  const videoTracks = getVideoTracks(spec);
  const videoIdx = videoTracks.findIndex((t) => t.id === videoTrackId);
  const audioTracks = getAudioTracks(spec);
  let tracks = [...(spec.tracks ?? [])];

  if (videoIdx < 0) {
    return { audioTrackId: audioTracks[0]?.id ?? DEFAULT_AUDIO_TRACK_ID, tracks };
  }

  let audioTrack = audioTracks[videoIdx];
  if (!audioTrack) {
    const maxOrder = Math.max(-1, ...tracks.map((t) => t.order));
    const newTrack: Track = {
      id: `track_audio_${Date.now()}`,
      type: 'audio',
      name: `Audio ${audioTracks.length + 1}`,
      order: maxOrder + 1,
    };
    tracks = [...tracks, newTrack];
    audioTrack = newTrack;
  }

  return { audioTrackId: audioTrack.id, tracks };
}

export function getClipsForTrack(spec: EditSpec, trackId: string): Clip[] {
  return (spec.clips ?? []).filter((c) => c.trackId === trackId).sort((a, b) => a.timelineStart - b.timelineStart);
}

export function getAudioClipsForTrack(spec: EditSpec, trackId: string): AudioClip[] {
  return (spec.audioClips ?? []).filter((a) => a.trackId === trackId).sort((a, b) => a.start - b.start);
}

export function getTextTracks(spec: EditSpec): Track[] {
  return (spec.tracks ?? []).filter((t) => t.type === 'text').sort((a, b) => a.order - b.order);
}

export function getTextClipsForTrack(spec: EditSpec, trackId: string): TextClip[] {
  return (spec.textClips ?? []).filter((c) => c.trackId === trackId).sort((a, b) => a.start - b.start);
}

export function getTrack(spec: EditSpec, trackId: string): Track | undefined {
  return spec.tracks?.find((t) => t.id === trackId);
}

export function isTrackLocked(spec: EditSpec, trackId: string): boolean {
  return getTrack(spec, trackId)?.locked === true;
}

export function isTrackHidden(spec: EditSpec, trackId: string): boolean {
  return getTrack(spec, trackId)?.hidden === true;
}

export function isTrackMuted(spec: EditSpec, trackId: string): boolean {
  return getTrack(spec, trackId)?.muted === true;
}

export type DeleteTrackResult = { ok: true; spec: EditSpec } | { ok: false; reason: string };

/** True if the track exists, is unlocked, and is not the last track of its type. */
export function canDeleteTrack(spec: EditSpec, trackId: string): boolean {
  const track = getTrack(spec, trackId);
  if (!track || track.locked) return false;
  if (track.type === 'video') return getVideoTracks(spec).length > 1;
  if (track.type === 'audio') return getAudioTracks(spec).length > 1;
  return getTextTracks(spec).length > 1;
}

/**
 * Remove a track and all clips on it. Video: also removes audio clips linked to removed video clips.
 * Keeps at least one video, audio, and text track.
 */
export function deleteTrackFromSpec(spec: EditSpec, trackId: string): DeleteTrackResult {
  const track = getTrack(spec, trackId);
  if (!track) return { ok: false, reason: 'Track not found' };
  if (track.locked) return { ok: false, reason: 'Unlock the track first' };
  if (track.type === 'video' && getVideoTracks(spec).length <= 1) {
    return { ok: false, reason: 'Cannot delete the last video track' };
  }
  if (track.type === 'audio' && getAudioTracks(spec).length <= 1) {
    return { ok: false, reason: 'Cannot delete the last audio track' };
  }
  if (track.type === 'text' && getTextTracks(spec).length <= 1) {
    return { ok: false, reason: 'Cannot delete the last text track' };
  }

  const tracks = (spec.tracks ?? []).filter((t) => t.id !== trackId);
  let clips = [...(spec.clips ?? [])];
  let audioClips = [...(spec.audioClips ?? [])];
  let textClips = [...(spec.textClips ?? [])];

  if (track.type === 'video') {
    const removedVideoIds = new Set(
      clips.filter((c) => c.trackId === trackId).map((c) => c.id)
    );
    clips = clips.filter((c) => c.trackId !== trackId);
    audioClips = audioClips.filter(
      (a) => !(a.linkedClipId && removedVideoIds.has(a.linkedClipId))
    );
  } else if (track.type === 'audio') {
    audioClips = audioClips.filter((a) => a.trackId !== trackId);
  } else {
    textClips = textClips.filter((tc) => tc.trackId !== trackId);
  }

  return { ok: true, spec: { ...spec, tracks, clips, audioClips, textClips } };
}

/**
 * When video clips are removed, drop audio rows that were paired with those clips
 * (`linkedClipId`). Prevents deleted media paths from staying in the saved spec.
 * To keep only the audio, unlink first (see `unlinkAudioForVideoClip`).
 */
export function unlinkAudioFromDeletedClips(
  audioClips: AudioClip[] | undefined,
  removedClipIds: Set<string>
): AudioClip[] | undefined {
  if (!audioClips?.length || removedClipIds.size === 0) return audioClips;
  return audioClips.filter(
    (a) => !(a.linkedClipId && removedClipIds.has(a.linkedClipId))
  );
}

/** Clear `linkedClipId` on the audio row(s) tied to this video clip (keep both clips on the timeline). */
export function unlinkAudioForVideoClip(spec: EditSpec, videoClipId: string): EditSpec {
  return {
    ...spec,
    audioClips: (spec.audioClips ?? []).map((a) =>
      a.linkedClipId === videoClipId ? { ...a, linkedClipId: undefined } : a
    ),
  };
}

/** Must match `FPS` in `MainComposition.tsx` for duration parity. */
const EDIT_SPEC_DURATION_FPS = 30;

/**
 * Total timeline length in frames (same logic as `getMainCompositionDuration` in MainComposition).
 */
export function getEditSpecDurationFrames(spec: EditSpec): number {
  let maxEndFrame = 1;
  for (const clip of spec.clips) {
    const from = Math.round(clip.timelineStart * EDIT_SPEC_DURATION_FPS);
    const trimB = Math.round(clip.start * EDIT_SPEC_DURATION_FPS);
    const trimA = Math.round(clip.end * EDIT_SPEC_DURATION_FPS);
    maxEndFrame = Math.max(maxEndFrame, from + Math.max(1, trimA - trimB));
  }
  for (const a of spec.audioClips ?? []) {
    const from = Math.round(a.start * EDIT_SPEC_DURATION_FPS);
    const trimBs = a.trimBefore ?? 0;
    const trimAs = a.trimAfter ?? trimBs + (a.end - a.start);
    const trimB = Math.round(trimBs * EDIT_SPEC_DURATION_FPS);
    const trimA = Math.round(trimAs * EDIT_SPEC_DURATION_FPS);
    maxEndFrame = Math.max(maxEndFrame, from + Math.max(1, trimA - trimB));
  }
  for (const tc of spec.textClips ?? []) {
    const from = Math.round(tc.start * EDIT_SPEC_DURATION_FPS);
    maxEndFrame = Math.max(
      maxEndFrame,
      from + Math.max(1, Math.round(tc.end * EDIT_SPEC_DURATION_FPS) - from)
    );
  }
  return Math.max(1, maxEndFrame);
}

export function getEditSpecDurationSeconds(spec: EditSpec): number {
  return getEditSpecDurationFrames(spec) / EDIT_SPEC_DURATION_FPS;
}

// ---------------------------------------------------------------------------
// Silence removal
// ---------------------------------------------------------------------------

function generateSilenceId(): string {
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Merge a sorted list of [start, end] intervals that overlap or are adjacent.
 */
function mergeIntervals(intervals: [number, number][]): [number, number][] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    const cur = sorted[i];
    if (cur[0] <= last[1]) {
      last[1] = Math.max(last[1], cur[1]);
    } else {
      merged.push([...cur]);
    }
  }
  return merged;
}

/**
 * Apply silence cuts to a video clip (and any linked audio clips).
 * Splits the clip at each cut boundary, removes silent segments, and compacts
 * the timeline by shifting all subsequent clips left.
 */
export function applySilenceCuts(
  spec: EditSpec,
  clip: Clip,
  regions: SilenceRegion[],
  paddingSec: number
): EditSpec {
  const speed = clip.speed ?? 1;
  const MIN_KEEP = 0.05; // seconds — discard tiny slivers

  // 1. Shrink each region by padding to preserve a bit of audio at boundaries
  const cutIntervals: [number, number][] = [];
  for (const r of regions) {
    const cs = r.start + paddingSec;
    const ce = r.end - paddingSec;
    if (ce - cs >= 0.01) {
      cutIntervals.push([cs, ce]);
    }
  }

  if (cutIntervals.length === 0) return spec; // nothing to do

  // 2. Sort + merge overlapping cuts
  const cuts = mergeIntervals(cutIntervals);

  // 3. Clamp cuts to clip source range
  const srcStart = clip.start;
  const srcEnd = clip.end;
  const clampedCuts = cuts
    .map(([s, e]) => [Math.max(s, srcStart), Math.min(e, srcEnd)] as [number, number])
    .filter(([s, e]) => e - s >= 0.01);

  if (clampedCuts.length === 0) return spec;

  // 4. Invert cuts → keep intervals within [srcStart, srcEnd]
  const keepIntervals: [number, number][] = [];
  let cursor = srcStart;
  for (const [cs, ce] of clampedCuts) {
    if (cs > cursor + MIN_KEEP) {
      keepIntervals.push([cursor, cs]);
    }
    cursor = ce;
  }
  if (srcEnd - cursor > MIN_KEEP) {
    keepIntervals.push([cursor, srcEnd]);
  }

  // 5. Compute total source-time removed → timeline time removed
  const totalCutSource = clampedCuts.reduce((acc, [s, e]) => acc + (e - s), 0);
  const totalRemovedTimeline = totalCutSource / speed;

  // 6. Build replacement clips
  let accTimeline = clip.timelineStart;
  const newClips: Clip[] = keepIntervals.map(([s, e]) => {
    const newClip: Clip = {
      ...clip,
      id: generateSilenceId(),
      start: s,
      end: e,
      timelineStart: accTimeline,
    };
    accTimeline += (e - s) / speed;
    return newClip;
  });

  // 7. Handle linked audio clips (AudioClip.linkedClipId === clip.id)
  const linkedAudio = (spec.audioClips ?? []).filter((ac) => ac.linkedClipId === clip.id);

  // Build replacement audio clips using identical source-time keep intervals.
  // AudioClip uses timeline start/end (not source trim), but linked audio is 1:1
  // with the video clip's source audio, so same source intervals apply.
  const newAudioClips: AudioClip[] = [];
  for (const ac of linkedAudio) {
    let accAudioTimeline = clip.timelineStart;
    for (const [s, e] of keepIntervals) {
      const dur = (e - s) / speed;
      newAudioClips.push({
        ...ac,
        id: generateSilenceId(),
        linkedClipId: undefined, // only first segment keeps the link; rest are standalone
        start: accAudioTimeline,
        end: accAudioTimeline + dur,
        trimBefore: s,
        trimAfter: undefined,
      } as AudioClip);
      accAudioTimeline += dur;
    }
  }
  // Re-link the first new audio clip to the first new video clip (if any)
  if (newAudioClips.length > 0 && newClips.length > 0) {
    newAudioClips[0] = { ...newAudioClips[0], linkedClipId: newClips[0].id };
  }

  // 8. Replace original clip; shift subsequent clips
  const clipTimelineEnd = clip.timelineStart + (srcEnd - srcStart) / speed;

  const updatedClips = (spec.clips ?? [])
    .filter((c) => c.id !== clip.id)
    .map((c) => {
      if (c.timelineStart >= clipTimelineEnd) {
        return { ...c, timelineStart: c.timelineStart - totalRemovedTimeline };
      }
      return c;
    });

  // Insert new clips at the correct position (sorted by timelineStart)
  const allClips = [...updatedClips, ...newClips].sort((a, b) => a.timelineStart - b.timelineStart);

  // 9. Shift subsequent audio clips (non-linked)
  const linkedAudioIds = new Set(linkedAudio.map((a) => a.id));
  const updatedAudioClips = (spec.audioClips ?? [])
    .filter((ac) => !linkedAudioIds.has(ac.id))
    .map((ac) => {
      if (ac.start >= clipTimelineEnd) {
        return { ...ac, start: ac.start - totalRemovedTimeline, end: ac.end - totalRemovedTimeline };
      }
      return ac;
    });

  const allAudioClips = [...updatedAudioClips, ...newAudioClips];

  return { ...spec, clips: allClips, audioClips: allAudioClips };
}
