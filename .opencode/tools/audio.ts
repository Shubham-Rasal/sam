/**
 * Audio tools — volume, fades, speed, transcripts, silence detection via the Electron HTTP bridge.
 */
import { tool } from '@opencode-ai/plugin';

const BRIDGE = process.env.SAM_BRIDGE_URL ?? 'http://127.0.0.1:7824';

async function bridgeFetch(path: string, init?: RequestInit): Promise<string> {
  const res = await fetch(`${BRIDGE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Bridge ${res.status}: ${text}`);
  return text;
}

export const get_audio_clips = tool({
  description: 'Return all audio clips on the timeline (paths, timing, volume, fades, linked video).',
  args: {},
  async execute() {
    return bridgeFetch('/api/audio-clips');
  },
});

export const get_clip_analysis = tool({
  description:
    'Run local Whisper transcription on the media file referenced by a timeline clip id (video or audio). Same engine as perception_transcribe.',
  args: {
    clipId: tool.schema.string().describe('Video or audio clip id'),
  },
  async execute(args) {
    const q = encodeURIComponent(args.clipId);
    return bridgeFetch(`/api/clip-analysis?clipId=${q}`);
  },
});

export const get_clip_transcript = tool({
  description:
    'Get indexed transcript segments for the file referenced by a timeline clip id (video or audio path).',
  args: {
    clipId: tool.schema.string().describe('Video or audio clip id'),
  },
  async execute(args) {
    const q = encodeURIComponent(args.clipId);
    return bridgeFetch(`/api/clip-transcript?clipId=${q}`);
  },
});

export const set_volume = tool({
  description:
    'Set volume for an audio track or a single audio clip (0–1). Requires approval.',
  args: {
    volume: tool.schema.number().describe('Volume 0–1'),
    trackId: tool.schema.string().optional().describe('Audio track id (mutually exclusive with audioClipId)'),
    audioClipId: tool.schema.string().optional().describe('Single audio clip id'),
  },
  async execute(args) {
    return bridgeFetch('/api/set-volume', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const set_track_muted = tool({
  description: 'Mute or unmute a track (independent of volume). Requires approval.',
  args: {
    trackId: tool.schema.string().describe('Track id'),
    muted: tool.schema.boolean().describe('True to mute track in the mix'),
  },
  async execute(args) {
    return bridgeFetch('/api/set-track-muted', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const set_clip_speed = tool({
  description:
    'Set playback speed multiplier for a video clip (1 = normal). Requires approval.',
  args: {
    clipId: tool.schema.string().describe('Video clip id'),
    speed: tool.schema.number().describe('Speed multiplier, must be > 0'),
  },
  async execute(args) {
    return bridgeFetch('/api/set-clip-speed', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const set_audio_fade = tool({
  description:
    'Set fade-in and/or fade-out duration (seconds) on an audio clip. Requires approval.',
  args: {
    audioClipId: tool.schema.string().describe('Audio clip id'),
    fadeInDuration: tool.schema.number().optional().describe('Fade-in duration from clip start (seconds)'),
    fadeOutDuration: tool.schema.number().optional().describe('Fade-out duration before clip end (seconds)'),
  },
  async execute(args) {
    return bridgeFetch('/api/set-audio-fade', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const trim_audio_clip = tool({
  description:
    'Trim an audio clip in source time (trimBefore / trimAfter in seconds). Requires approval.',
  args: {
    audioClipId: tool.schema.string().describe('Audio clip id'),
    trimBefore: tool.schema.number().optional().describe('Source trim start offset (seconds)'),
    trimAfter: tool.schema.number().optional().describe('Source trim end offset (seconds)'),
  },
  async execute(args) {
    return bridgeFetch('/api/trim-audio-clip', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const find_silent_sections = tool({
  description:
    'Detect silent regions in a media file using ffmpeg silencedetect. Pass either path or clipId.',
  args: {
    path: tool.schema.string().optional().describe('Absolute path to the video or audio file'),
    clipId: tool.schema.string().optional().describe('Timeline clip id (alternative to path)'),
    minSilenceDuration: tool.schema.number().optional().describe('Minimum silence length in seconds (default 0.5)'),
    noiseThresholdDb: tool.schema.number().optional().describe('dB threshold below which audio is silence (default -50)'),
  },
  async execute(args) {
    return bridgeFetch('/api/find-silent-sections', {
      method: 'POST',
      body: JSON.stringify({
        path: args.path,
        clipId: args.clipId,
        minSilenceDuration: args.minSilenceDuration,
        noiseThresholdDb: args.noiseThresholdDb,
      }),
    });
  },
});
