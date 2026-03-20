import type { EditSpec, Track, Clip, AudioClip } from './types';
import { isImageMediaPath } from './media-utils';

export const DEFAULT_VIDEO_TRACK_ID = 'track_video_0';
export const DEFAULT_AUDIO_TRACK_ID = 'track_audio_0';

export function createDefaultTracks(): Track[] {
  return [
    { id: DEFAULT_VIDEO_TRACK_ID, type: 'video', name: 'Video 1', order: 0 },
    { id: DEFAULT_AUDIO_TRACK_ID, type: 'audio', name: 'Audio 1', order: 0 },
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

  // Ensure we have at least default tracks
  if (tracks.length === 0) {
    tracks = createDefaultTracks();
  }

  const videoTracks = tracks.filter((t) => t.type === 'video').sort((a, b) => a.order - b.order);
  const audioTracks = tracks.filter((t) => t.type === 'audio').sort((a, b) => a.order - b.order);
  const firstVideoTrackId = videoTracks[0]?.id ?? DEFAULT_VIDEO_TRACK_ID;
  const firstAudioTrackId = audioTracks[0]?.id ?? DEFAULT_AUDIO_TRACK_ID;

  // Migrate clips: add trackId and timelineStart if missing
  let timelinePos = 0;
  const migratedClips: Clip[] = clips.map((clip, i) => {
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

  return {
    ...spec,
    tracks,
    clips: migratedClips,
    audioClips: migratedAudioClips,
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

export function getClipsForTrack(spec: EditSpec, trackId: string): Clip[] {
  return (spec.clips ?? []).filter((c) => c.trackId === trackId).sort((a, b) => a.timelineStart - b.timelineStart);
}

export function getAudioClipsForTrack(spec: EditSpec, trackId: string): AudioClip[] {
  return (spec.audioClips ?? []).filter((a) => a.trackId === trackId).sort((a, b) => a.start - b.start);
}
