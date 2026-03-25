/**
 * Color grading / effects via the Electron HTTP bridge.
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

export const apply_color_grade = tool({
  description:
    'Apply partial color grade to a video clip (brightness, contrast, saturation, etc.). Requires approval.',
  args: {
    clipId: tool.schema.string().describe('Video clip id'),
    colorGrade: tool.schema
      .object({})
      .passthrough()
      .describe('Partial ColorGrade fields (brightness, contrast, saturation, etc.)'),
  },
  async execute(args) {
    return bridgeFetch('/api/apply-color-grade', {
      method: 'POST',
      body: JSON.stringify({ clipId: args.clipId, colorGrade: args.colorGrade }),
    });
  },
});
