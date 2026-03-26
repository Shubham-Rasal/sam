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
  description:
    'Download video: Pexels (source=pexels, query or videoId) or YouTube clip (source=youtube, youtubeUrl + startSeconds + endSeconds via yt-dlp). Set forStoryPlan=true when sourcing for a story plan — saves to workspace/footage/auto/.',
  args: {
    source: tool.schema.enum(['pexels', 'youtube']).describe('pexels or youtube'),
    query: tool.schema.string().optional().describe('Search query for Pexels (or use videoId from search_pexels)'),
    videoId: tool.schema.number().optional().describe('Pexels video ID from search_pexels to download a specific result'),
    youtubeUrl: tool.schema.string().optional().describe('YouTube watch URL (required when source=youtube)'),
    startSeconds: tool.schema.number().optional().describe('Clip start in seconds (required when source=youtube)'),
    endSeconds: tool.schema.number().optional().describe('Clip end in seconds (required when source=youtube)'),
    forStoryPlan: tool.schema.boolean().optional().describe('When true, save to workspace/footage/auto/ for story plan'),
  },
  async execute(args) {
    return bridgeFetch('/api/download-video', {
      method: 'POST',
      body: JSON.stringify(args),
    });
  },
});
