/**
 * Download tool for the SAM video editor. Call the Electron HTTP bridge.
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

export const download_video = tool({
  description: 'Download video from Pexels (source=pexels, query=...) or YouTube (source=youtube, url=...)',
  args: {
    source: tool.schema.enum(['pexels', 'youtube']).describe('Source: pexels or youtube'),
    query: tool.schema.string().optional().describe('Search query for Pexels'),
    url: tool.schema.string().optional().describe('YouTube URL'),
  },
  async execute(args) {
    return bridgeFetch('/api/download-video', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});
