import type { EditSpec, Track, TrackType, Clip, AudioClip, TextClip, Caption, Overlay } from './types';
import { TIMELINE_FPS, getClipTimelineDurationSec, isImageMediaPath } from './media-utils';
import { migrateTextClipToPreviewLayout } from './text-clip-layout';

export const DEFAULT_VIDEO_TRACK_ID = 'track_video_0';
export const DEFAULT_AUDIO_TRACK_ID = 'track_audio_0';
export const DEFAULT_TEXT_TRACK_ID = 'track_text_0';
export const CAPTIONS_TRACK_ID = 'track_captions_0';

let idCounter = 0;
export function newItemId(): string {
  idCounter += 1;
  return `id_${Date.now()}_${idCounter.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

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
  if (captionsToMigrate.length > 0 || overlaysToMigrate.length > 0) tracks = withCaptionsTrack(tracks);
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
    // Already current: keep the same object so unchanged clips do not re-render after every edit.
    if (legacyClip.trackId != null && legacyClip.timelineStart != null && clip.mediaType) {
      timelinePos = clip.timelineStart + getClipTimelineDurationSec(clip);
      return clip;
    }
    const trackId = legacyClip.trackId ?? firstVideoTrackId;
    const clipDuration = getClipTimelineDurationSec(clip);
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
    if (legacy.trackId != null) return ac;
    return {
      ...ac,
      trackId: legacy.trackId ?? firstAudioTrackId,
    };
  });

  // Migrate textClips: add trackId if missing; picture layout (previewX/Y) from legacy fields
  const migratedTextClips: TextClip[] = allTextClips.map((tc) => {
    const legacy = tc as TextClip & { trackId?: string };
    // Like clips above: a caption that is already current keeps its object, and so its rendering.
    return migrateTextClipToPreviewLayout(
      legacy.trackId != null ? tc : { ...tc, trackId: firstTextTrackId }
    );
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

const TRACK_KIND_NAME: Record<TrackType, string> = { video: 'Video', audio: 'Audio', text: 'Text' };

/**
 * Add a track. A new video track goes on top, in front of the others: below them it would be
 * covered and anything put on it would seem to vanish.
 */
export function addTrack(spec: EditSpec, type: TrackType, name?: string): { spec: EditSpec; trackId: string } {
  const tracks = spec.tracks?.length ? spec.tracks : createDefaultTracks();
  const orders = tracks.filter((t) => t.type === type).map((t) => t.order);
  const kind = TRACK_KIND_NAME[type];
  const taken = new Set(tracks.map((t) => t.name));
  let n = orders.length + 1;
  while (taken.has(`${kind} ${n}`)) n += 1;
  const track: Track = {
    id: `track_${type}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    name: name ?? `${kind} ${n}`,
    order: type === 'video' ? Math.min(1, ...orders) - 1 : Math.max(-1, ...orders) + 1,
  };
  return { spec: { ...spec, tracks: [...tracks, track] }, trackId: track.id };
}

/** Where clips go when no track was chosen: the main track, not an overlay track above it. */
export function getMainVideoTrack(spec: EditSpec): Track | undefined {
  const open = getVideoTracks(spec).filter((t) => !t.locked);
  return open.find((t) => t.id === DEFAULT_VIDEO_TRACK_ID) ?? open[open.length - 1];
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
 * Frames an item occupies. Start and end are rounded separately, so two items that touch in time
 * also touch in frames (rounding the length instead leaves one-frame holes).
 */
export function toFrameRange(startSec: number, endSec: number): { from: number; duration: number } {
  const from = Math.round(startSec * TIMELINE_FPS);
  return { from, duration: Math.max(1, Math.round(endSec * TIMELINE_FPS) - from) };
}

/** Total timeline length in frames, shared by the preview and the export. */
export function getEditSpecDurationFrames(spec: EditSpec): number {
  let last = 1;
  const include = (start: number, end: number) => {
    const r = toFrameRange(start, end);
    last = Math.max(last, r.from + r.duration);
  };
  for (const c of spec.clips) include(c.timelineStart, c.timelineStart + getClipTimelineDurationSec(c));
  for (const a of spec.audioClips ?? []) include(a.start, a.end);
  for (const t of spec.textClips ?? []) include(t.start, t.end);
  return last;
}

export function getEditSpecDurationSeconds(spec: EditSpec): number {
  return getEditSpecDurationFrames(spec) / TIMELINE_FPS;
}

/** The tracks with a Captions track, added on top if there is none yet. */
export function withCaptionsTrack(tracks: Track[] = []): Track[] {
  if (tracks.some((t) => t.id === CAPTIONS_TRACK_ID)) return tracks;
  const order = Math.max(-1, ...tracks.map((t) => t.order)) + 1;
  return [...tracks, { id: CAPTIONS_TRACK_ID, type: 'text', name: 'Captions', order }];
}

/** Adds a text track holding one text layer per entry. */
export function addTextTrackWithClips(
  spec: EditSpec,
  trackId: string,
  name: string,
  entries: Array<{ text: string; start: number; end: number }>
): EditSpec {
  const tracks = spec.tracks ?? createDefaultTracks();
  const order = Math.max(-1, ...tracks.filter((t) => t.type === 'text').map((t) => t.order)) + 1;
  return {
    ...spec,
    tracks: [...tracks, { id: trackId, type: 'text', name, order }],
    textClips: [
      ...(spec.textClips ?? []),
      ...entries.map(({ text, start, end }) => ({ id: newItemId(), trackId, mode: 'block' as const, text, start, end })),
    ],
  };
}
