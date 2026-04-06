import type { EditSpec, Clip, AudioClip } from '../editor/types';
import {
  createDefaultTracks,
  DEFAULT_VIDEO_TRACK_ID,
  DEFAULT_AUDIO_TRACK_ID,
} from '../editor/spec-utils';
import type { StudioState } from './studio-types';

function generateId(): string {
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Appends studio-generated image clips (in scene order) and optional voiceover to the edit spec.
 */
export function studioStateToEditSpec(state: StudioState, existingSpec: EditSpec): EditSpec {
  const tracks = [...(existingSpec.tracks?.length ? existingSpec.tracks : createDefaultTracks())];
  const videoTracks = tracks.filter((t) => t.type === 'video').sort((a, b) => a.order - b.order);
  const audioTracks = tracks.filter((t) => t.type === 'audio').sort((a, b) => a.order - b.order);
  const videoTrackId = videoTracks[0]?.id ?? DEFAULT_VIDEO_TRACK_ID;
  const audioTrackId = audioTracks[0]?.id ?? DEFAULT_AUDIO_TRACK_ID;

  const sorted = [...state.scenes].sort((a, b) => a.order - b.order);
  const newClips: Clip[] = [];
  let timelineCursor = 0;
  for (const scene of sorted) {
    const v = scene.variations[scene.activeVariationIndex];
    if (!v?.savedPath) continue;
    const dur = Math.max(0.1, scene.durationSeconds);
    newClips.push({
      id: generateId(),
      trackId: videoTrackId,
      videoPath: v.savedPath,
      mediaType: 'image',
      start: 0,
      end: dur,
      timelineStart: timelineCursor,
    });
    timelineCursor += dur;
  }

  const newAudio: AudioClip[] = [];
  const vo = state.voiceover;
  if (vo?.savedPath && vo.durationSeconds != null && vo.durationSeconds > 0) {
    newAudio.push({
      id: generateId(),
      trackId: audioTrackId,
      audioPath: vo.savedPath,
      start: 0,
      end: vo.durationSeconds,
      volume: 1,
    });
  }

  return {
    ...existingSpec,
    tracks,
    clips: [...(existingSpec.clips ?? []), ...newClips],
    audioClips: [...(existingSpec.audioClips ?? []), ...newAudio],
    captions: existingSpec.captions ?? [],
    overlays: existingSpec.overlays ?? [],
    textClips: existingSpec.textClips ?? [],
  };
}
