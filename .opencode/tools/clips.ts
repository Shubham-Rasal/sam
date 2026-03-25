/**
 * Clip query tools — read timeline clip state via the Electron HTTP bridge.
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

export const get_clip_details = tool({
  description:
    'Get one clip by id (video clip or audio clip). Response includes kind: "video" | "audio" and the clip object.',
  args: {
    clipId: tool.schema.string().describe('Clip id from timeline state'),
  },
  async execute(args) {
    const q = encodeURIComponent(args.clipId);
    return bridgeFetch(`/api/clip-details?clipId=${q}`);
  },
});

export const get_clips_in_time_range = tool({
  description:
    'List all video clips whose timeline span overlaps [start, end) seconds.',
  args: {
    start: tool.schema.number().describe('Range start (seconds)'),
    end: tool.schema.number().describe('Range end (seconds), exclusive'),
  },
  async execute(args) {
    const s = encodeURIComponent(String(args.start));
    const e = encodeURIComponent(String(args.end));
    return bridgeFetch(`/api/clips-in-range?start=${s}&end=${e}`);
  },
});
