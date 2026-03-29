/**
 * Perception & context tools — transcripts, frames, media info, editor context, undo.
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

export const get_transcript = tool({
  description:
    'Get stored transcript segments for a video file path (from library index / video understanding). Returns timed segments with text.',
  args: {
    path: tool.schema.string().describe('Absolute path to the video file'),
  },
  async execute(args) {
    const q = encodeURIComponent(args.path);
    return bridgeFetch(`/api/transcript?path=${q}`);
  },
});

export const search_transcript = tool({
  description:
    'Search indexed assets by phrase; returns matching transcript segments (or sample segments) for relevant videos.',
  args: {
    query: tool.schema.string().describe('Phrase to search for in transcripts / indexed text'),
  },
  async execute(args) {
    const q = encodeURIComponent(args.query);
    return bridgeFetch(`/api/search-transcript?query=${q}`);
  },
});

export const extract_frame = tool({
  description:
    'Extract a single JPEG frame from a video at a given time (seconds). Saves under workspace downloads/frames.',
  args: {
    path: tool.schema.string().describe('Absolute path to the video file'),
    timeSeconds: tool.schema.number().describe('Time in seconds within the source file'),
  },
  async execute(args) {
    return bridgeFetch('/api/extract-frame', {
      method: 'POST',
      body: JSON.stringify({ path: args.path, timeSeconds: args.timeSeconds }),
    });
  },
});

export const transcribe = tool({
  description:
    'Transcribe speech in a video or audio file using local Whisper (whisper.cpp). Returns timed segments and full text. ' +
    'Optional time range limits how much is processed (defaults to the full file). First run may download the Whisper model.',
  args: {
    path: tool.schema.string().describe('Absolute path to a video or audio file'),
    clipStart: tool.schema
      .number()
      .optional()
      .describe('Start time in seconds within the file (default 0)'),
    clipEnd: tool.schema
      .number()
      .optional()
      .describe('End time in seconds (exclusive); omit to transcribe to end of file'),
    modelName: tool.schema
      .string()
      .optional()
      .describe('Whisper GGML model name (e.g. ggml-base.en); omit for default'),
  },
  async execute(args) {
    return bridgeFetch('/api/transcribe', {
      method: 'POST',
      body: JSON.stringify({
        path: args.path,
        clipStart: args.clipStart,
        clipEnd: args.clipEnd,
        modelName: args.modelName,
      }),
    });
  },
});

export const extract_video_clip = tool({
  description:
    'Cut a time range from a source video with ffmpeg (stream copy) and save a new file under workspace downloads/clips. Use for creating subclips from indexed workspace videos; then you can timeline_add_clip the output path. endSeconds is exclusive.',
  args: {
    path: tool.schema.string().describe('Absolute path to the source video file'),
    startSeconds: tool.schema.number().describe('Start time in seconds (inclusive)'),
    endSeconds: tool.schema.number().describe('End time in seconds (exclusive)'),
    outputBasename: tool.schema
      .string()
      .optional()
      .describe('Optional output filename without extension; sanitized if omitted'),
  },
  async execute(args) {
    return bridgeFetch('/api/extract-video-clip', {
      method: 'POST',
      body: JSON.stringify({
        path: args.path,
        startSeconds: args.startSeconds,
        endSeconds: args.endSeconds,
        outputBasename: args.outputBasename,
      }),
    });
  },
});

export const get_media_info = tool({
  description: 'Run ffprobe on a media file; returns JSON with format and stream metadata.',
  args: {
    path: tool.schema.string().describe('Absolute path to video or audio file'),
  },
  async execute(args) {
    const q = encodeURIComponent(args.path);
    return bridgeFetch(`/api/media-info?path=${q}`);
  },
});

export const get_editor_context = tool({
  description:
    'Get playhead time, selection (selected clip/track), timeline summary (counts, duration), validation issues, and selected clip details.',
  args: {},
  async execute(_args, _context) {
    return bridgeFetch('/api/editor-context');
  },
});

export const undo_last_edit = tool({
  description:
    'Undo the last timeline change applied by the agent (one step). Requires user approval.',
  args: {},
  async execute(_args, _context) {
    return bridgeFetch('/api/undo', { method: 'POST', body: '{}' });
  },
});
