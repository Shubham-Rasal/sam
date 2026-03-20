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
