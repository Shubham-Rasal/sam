/**
 * Navigation tools for the SAM video editor. Call the Electron HTTP bridge.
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

export const seek_to = tool({
  description: 'Seek playhead to time (seconds). Requires approval.',
  args: {
    time: tool.schema.number().describe('Time in seconds to seek to'),
  },
  async execute(args) {
    return bridgeFetch('/api/seek-to', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const set_in_point = tool({
  description: 'Set in point at the given time. Requires approval.',
  args: {
    time: tool.schema.number().describe('Time in seconds for in point'),
  },
  async execute(args) {
    return bridgeFetch('/api/set-in-point', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});

export const set_out_point = tool({
  description: 'Set out point at the given time. Requires approval.',
  args: {
    time: tool.schema.number().describe('Time in seconds for out point'),
  },
  async execute(args) {
    return bridgeFetch('/api/set-out-point', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});
