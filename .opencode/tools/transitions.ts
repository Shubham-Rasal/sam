/**
 * Clip transitions via the Electron HTTP bridge.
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

export const set_transition = tool({
  description:
    'Set the outgoing transition from a clip to the next clip on the same track (crossfade, fade, etc.). Requires approval.',
  args: {
    clipId: tool.schema.string().describe('Video clip id'),
    transition: tool.schema
      .object({
        type: tool.schema.string().describe('Transition type: none, crossfade, fade, dissolve, slide_*, wipe_*, zoom, rotate, flip'),
        durationSeconds: tool.schema.number().optional().describe('Transition duration in seconds'),
      })
      .describe('Transition config'),
  },
  async execute(args) {
    return bridgeFetch('/api/set-transition', {
      method: 'POST',
      body: JSON.stringify({ clipId: args.clipId, transition: args.transition }),
    });
  },
});
