/**
 * Timeline tools for the SAM video editor. Call the Electron HTTP bridge.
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

export const get_timeline_state = tool({
  description: 'Get current timeline state (clips, captions, overlays)',
  args: {},
  async execute(_args, _context) {
    return bridgeFetch('/api/timeline');
  },
});

export const add_clip = tool({
  description: 'Add a video clip to the timeline. Requires user approval.',
  args: {
    path: tool.schema.string().describe('Absolute path to the video file'),
    start: tool.schema.number().optional().describe('Start time in source video seconds'),
    end: tool.schema.number().optional().describe('End time in source video seconds'),
  },
  async execute(args) {
    const body = JSON.stringify(args);
    return bridgeFetch('/api/add-clip', { method: 'POST', body });
  },
});

export const delete_clip = tool({
  description: 'Delete a clip from the timeline. Requires approval.',
  args: {
    clipId: tool.schema.string().describe('ID of the clip to delete'),
  },
  async execute(args) {
    return bridgeFetch('/api/delete-clip', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const split_at_time = tool({
  description: 'Split the clip at the given time (seconds). Requires approval.',
  args: {
    time: tool.schema.number().describe('Time in seconds to split at'),
  },
  async execute(args) {
    return bridgeFetch('/api/split-at-time', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const add_caption = tool({
  description: 'Add a caption. Requires approval.',
  args: {
    text: tool.schema.string().describe('Caption text'),
    start: tool.schema.number().describe('Start time in timeline seconds'),
    end: tool.schema.number().describe('End time in timeline seconds'),
  },
  async execute(args) {
    return bridgeFetch('/api/add-caption', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const add_overlay = tool({
  description: 'Add title or lower-third overlay. Requires approval.',
  args: {
    type: tool.schema.enum(['title', 'lower-third']).describe('Overlay type'),
    text: tool.schema.string().describe('Overlay text'),
    start: tool.schema.number().describe('Start time in timeline seconds'),
    end: tool.schema.number().describe('End time in timeline seconds'),
  },
  async execute(args) {
    return bridgeFetch('/api/add-overlay', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});
